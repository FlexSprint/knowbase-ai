const configured = import.meta.env.VITE_API_BASE_URL;
export const API_BASE = (configured !== undefined ? configured : (import.meta.env.DEV ? "http://127.0.0.1:8002" : "")).replace(/\/$/, "");

async function request(path, options = {}) {
  const resp = await fetch(`${API_BASE}${path}`, options);
  if (resp.status === 204) return null;
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.detail || `Request failed (${resp.status})`);
  }
  return data;
}

export function fetchDocuments() {
  return request("/api/documents");
}

export function loadSampleDocs() {
  return request("/api/documents/sample", { method: "POST" });
}

export function uploadDocumentFile(file, title) {
  const form = new FormData();
  form.append("file", file);
  if (title) form.append("title", title);
  return request("/api/documents/upload", { method: "POST", body: form });
}

export function addFaqEntry(payload) {
  return request("/api/documents/faq", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchDocumentDetails(docId) {
  return request(`/api/documents/${docId}`);
}

export function removeDocument(docId) {
  return request(`/api/documents/${docId}`, { method: "DELETE" });
}

export function fetchConversations() {
  return request("/api/conversations");
}

export function fetchConversation(convId) {
  return request(`/api/conversations/${convId}`);
}

export function removeConversation(convId) {
  return request(`/api/conversations/${convId}`, { method: "DELETE" });
}

export function sendChat(question, conversationId = null) {
  return request("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, conversation_id: conversationId }),
  });
}
