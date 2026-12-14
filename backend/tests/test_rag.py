import io
from pathlib import Path

import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "test_knowbase.db"
    monkeypatch.setattr(settings, "database_path", str(db_file))
    monkeypatch.setattr(settings, "gemini_enabled", False)
    monkeypatch.setattr(settings, "gemini_api_key", None)
    return TestClient(app)


def test_health(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_sample_docs_and_grounded_chat_with_history(client: TestClient) -> None:
    seeded = client.post("/api/documents/sample")
    assert seeded.status_code == 201
    docs = seeded.json()
    assert len(docs) == 3

    turn1 = client.post("/api/chat", json={"question": "How many days is the refund money-back guarantee?"})
    assert turn1.status_code == 200
    body1 = turn1.json()
    conv_id = body1["conversation_id"]
    assert "14-day" in body1["assistant_message"]["content"]
    assert len(body1["assistant_message"]["sources"]) > 0
    assert body1["assistant_message"]["sources"][0]["doc_title"] == "Refund & Cancellation Policy"

    turn2 = client.post(
        "/api/chat",
        json={"question": "What is the SLA for critical production outages?", "conversation_id": conv_id},
    )
    assert turn2.status_code == 200
    assert "2-hour" in turn2.json()["assistant_message"]["content"]

    conv = client.get(f"/api/conversations/{conv_id}")
    assert conv.status_code == 200
    assert len(conv.json()["messages"]) == 4


def test_upload_docx_and_add_faq_and_delete(client: TestClient) -> None:
    doc = DocxDocument()
    doc.add_paragraph("Enterprise onboarding includes SSO via SAML 2.0 and dedicated Slack support.")
    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)

    up = client.post(
        "/api/documents/upload",
        files={
            "file": (
                "enterprise_sso.docx",
                buf.read(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert up.status_code == 201
    uploaded_doc = up.json()
    assert uploaded_doc["doc_type"] == "DOCX"
    assert uploaded_doc["chunk_count"] >= 1

    faq = client.post(
        "/api/documents/faq",
        json={
            "question": "Do you support SAML single sign-on?",
            "answer": "Yes, SAML 2.0 SSO is included on Enterprise plans.",
            "category": "Security",
        },
    )
    assert faq.status_code == 201
    assert faq.json()["doc_type"] == "FAQ"

    chat = client.post("/api/chat", json={"question": "Is SAML SSO supported?"})
    assert chat.status_code == 200
    assert "SAML" in chat.json()["assistant_message"]["content"]

    deleted = client.delete(f"/api/documents/{uploaded_doc['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/documents/{uploaded_doc['id']}").status_code == 404
