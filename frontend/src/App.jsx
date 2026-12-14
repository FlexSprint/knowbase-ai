import { useCallback, useEffect, useState } from "react";
import {
  addFaqEntry,
  fetchConversation,
  fetchConversations,
  fetchDocumentDetails,
  fetchDocuments,
  loadSampleDocs,
  removeConversation,
  removeDocument,
  sendChat,
  uploadDocumentFile,
} from "./api";

const STARTER_PROMPTS = [
  "How many days is the refund money-back guarantee?",
  "What is the support SLA for critical production outages?",
  "How do I integrate the chat API and what are rate limits?",
];

export default function App() {
  const [tab, setTab] = useState("chat");
  const [docs, setDocs] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [expandedSourceKey, setExpandedSourceKey] = useState(null);

  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [busyDocs, setBusyDocs] = useState(false);
  const [error, setError] = useState("");

  // Admin FAQ & Preview state
  const [faqForm, setFaqForm] = useState({ category: "General", question: "", answer: "" });
  const [inspectedDoc, setInspectedDoc] = useState(null);

  const refreshAll = useCallback(async (autoSelectLatest = false) => {
    setError("");
    try {
      const [docList, convList] = await Promise.all([fetchDocuments(), fetchConversations()]);
      setDocs(docList);
      setConversations(convList);
      if (autoSelectLatest && convList.length > 0) {
        const latest = await fetchConversation(convList[0].id);
        setActiveConvId(convList[0].id);
        setMessages(latest.messages || []);
      }
    } catch (err) {
      setError(err.message || "Could not load KnowBase workspace.");
    }
  }, []);

  useEffect(() => {
    refreshAll(true);
  }, [refreshAll]);

  async function selectConversation(id) {
    setTab("chat");
    setActiveConvId(id);
    setError("");
    try {
      const conv = await fetchConversation(id);
      setMessages(conv.messages || []);
    } catch (err) {
      setError(err.message || "Failed to load conversation.");
    }
  }

  function startNewChat() {
    setTab("chat");
    setActiveConvId(null);
    setMessages([]);
    setExpandedSourceKey(null);
  }

  async function handleDeleteConv(id) {
    try {
      await removeConversation(id);
      if (activeConvId === id) {
        startNewChat();
      }
      await refreshAll();
    } catch (err) {
      setError(err.message || "Could not delete conversation.");
    }
  }

  async function handleSend(textOverride) {
    const q = (textOverride ?? question).trim();
    if (!q) return;
    setSending(true);
    setError("");
    try {
      const res = await sendChat(q, activeConvId);
      setActiveConvId(res.conversation_id);
      setMessages((prev) => [...prev, res.user_message, res.assistant_message]);
      if (!textOverride) setQuestion("");
      await refreshAll();
    } catch (err) {
      setError(err.message || "Chat request failed.");
    } finally {
      setSending(false);
    }
  }

  async function handleSeedSample() {
    setBusyDocs(true);
    setError("");
    try {
      await loadSampleDocs();
      await refreshAll();
    } catch (err) {
      setError(err.message || "Could not load sample docs.");
    } finally {
      setBusyDocs(false);
    }
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyDocs(true);
    setError("");
    try {
      await uploadDocumentFile(file);
      await refreshAll();
    } catch (err) {
      setError(err.message || "Document upload failed.");
    } finally {
      setBusyDocs(false);
      e.target.value = "";
    }
  }

  async function handleAddFaq(e) {
    e.preventDefault();
    setBusyDocs(true);
    setError("");
    try {
      await addFaqEntry(faqForm);
      setFaqForm({ category: "General", question: "", answer: "" });
      await refreshAll();
    } catch (err) {
      setError(err.message || "Could not save FAQ.");
    } finally {
      setBusyDocs(false);
    }
  }

  async function handleInspectDoc(docId) {
    try {
      const details = await fetchDocumentDetails(docId);
      setInspectedDoc(details);
    } catch (err) {
      setError(err.message || "Could not load document chunks.");
    }
  }

  async function handleDeleteDoc(docId) {
    try {
      await removeDocument(docId);
      if (inspectedDoc?.id === docId) setInspectedDoc(null);
      await refreshAll();
    } catch (err) {
      setError(err.message || "Could not delete document.");
    }
  }

  return (
    <div className="kb-shell">
      <aside className="kb-sidebar">
        <div className="kb-brand">
          <svg width="36" height="36" viewBox="0 0 40 40" fill="none" aria-hidden="true">
            <rect x="1" y="1" width="38" height="38" rx="11" fill="#ECFDF5" stroke="#A7F3D0" strokeWidth="1.5" />
            <path d="M12 12H24L29 17V28H12V12Z" stroke="#059669" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M16 20H24M16 24H21" stroke="#047857" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <div>
            <strong>KnowBase AI</strong>
            <span>Support &amp; RAG Studio</span>
          </div>
        </div>

        <nav className="kb-nav">
          <button
            type="button"
            className={`kb-nav-btn${tab === "chat" ? " active" : ""}`}
            onClick={() => setTab("chat")}
          >
            Support Assistant
          </button>
          <button
            type="button"
            className={`kb-nav-btn${tab === "admin" ? " active" : ""}`}
            onClick={() => setTab("admin")}
          >
            Knowledge Base ({docs.length})
          </button>
        </nav>

        <div className="kb-history">
          <div className="kb-history-head">
            <span>CONVERSATIONS</span>
            <button type="button" className="link-sm" onClick={startNewChat}>
              + New Chat
            </button>
          </div>
          <div className="kb-conv-list">
            {conversations.length === 0 ? (
              <p className="muted small">No chats yet.</p>
            ) : (
              conversations.map((c) => (
                <div
                  key={c.id}
                  className={`kb-conv-item${c.id === activeConvId && tab === "chat" ? " active" : ""}`}
                >
                  <button
                    type="button"
                    className="kb-conv-btn"
                    onClick={() => selectConversation(c.id)}
                  >
                    {c.title}
                  </button>
                  <button
                    type="button"
                    className="kb-del"
                    title="Delete conversation"
                    onClick={() => handleDeleteConv(c.id)}
                  >
                    &times;
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>

      <main className="kb-main">
        <header className="kb-header">
          <div>
            <h1>
              {tab === "chat" ? "AI Customer Support Assistant" : "Knowledge Base Admin"}
            </h1>
            <p className="muted">
              {tab === "chat"
                ? `Grounded answers with source citations across ${docs.length} indexed document${docs.length === 1 ? "" : "s"}`
                : "Upload PDFs, DOCX manuals, TXT/MD docs, or add FAQs to train your support assistant"}
            </p>
          </div>
          <div className="kb-header-actions">
            {docs.length === 0 ? (
              <button
                type="button"
                className="btn btn-soft"
                onClick={handleSeedSample}
                disabled={busyDocs}
              >
                {busyDocs ? "Indexing…" : "Load Sample Knowledge Base"}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setTab(tab === "chat" ? "admin" : "chat")}
            >
              {tab === "chat" ? "Manage Docs" : "Open Chat →"}
            </button>
          </div>
        </header>

        {error ? <p className="alert--error">{error}</p> : null}

        {tab === "chat" ? (
          <section className="chat-layout">
            {messages.length === 0 ? (
              <div className="panel chat-welcome">
                <span className="badge badge--blue">RAG WITH SOURCE CITATIONS</span>
                <h2>Ask anything from your company documentation.</h2>
                <p className="muted">
                  {docs.length === 0
                    ? "Start by loading the 3 sample company docs (Refund Policy, Support SLA, Onboarding API) or uploading your own PDF/DOCX."
                    : "Pick a question below or type your own—every answer links directly to the source chunks."}
                </p>
                {docs.length === 0 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSeedSample}
                    disabled={busyDocs}
                  >
                    Load Sample Knowledge Base (3 Docs)
                  </button>
                ) : (
                  <div className="starter-grid">
                    {STARTER_PROMPTS.map((sp) => (
                      <button
                        type="button"
                        key={sp}
                        className="starter-btn"
                        onClick={() => handleSend(sp)}
                        disabled={sending}
                      >
                        {sp} &rarr;
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="messages-feed">
                {messages.map((m) => (
                  <div key={m.id} className={`msg-card msg-${m.role}`}>
                    <div className="msg-top">
                      <strong>{m.role === "user" ? "Customer" : "KnowBase AI"}</strong>
                      {m.role === "assistant" ? (
                        <span className="badge badge--green">{m.provider}</span>
                      ) : null}
                    </div>
                    <p className="msg-text">{m.content}</p>
                    {m.sources && m.sources.length > 0 ? (
                      <div className="sources-box">
                        <span className="src-label">SOURCES REFERENCED</span>
                        <div className="src-chips">
                          {m.sources.map((s, idx) => {
                            const key = `${m.id}-${idx}`;
                            const isOpen = expandedSourceKey === key;
                            return (
                              <div key={key} className="src-item">
                                <button
                                  type="button"
                                  className={`src-chip${isOpen ? " open" : ""}`}
                                  onClick={() => setExpandedSourceKey(isOpen ? null : key)}
                                >
                                  [{idx + 1}] {s.doc_title} &bull; {s.section_label} (
                                  {Math.round(s.score * 100)}%)
                                </button>
                                {isOpen ? (
                                  <blockquote className="src-excerpt">{s.excerpt}</blockquote>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}

            <form
              className="chat-composer"
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
            >
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a customer support question (e.g., What is the refund policy?)"
                required
              />
              <button type="submit" className="btn btn-primary" disabled={sending}>
                {sending ? "Thinking…" : "Send"}
              </button>
            </form>
          </section>
        ) : (
          <section className="admin-grid">
            <div className="panel">
              <div className="panel-head">
                <h2>Upload Documents (.pdf, .docx, .txt, .md)</h2>
                <button
                  type="button"
                  className="btn btn-soft btn-small"
                  onClick={handleSeedSample}
                  disabled={busyDocs}
                >
                  + Sample Docs
                </button>
              </div>
              <label className="upload-drop">
                <span>{busyDocs ? "Extracting & chunking…" : "Click to upload PDF, DOCX, TXT, or Markdown"}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={handleFileUpload}
                  disabled={busyDocs}
                  hidden
                />
              </label>

              <hr className="divider" />

              <h3 className="subhead">Add FAQ Entry</h3>
              <form className="faq-form" onSubmit={handleAddFaq}>
                <input
                  value={faqForm.category}
                  onChange={(e) => setFaqForm((p) => ({ ...p, category: e.target.value }))}
                  placeholder="Category (e.g., Billing, Security)"
                  required
                />
                <input
                  value={faqForm.question}
                  onChange={(e) => setFaqForm((p) => ({ ...p, question: e.target.value }))}
                  placeholder="FAQ Question"
                  required
                />
                <textarea
                  rows={3}
                  value={faqForm.answer}
                  onChange={(e) => setFaqForm((p) => ({ ...p, answer: e.target.value }))}
                  placeholder="Official Answer..."
                  required
                />
                <button type="submit" className="btn btn-primary" disabled={busyDocs}>
                  Save FAQ to Knowledge Base
                </button>
              </form>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2>Indexed Documents ({docs.length})</h2>
              </div>
              {docs.length === 0 ? (
                <p className="muted">No documents indexed yet.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Type</th>
                        <th>Chunks</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {docs.map((d) => (
                        <tr key={d.id}>
                          <td>
                            <strong>{d.title}</strong>
                            <div className="muted small">{d.filename}</div>
                          </td>
                          <td>
                            <span className="badge badge--blue">{d.doc_type}</span>
                          </td>
                          <td>{d.chunk_count}</td>
                          <td>
                            <div className="inline-actions">
                              <button
                                type="button"
                                className="btn btn-small"
                                onClick={() => handleInspectDoc(d.id)}
                              >
                                Chunks
                              </button>
                              <button
                                type="button"
                                className="btn btn-small btn-danger"
                                onClick={() => handleDeleteDoc(d.id)}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {inspectedDoc ? (
                <div className="chunks-drawer">
                  <div className="panel-head">
                    <h3>Chunks: {inspectedDoc.title}</h3>
                    <button
                      type="button"
                      className="btn btn-small"
                      onClick={() => setInspectedDoc(null)}
                    >
                      Close
                    </button>
                  </div>
                  <div className="chunks-list">
                    {inspectedDoc.chunks.map((c) => (
                      <div key={c.id} className="chunk-box">
                        <small>
                          Chunk #{c.chunk_index + 1} &bull; {c.section_label}
                        </small>
                        <p>{c.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
