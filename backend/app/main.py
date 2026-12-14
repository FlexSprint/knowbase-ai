from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.config import settings
from app.services.chat_engine import handle_chat_turn
from app.services.rag_store import (
    delete_conversation,
    delete_document,
    get_conversation,
    get_document,
    ingest_document_file,
    ingest_faq,
    init_db,
    list_conversations,
    list_documents,
    load_sample_knowledge_base,
)

init_db()

app = FastAPI(title=settings.app_name, version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class FAQRequest(BaseModel):
    question: str = Field(min_length=3, max_length=300)
    answer: str = Field(min_length=3, max_length=3000)
    category: str = Field(default="General", max_length=80)


class ChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    conversation_id: int | None = None


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "gemini_enabled": bool(settings.gemini_enabled and settings.gemini_api_key),
    }


@app.get("/api/documents")
def get_documents() -> list[dict]:
    return list_documents()


@app.post("/api/documents/sample", status_code=status.HTTP_201_CREATED)
def seed_sample_docs() -> list[dict]:
    return load_sample_knowledge_base()


@app.post("/api/documents/upload", status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
) -> dict:
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    try:
        return ingest_document_file(content, file.filename or "document.txt", title=title)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Could not extract document: {exc}") from exc


@app.post("/api/documents/faq", status_code=status.HTTP_201_CREATED)
def add_faq(payload: FAQRequest) -> dict:
    return ingest_faq(payload.question, payload.answer, payload.category)


@app.get("/api/documents/{doc_id}")
def read_document(doc_id: int) -> dict:
    doc = get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


@app.delete("/api/documents/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_document(doc_id: int) -> None:
    if not delete_document(doc_id):
        raise HTTPException(status_code=404, detail="Document not found")


@app.get("/api/conversations")
def get_conversations() -> list[dict]:
    return list_conversations()


@app.get("/api/conversations/{conv_id}")
def read_conversation(conv_id: int) -> dict:
    conv = get_conversation(conv_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


@app.delete("/api/conversations/{conv_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_conversation(conv_id: int) -> None:
    if not delete_conversation(conv_id):
        raise HTTPException(status_code=404, detail="Conversation not found")


@app.post("/api/chat")
async def chat(payload: ChatRequest) -> dict:
    try:
        return await handle_chat_turn(payload.question, payload.conversation_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


_frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _frontend_dist.is_dir():
    _assets_dir = _frontend_dist / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (_frontend_dist / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(_frontend_dist.resolve()):
            return FileResponse(str(candidate))
        return FileResponse(str(_frontend_dist / "index.html"))
