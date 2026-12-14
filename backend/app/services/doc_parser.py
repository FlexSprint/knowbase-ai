import io
import re
from dataclasses import dataclass

from docx import Document as DocxDocument
from pypdf import PdfReader


@dataclass
class TextSection:
    label: str
    text: str


@dataclass
class TextChunk:
    chunk_index: int
    section_label: str
    content: str


def extract_sections(file_bytes: bytes, filename: str) -> list[TextSection]:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(file_bytes))
        sections: list[TextSection] = []
        for idx, page in enumerate(reader.pages, start=1):
            txt = (page.extract_text() or "").strip()
            if txt:
                sections.append(TextSection(label=f"Page {idx}", text=txt))
        if not sections:
            raise ValueError("No readable text found in PDF.")
        return sections

    if lower.endswith(".docx"):
        doc = DocxDocument(io.BytesIO(file_bytes))
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        if not paragraphs:
            raise ValueError("No readable text found in DOCX.")
        return [TextSection(label="Document Body", text="\n\n".join(paragraphs))]

    if lower.endswith((".txt", ".md", ".csv")):
        text = file_bytes.decode("utf-8", errors="ignore").strip()
        if not text:
            raise ValueError("Uploaded text file is empty.")
        return [TextSection(label="Text Document", text=text)]

    raise ValueError("Unsupported format. Upload .pdf, .docx, .txt, or .md files.")


def chunk_sections(
    sections: list[TextSection],
    chunk_size: int = 550,
    overlap: int = 90,
) -> list[TextChunk]:
    chunks: list[TextChunk] = []
    idx = 0
    for sec in sections:
        clean_text = re.sub(r"\s+", " ", sec.text).strip()
        if not clean_text:
            continue
        start = 0
        while start < len(clean_text):
            end = min(len(clean_text), start + chunk_size)
            if end < len(clean_text):
                space_pos = clean_text.rfind(" ", start + int(chunk_size * 0.6), end)
                if space_pos != -1:
                    end = space_pos
            piece = clean_text[start:end].strip()
            if piece:
                chunks.append(TextChunk(chunk_index=idx, section_label=sec.label, content=piece))
                idx += 1
            if end >= len(clean_text):
                break
            start = max(start + 1, end - overlap)
    return chunks
