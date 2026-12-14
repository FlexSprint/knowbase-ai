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

const ICONS = {
  plus: "M12 5v14M5 12h14",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  doc: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
  close: "M6 6l12 12M18 6 6 18",
  send: "M5 12h14M13 6l6 6-6 6",
  sparkle: "M12 3l2.5 5.5L20 11l-5.5 2.5L12 19l-2.5-5.5L4 11l5.5-2.5z",
  check: "M20 6 9 17l-5-5",
  upload: "M12 16V4M6 10l6-6 6 6M4 20h16",
  arrow: "M5 12h14M13 6l6 6-6 6",
  layers: "M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6",
  book: "M4 19.5V5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zM4 19.5A2 2 0 0 0 6 22h13v-4M9 8h6M9 11h4",
};

function Icon({ name, size = 18, strokeWidth = 2 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

const DOC_TONES = {
  PDF: "doc-badge--red",
  DOCX: "doc-badge--blue",
  TXT: "doc-badge--slate",
  MD: "doc-badge--violet",
  FAQ: "doc-badge--amber",
};

function DocBadge({ type }) {
  const label = String(type || "DOC").toUpperCase();
  return <span className={`doc-badge ${DOC_TONES[label] || "doc-badge--slate"}`}>{label}</span>;
}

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

  const totalChunks = docs.reduce((sum, d) => sum + (Number(d.chunk_count) || 0), 0);
  const activeConversation = conversations.find((c) => c.id === activeConvId);
  const lastAnswer = [...messages].reverse().find((m) => m.role === "assistant" && m.sources?.length);
  const chatTitle = activeConversation?.title || (messages.length ? "Current conversation" : "New conversation");

  return (
    <div className="kb-shell">
      <aside className="kb-sidebar">
        <div className="kb-brand">
          <span className="brand-mark" aria-hidden="true">
            <Icon name="chat" size={18} strokeWidth={2.3} />
          </span>
          <div>
            <strong>KnowBase AI</strong>
            <span>Support knowledge assistant</span>
          </div>
        </div>

        <button type="button" className="btn btn-primary btn-block" onClick={startNewChat}>
          <Icon name="plus" size={16} strokeWidth={2.4} />
          New conversation
        </button>

        <nav className="kb-nav">
          <button
            type="button"
            className={`kb-nav-btn${tab === "chat" ? " active" : ""}`}
            onClick={() => setTab("chat")}
          >
            <Icon name="chat" />
            Support assistant
          </button>
          <button
            type="button"
            className={`kb-nav-btn${tab === "admin" ? " active" : ""}`}
            onClick={() => setTab("admin")}
          >
            <Icon name="doc" />
            Knowledge base
            <span className="kb-count">{docs.length}</span>
          </button>
        </nav>

        <div className="kb-history">
          <span className="kb-label">Conversations</span>
          <div className="kb-conv-list">
            {conversations.length === 0 ? (
              <p className="kb-empty-note">No chats yet. Ask your first question.</p>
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
                    aria-label={`Delete conversation ${c.title}`}
                    onClick={() => handleDeleteConv(c.id)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="kb-status">
          <span className={`kb-status__dot${docs.length ? "" : " is-idle"}`} aria-hidden="true" />
          <div>
            <b>{docs.length ? "Index up to date" : "No documents indexed"}</b>
            <span>
              {docs.length} document{docs.length === 1 ? "" : "s"} · {totalChunks} chunks
            </span>
          </div>
        </div>
      </aside>

      <div className="kb-main">
        <header className="kb-topbar">
          <div className="kb-topbar__title">
            <h1>{tab === "chat" ? chatTitle : "Knowledge base"}</h1>
            {tab === "chat" && docs.length > 0 ? (
              <span className="pill pill--violet">
                <Icon name="check" size={12} strokeWidth={3} />
                Grounded in {docs.length} document{docs.length === 1 ? "" : "s"}
              </span>
            ) : tab === "admin" ? (
              <span className="pill pill--neutral">{totalChunks} searchable chunks</span>
            ) : null}
          </div>
          <div className="kb-topbar__actions">
            {docs.length === 0 ? (
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleSeedSample}
                disabled={busyDocs}
              >
                {busyDocs ? "Indexing…" : "Load sample knowledge base"}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setTab(tab === "chat" ? "admin" : "chat")}
            >
              {tab === "chat" ? "Manage documents" : "Back to chat"}
            </button>
          </div>
        </header>

        {error ? <p className="alert alert--error">{error}</p> : null}

        {tab === "chat" ? (
          <div className="chat-layout">
            <section className="chat-column">
              {messages.length === 0 ? (
                <div className="chat-welcome">
                  <span className="welcome-icon" aria-hidden="true">
                    <Icon name="sparkle" size={26} />
                  </span>
                  <span className="pill pill--violet">RAG with source citations</span>
                  <h2>Ask anything from your company documentation.</h2>
                  <p>
                    {docs.length === 0
                      ? "Start by loading the 3 sample company docs (Refund Policy, Support SLA, Onboarding API) or upload your own PDF or DOCX."
                      : "Pick a question below or type your own. Every answer links to the exact passages it used."}
                  </p>
                  {docs.length === 0 ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-lg"
                      onClick={handleSeedSample}
                      disabled={busyDocs}
                    >
                      {busyDocs ? "Indexing documents…" : "Load sample knowledge base (3 docs)"}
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
                          <span>{sp}</span>
                          <Icon name="arrow" size={16} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="messages-feed">
                  {messages.map((m) =>
                    m.role === "user" ? (
                      <div key={m.id} className="msg msg--user">
                        <p className="msg-bubble">{m.content}</p>
                      </div>
                    ) : (
                      <div key={m.id} className="msg msg--assistant">
                        <span className="msg-avatar" aria-hidden="true">
                          <Icon name="sparkle" size={16} strokeWidth={2.4} />
                        </span>
                        <div className="msg-card">
                          <div className="msg-top">
                            <strong>KnowBase AI</strong>
                            {m.provider ? <span className="pill pill--neutral">{m.provider}</span> : null}
                          </div>
                          <p className="msg-text">{m.content}</p>
                          {m.sources && m.sources.length > 0 ? (
                            <div className="sources-box">
                              <span className="kb-label kb-label--dark">Sources</span>
                              <div className="src-chips">
                                {m.sources.map((s, idx) => {
                                  const key = `${m.id}-${idx}`;
                                  const isOpen = expandedSourceKey === key;
                                  return (
                                    <button
                                      type="button"
                                      key={key}
                                      className={`src-chip${isOpen ? " open" : ""}`}
                                      aria-expanded={isOpen}
                                      onClick={() => setExpandedSourceKey(isOpen ? null : key)}
                                    >
                                      <i>{idx + 1}</i>
                                      {s.doc_title} · {s.section_label}
                                      <em>{Math.round(s.score * 100)}%</em>
                                    </button>
                                  );
                                })}
                              </div>
                              {m.sources.map((s, idx) =>
                                expandedSourceKey === `${m.id}-${idx}` ? (
                                  <blockquote key={idx} className="src-excerpt">
                                    {s.excerpt}
                                  </blockquote>
                                ) : null
                              )}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    )
                  )}
                  {sending ? (
                    <div className="msg msg--assistant msg--typing">
                      <span className="msg-avatar" aria-hidden="true">
                        <Icon name="sparkle" size={16} strokeWidth={2.4} />
                      </span>
                      <div className="typing">
                        <span className="typing__dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        Searching {totalChunks} chunks…
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              <form
                className="chat-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
              >
                <div className="composer-box">
                  <input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask a customer support question (e.g., What is the refund policy?)"
                    aria-label="Message"
                    required
                  />
                  <button
                    type="submit"
                    className="send-btn"
                    aria-label="Send"
                    disabled={sending}
                  >
                    {sending ? <span className="spinner" aria-hidden="true" /> : <Icon name="send" size={18} strokeWidth={2.3} />}
                  </button>
                </div>
                <span className="composer-hint">
                  Answers use only your indexed documents and always show their sources.
                </span>
              </form>
            </section>

            <aside className="kb-rail">
              {lastAnswer ? (
                <div className="rail-section">
                  <h2>Sources for the latest answer</h2>
                  <p className="rail-sub">Ranked by relevance. Open a source chip to read the passage.</p>
                  <div className="rail-sources">
                    {lastAnswer.sources.map((s, idx) => (
                      <div className={`rail-source${idx === 0 ? " is-top" : ""}`} key={idx}>
                        <div className="rail-source__head">
                          <i>{idx + 1}</i>
                          <strong>{s.doc_title}</strong>
                          <em>{Math.round(s.score * 100)}%</em>
                        </div>
                        <span className="rail-source__where">{s.section_label}</span>
                        <div className="rail-source__bar">
                          <div style={{ width: `${Math.round(s.score * 100)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="rail-section">
                <div className="rail-head">
                  <h2>Knowledge base</h2>
                  <button type="button" className="link-btn" onClick={() => setTab("admin")}>
                    Manage
                  </button>
                </div>
                {docs.length === 0 ? (
                  <p className="kb-muted">No documents yet.</p>
                ) : (
                  <div className="rail-docs">
                    {docs.map((d) => (
                      <div className="rail-doc" key={d.id}>
                        <DocBadge type={d.doc_type} />
                        <div>
                          <strong>{d.title}</strong>
                          <span>{d.chunk_count} chunks</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <label className="rail-upload">
                  <Icon name="upload" size={16} />
                  {busyDocs ? "Indexing…" : "Upload PDF, DOCX, TXT or MD"}
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md"
                    onChange={handleFileUpload}
                    disabled={busyDocs}
                    hidden
                  />
                </label>
              </div>
            </aside>
          </div>
        ) : (
          <section className="admin-grid">
            <div className="card panel">
              <div className="panel-head">
                <div>
                  <h2>Add knowledge</h2>
                  <p>Upload documents or write FAQ answers. They’re chunked and indexed right away.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  onClick={handleSeedSample}
                  disabled={busyDocs}
                >
                  + Sample docs
                </button>
              </div>
              <label className={`upload-drop${busyDocs ? " is-busy" : ""}`}>
                <span className="upload-drop__icon">
                  <Icon name="upload" size={20} />
                </span>
                <strong>{busyDocs ? "Extracting & chunking…" : "Click to upload a document"}</strong>
                <span>PDF, DOCX, TXT or Markdown</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={handleFileUpload}
                  disabled={busyDocs}
                  hidden
                />
              </label>

              <div className="divider" />

              <h3 className="subhead">Add an FAQ entry</h3>
              <form className="faq-form" onSubmit={handleAddFaq}>
                <label className="field">
                  <span>Category</span>
                  <input
                    value={faqForm.category}
                    onChange={(e) => setFaqForm((p) => ({ ...p, category: e.target.value }))}
                    placeholder="e.g. Billing, Security"
                    required
                  />
                </label>
                <label className="field">
                  <span>Question</span>
                  <input
                    value={faqForm.question}
                    onChange={(e) => setFaqForm((p) => ({ ...p, question: e.target.value }))}
                    placeholder="What customers ask"
                    required
                  />
                </label>
                <label className="field">
                  <span>Official answer</span>
                  <textarea
                    rows={4}
                    value={faqForm.answer}
                    onChange={(e) => setFaqForm((p) => ({ ...p, answer: e.target.value }))}
                    placeholder="The answer your team approves"
                    required
                  />
                </label>
                <button type="submit" className="btn btn-primary" disabled={busyDocs}>
                  Save FAQ to knowledge base
                </button>
              </form>
            </div>

            <div className="card panel panel--flush">
              <div className="panel-head panel-head--padded">
                <div>
                  <h2>Indexed documents</h2>
                  <p>
                    {docs.length} document{docs.length === 1 ? "" : "s"} · {totalChunks} chunks
                  </p>
                </div>
              </div>
              {docs.length === 0 ? (
                <p className="kb-muted panel-empty">No documents indexed yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Document</th>
                        <th>Type</th>
                        <th>Chunks</th>
                        <th aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {docs.map((d) => (
                        <tr key={d.id}>
                          <td>
                            <strong>{d.title}</strong>
                            <div className="cell-sub">{d.filename}</div>
                          </td>
                          <td>
                            <DocBadge type={d.doc_type} />
                          </td>
                          <td>{d.chunk_count}</td>
                          <td>
                            <div className="inline-actions">
                              <button
                                type="button"
                                className="btn btn-outline btn-small"
                                onClick={() => handleInspectDoc(d.id)}
                              >
                                <Icon name="layers" size={14} />
                                Chunks
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-small"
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
                    <div>
                      <h3>{inspectedDoc.title}</h3>
                      <p>{inspectedDoc.chunks.length} chunks extracted</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-small"
                      onClick={() => setInspectedDoc(null)}
                    >
                      Close
                    </button>
                  </div>
                  <div className="chunks-list">
                    {inspectedDoc.chunks.map((c) => (
                      <div key={c.id} className="chunk-box">
                        <small>
                          Chunk {c.chunk_index + 1} · {c.section_label}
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
      </div>
    </div>
  );
}
