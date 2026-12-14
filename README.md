# KnowBase AI — AI Customer Support & Knowledge Assistant

**Upload company PDFs, DOCX manuals, or FAQs and get a grounded AI support chatbot with source citations and conversation history.**

## Problem
Support teams repeatedly answer the same customer questions and spend minutes hunting through scattered PDFs, onboarding docs, and policy manuals.

## Solution
KnowBase AI automates support knowledge retrieval:
1. **Document & FAQ Ingestion (`pypdf`, `python-docx`):** Extracts and chunks `.pdf`, `.docx`, `.txt`, `.md`, and structured FAQ entries with section/page metadata.
2. **Hybrid RAG Retrieval (`SQLite` + TF-IDF Cosine + Phrase Scoring):** Persists chunks in SQLite and ranks top passages with relevance scores.
3. **Grounded Chat + Source Citations (`POST /api/chat`):** Synthesizes grounded answers via **Gemini API** (with a built-in deterministic RAG synthesis fallback offline) and attaches clickable source citations showing exact document excerpts.
4. **Conversation History:** Saves multi-turn support threads in SQLite so staff/customers can revisit or delete conversations.
5. **Knowledge Base Admin UI:** Upload files, add FAQs, inspect extracted chunks, or load 3 realistic sample company docs in 1 click.

## Running Locally

### Backend (FastAPI — Port 8002)
```powershell
cd D:\OProject\customer-support-assistant\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn app.main:app --port 8002 --reload
```

### Frontend (React + Vite — Port 5175)
```powershell
cd D:\OProject\customer-support-assistant\frontend
npm install
npm run dev
```

Open **`http://localhost:5175/`**.

## Testing
```powershell
cd D:\OProject\customer-support-assistant\backend
.\.venv\Scripts\python.exe -m pytest

cd ..\frontend
npm test
npm run build
```
