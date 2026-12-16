# KnowBase AI

**A support assistant that answers from your own documents and shows the exact source for every answer.**

Support teams answer the same customer questions again and again, digging through scattered PDFs, manuals and policy docs. KnowBase AI ingests those documents and FAQs, answers questions from them only, and cites the exact passage each answer came from, so customers and staff can trust it.

**▶ Try it live: https://knowbase-ai-rvjn.onrender.com** (load the 3 sample company docs in one click, then ask a question)

Built by [FlexSprint](https://flexsprint-agency.onrender.com), an AI automation and web studio. Want this for your business? [Book a free 15-minute audit](https://flexsprint-agency.onrender.com/#contact).

> The demo runs on a free hosting tier, so the first visit after a quiet spell can take up to a minute to wake up.

## Screenshots

<!-- Add PNGs to docs/screenshots/ and uncomment:
| Chat with source citations | Knowledge base admin |
|---|---|
| ![Chat](docs/screenshots/01-chat.png) | ![Knowledge base](docs/screenshots/02-knowledge-base.png) |
-->

## What it does

1. **Document and FAQ ingestion:** `.pdf`, `.docx`, `.txt`, `.md` and structured FAQ entries, split into chunks with section and page metadata.
2. **Retrieval:** chunks stored in SQLite and ranked with TF-IDF cosine and phrase scoring.
3. **Grounded answers with citations:** answers are written from the retrieved passages only (Gemini API, with a deterministic offline fallback), each with clickable source excerpts.
4. **Conversation history:** multi-turn support threads saved so they can be revisited or deleted.
5. **Knowledge base admin:** upload files, add FAQs, inspect extracted chunks, or load sample company docs in one click.

## Tech stack

| Component | Technology |
|---|---|
| Frontend | React + Vite |
| Backend | Python + FastAPI, pypdf, python-docx |
| Storage + retrieval | SQLite, TF-IDF |
| AI | Gemini API, with a deterministic fallback |
| Testing | pytest, Vitest |
| Hosting | Render (single Docker image serving API + frontend) |

## Running Locally

### Backend (FastAPI — Port 8002)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn app.main:app --port 8002 --reload
```

### Frontend (React + Vite — Port 5175)
```powershell
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5175/`**.

## Testing
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest

cd ..\frontend
npm test
npm run build
```
