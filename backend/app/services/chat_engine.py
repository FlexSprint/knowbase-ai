import re
from typing import Any

import httpx

from app.config import settings
from app.services.rag_store import (
    append_message,
    create_conversation,
    get_conversation,
    retrieve_relevant_chunks,
)


async def _call_gemini_grounded(
    question: str,
    contexts: list[dict[str, Any]],
    history: list[dict[str, Any]],
) -> str | None:
    if not (settings.gemini_enabled and (settings.gemini_api_key or "").strip()):
        return None

    context_block = "\n\n".join(
        f"[Source {i + 1}: {c['doc_title']} — {c['section_label']}]\n{c['content']}"
        for i, c in enumerate(contexts)
    )
    history_block = "\n".join(
        f"{m['role'].upper()}: {m['content']}" for m in history[-4:]
    )

    prompt = (
        "You are KnowBase AI, a customer support assistant. Answer the user's question ONLY using the "
        "provided knowledge base sources. If the answer is not in the sources, say clearly that it is not "
        "covered in the uploaded documentation. Cite source numbers like [Source 1] inline.\n\n"
        f"Conversation history:\n{history_block or 'None'}\n\n"
        f"Knowledge Base Context:\n{context_block}\n\n"
        f"Question: {question}"
    )

    url = f"{settings.gemini_api_base_url}/models/{settings.gemini_model}:generateContent"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 400},
    }
    try:
        async with httpx.AsyncClient(timeout=settings.gemini_timeout_seconds) as client:
            resp = await client.post(url, params={"key": settings.gemini_api_key}, json=payload)
            resp.raise_for_status()
            data = resp.json()
        return data["candidates"][0]["content"]["parts"][0]["text"].strip()
    except Exception:
        return None


def _synthesize_local_answer(question: str, contexts: list[dict[str, Any]]) -> str:
    if not contexts:
        return (
            "I could not find relevant information in the uploaded knowledge base yet. "
            "Upload a PDF, DOCX, or FAQ in Knowledge Base Admin (or load the sample docs) and try again."
        )

    q_words = set(re.findall(r"[a-z0-9]{3,}", question.lower()))
    best_sentences: list[tuple[int, str, int]] = []
    for idx, ctx in enumerate(contexts, start=1):
        sentences = re.split(r"(?<=[.!?])\s+", ctx["content"])
        for s in sentences:
            s_clean = s.strip()
            if not s_clean:
                continue
            overlap = len(q_words & set(re.findall(r"[a-z0-9]{3,}", s_clean.lower())))
            best_sentences.append((overlap, s_clean, idx))

    best_sentences.sort(key=lambda item: item[0], reverse=True)
    picked = []
    seen = set()
    for _, sent, src_idx in best_sentences:
        if sent not in seen:
            seen.add(sent)
            picked.append(f"{sent} [Source {src_idx}]")
        if len(picked) == 3:
            break

    if not picked:
        return f"{contexts[0]['content'][:320]} [Source 1]"
    return " ".join(picked)


async def handle_chat_turn(question: str, conversation_id: int | None = None) -> dict[str, Any]:
    if conversation_id is not None:
        conv = get_conversation(conversation_id)
        if conv is None:
            raise ValueError("Conversation not found")
        history = conv["messages"]
    else:
        conversation_id = create_conversation(question)
        history = []

    user_msg = append_message(conversation_id, "user", question, sources=[], provider="user")

    contexts = retrieve_relevant_chunks(question, top_k=settings.top_k)
    provider = "gemini"
    answer = None
    if contexts:
        answer = await _call_gemini_grounded(question, contexts, history)
    if not answer:
        provider = "rag-hybrid-engine"
        answer = _synthesize_local_answer(question, contexts)

    sources = [
        {
            "document_id": c["document_id"],
            "doc_title": c["doc_title"],
            "doc_filename": c["doc_filename"],
            "section_label": c["section_label"],
            "chunk_index": c["chunk_index"],
            "score": c["score"],
            "excerpt": c["content"],
        }
        for c in contexts
    ]
    assistant_msg = append_message(
        conversation_id, "assistant", answer, sources=sources, provider=provider
    )

    return {
        "conversation_id": conversation_id,
        "user_message": user_msg,
        "assistant_message": assistant_msg,
    }
