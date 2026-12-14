import json
import math
import re
import sqlite3
from collections import Counter
from datetime import datetime, timezone
from typing import Any

from app.config import settings
from app.services.doc_parser import TextChunk, TextSection, chunk_sections, extract_sections

TOKEN_RE = re.compile(r"[a-z0-9]{2,}")
STOP_WORDS = {
    "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
    "have", "has", "had", "not", "but", "what", "when", "where", "which", "who",
    "how", "can", "will", "you", "your", "our", "they", "their", "about", "into",
}


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(settings.database_path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                filename TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                chunk_count INTEGER NOT NULL,
                char_count INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id INTEGER NOT NULL,
                chunk_index INTEGER NOT NULL,
                section_label TEXT NOT NULL,
                content TEXT NOT NULL,
                tokens_json TEXT NOT NULL,
                FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                sources_json TEXT NOT NULL,
                provider TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            );
            """
        )
        conn.execute("PRAGMA foreign_keys = ON")
        conn.commit()


def _tokenize(text: str) -> list[str]:
    return [t for t in TOKEN_RE.findall(text.lower()) if t not in STOP_WORDS]


def _store_document(
    title: str,
    filename: str,
    doc_type: str,
    chunks: list[TextChunk],
) -> dict[str, Any]:
    init_db()
    now = datetime.now(timezone.utc).isoformat()
    char_count = sum(len(c.content) for c in chunks)
    with get_conn() as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        cur = conn.execute(
            """
            INSERT INTO documents (title, filename, doc_type, chunk_count, char_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (title, filename, doc_type, len(chunks), char_count, now),
        )
        doc_id = int(cur.lastrowid)
        for ch in chunks:
            toks = _tokenize(ch.content)
            conn.execute(
                """
                INSERT INTO chunks (document_id, chunk_index, section_label, content, tokens_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                (doc_id, ch.chunk_index, ch.section_label, ch.content, json.dumps(toks)),
            )
        conn.commit()
    return get_document(doc_id)


def ingest_document_file(file_bytes: bytes, filename: str, title: str | None = None) -> dict[str, Any]:
    sections = extract_sections(file_bytes, filename)
    chunks = chunk_sections(sections, settings.chunk_size, settings.chunk_overlap)
    ext = filename.rsplit(".", 1)[-1].upper() if "." in filename else "DOC"
    clean_title = (title or filename.rsplit(".", 1)[0]).strip() or "Knowledge Document"
    return _store_document(clean_title, filename, ext, chunks)


def ingest_faq(question: str, answer: str, category: str = "General") -> dict[str, Any]:
    text = f"FAQ Category: {category.strip()}\nQuestion: {question.strip()}\nAnswer: {answer.strip()}"
    chunks = chunk_sections([TextSection(label=f"FAQ · {category.strip()}", text=text)], settings.chunk_size, settings.chunk_overlap)
    return _store_document(question.strip()[:120], "faq-entry.md", "FAQ", chunks)


def load_sample_knowledge_base() -> list[dict[str, Any]]:
    samples = [
        (
            "Refund & Cancellation Policy",
            "refund_policy.md",
            "MD",
            [
                TextSection(
                    label="Refund Terms",
                    text=(
                        "Customers on annual or monthly SaaS plans are eligible for a full 14-day money-back guarantee "
                        "from the initial billing date. To request a refund, email billing@knowbase.example.com with your "
                        "workspace ID. Refunds are processed back to the original payment method within 5 to 7 business days. "
                        "Subscriptions can be cancelled anytime from Settings > Billing with zero cancellation fees, and access "
                        "continues until the end of the current billing cycle."
                    ),
                )
            ],
        ),
        (
            "Support SLA & Response Times",
            "support_sla.md",
            "MD",
            [
                TextSection(
                    label="Support Tiers",
                    text=(
                        "Standard plans include email and chat support Monday through Friday from 9:00 AM to 6:00 PM EST "
                        "with a guaranteed 12-hour first response time. Growth and Enterprise plans include 24/7 priority "
                        "support, a 2-hour SLA for critical production outages (P1), and a dedicated Slack channel. "
                        "Security incidents can be escalated immediately to security@knowbase.example.com."
                    ),
                )
            ],
        ),
        (
            "Onboarding & API Integration Guide",
            "onboarding_api.md",
            "MD",
            [
                TextSection(
                    label="Setup Steps",
                    text=(
                        "To integrate KnowBase AI with your existing helpdesk or website: Step 1: Upload PDFs, DOCX manuals, "
                        "or FAQ entries in the Knowledge Base Admin panel. Step 2: Generate an API key under Workspace Settings. "
                        "Step 3: Send POST requests to /api/chat with your question and optional conversation_id. "
                        "Rate limits are 60 requests per minute on Starter and 600 requests per minute on Enterprise. "
                        "SOC 2 Type II compliance and TLS 1.3 encryption protect all uploaded documents at rest and in transit."
                    ),
                )
            ],
        ),
    ]
    created = []
    for title, fname, dtype, sections in samples:
        chunks = chunk_sections(sections, settings.chunk_size, settings.chunk_overlap)
        created.append(_store_document(title, fname, dtype, chunks))
    return created


def list_documents() -> list[dict[str, Any]]:
    init_db()
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM documents ORDER BY id DESC").fetchall()
    return [dict(r) for r in rows]


def get_document(doc_id: int) -> dict[str, Any] | None:
    init_db()
    with get_conn() as conn:
        doc = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
        if not doc:
            return None
        chunks = conn.execute(
            "SELECT id, chunk_index, section_label, content FROM chunks WHERE document_id = ? ORDER BY chunk_index ASC",
            (doc_id,),
        ).fetchall()
    out = dict(doc)
    out["chunks"] = [dict(c) for c in chunks]
    return out


def delete_document(doc_id: int) -> bool:
    init_db()
    with get_conn() as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        cur = conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
        conn.commit()
    return cur.rowcount > 0


def retrieve_relevant_chunks(query: str, top_k: int = 4) -> list[dict[str, Any]]:
    """Hybrid TF-IDF + exact phrase/token overlap retrieval across stored document chunks."""
    init_db()
    q_tokens = _tokenize(query)
    if not q_tokens:
        q_tokens = TOKEN_RE.findall(query.lower())
    if not q_tokens:
        return []

    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT c.id, c.document_id, c.chunk_index, c.section_label, c.content, c.tokens_json,
                   d.title AS doc_title, d.filename AS doc_filename
            FROM chunks c
            JOIN documents d ON d.id = c.document_id
            """
        ).fetchall()

    if not rows:
        return []

    n_docs = len(rows)
    df: Counter[str] = Counter()
    parsed_chunks: list[tuple[sqlite3.Row, list[str]]] = []
    for row in rows:
        toks = json.loads(row["tokens_json"])
        parsed_chunks.append((row, toks))
        df.update(set(toks))

    q_counts = Counter(q_tokens)
    q_vec: dict[str, float] = {}
    for term, tf in q_counts.items():
        idf = math.log((1 + n_docs) / (1 + df.get(term, 0))) + 1.0
        q_vec[term] = tf * idf
    q_norm = math.sqrt(sum(v * v for v in q_vec.values())) or 1.0

    scored: list[dict[str, Any]] = []
    q_lower = query.lower().strip()
    for row, toks in parsed_chunks:
        if not toks:
            continue
        c_counts = Counter(toks)
        dot = 0.0
        c_sq = 0.0
        for term, tf in c_counts.items():
            idf = math.log((1 + n_docs) / (1 + df.get(term, 0))) + 1.0
            w = tf * idf
            c_sq += w * w
            if term in q_vec:
                dot += w * q_vec[term]
        c_norm = math.sqrt(c_sq) or 1.0
        cosine = dot / (q_norm * c_norm)

        # Boost exact substring / overlap coverage
        overlap_ratio = len(set(q_tokens) & set(toks)) / max(1, len(set(q_tokens)))
        phrase_boost = 0.15 if q_lower in row["content"].lower() else 0.0
        score = round(min(0.99, (0.65 * cosine) + (0.35 * overlap_ratio) + phrase_boost), 3)

        if score > 0.05:
            scored.append(
                {
                    "chunk_id": row["id"],
                    "document_id": row["document_id"],
                    "doc_title": row["doc_title"],
                    "doc_filename": row["doc_filename"],
                    "chunk_index": row["chunk_index"],
                    "section_label": row["section_label"],
                    "content": row["content"],
                    "score": score,
                }
            )

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:top_k]


def list_conversations() -> list[dict[str, Any]]:
    init_db()
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM conversations ORDER BY updated_at DESC, id DESC").fetchall()
    return [dict(r) for r in rows]


def get_conversation(conv_id: int) -> dict[str, Any] | None:
    init_db()
    with get_conn() as conn:
        conv = conn.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone()
        if not conv:
            return None
        msgs = conn.execute(
            "SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC",
            (conv_id,),
        ).fetchall()
    out = dict(conv)
    out["messages"] = [
        {
            "id": m["id"],
            "role": m["role"],
            "content": m["content"],
            "sources": json.loads(m["sources_json"]),
            "provider": m["provider"],
            "created_at": m["created_at"],
        }
        for m in msgs
    ]
    return out


def create_conversation(title: str) -> int:
    init_db()
    now = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
            (title[:90], now, now),
        )
        conn.commit()
    return int(cur.lastrowid)


def append_message(
    conv_id: int,
    role: str,
    content: str,
    sources: list[dict[str, Any]] | None = None,
    provider: str = "system",
) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO messages (conversation_id, role, content, sources_json, provider, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (conv_id, role, content, json.dumps(sources or []), provider, now),
        )
        conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now, conv_id))
        conn.commit()
        msg_id = int(cur.lastrowid)
    return {
        "id": msg_id,
        "role": role,
        "content": content,
        "sources": sources or [],
        "provider": provider,
        "created_at": now,
    }


def delete_conversation(conv_id: int) -> bool:
    init_db()
    with get_conn() as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        cur = conn.execute("DELETE FROM conversations WHERE id = ?", (conv_id,))
        conn.commit()
    return cur.rowcount > 0
