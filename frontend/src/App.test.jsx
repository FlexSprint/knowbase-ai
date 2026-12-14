import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import * as api from "./api";

vi.mock("./api", () => ({
  API_BASE: "http://127.0.0.1:8002",
  fetchDocuments: vi.fn(),
  loadSampleDocs: vi.fn(),
  uploadDocumentFile: vi.fn(),
  addFaqEntry: vi.fn(),
  fetchDocumentDetails: vi.fn(),
  removeDocument: vi.fn(),
  fetchConversations: vi.fn(),
  fetchConversation: vi.fn(),
  removeConversation: vi.fn(),
  sendChat: vi.fn(),
}));

describe("KnowBase AI App", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("prompts to load sample knowledge base when empty", async () => {
    api.fetchDocuments.mockResolvedValue([]);
    api.fetchConversations.mockResolvedValue([]);
    render(<App />);
    expect(await screen.findByText(/Ask anything from your company documentation/i)).toBeInTheDocument();
  });

  it("sends a chat question and renders grounded source citations", async () => {
    api.fetchDocuments.mockResolvedValue([
      { id: 1, title: "Refund Policy", filename: "refund.md", doc_type: "MD", chunk_count: 1 },
    ]);
    api.fetchConversations.mockResolvedValue([]);
    api.sendChat.mockResolvedValue({
      conversation_id: 10,
      user_message: { id: 1, role: "user", content: "What is the refund policy?", sources: [] },
      assistant_message: {
        id: 2,
        role: "assistant",
        content: "14-day money-back guarantee. [Source 1]",
        provider: "rag-hybrid-engine",
        sources: [
          {
            document_id: 1,
            doc_title: "Refund Policy",
            section_label: "Refund Terms",
            score: 0.91,
            excerpt: "Full 14-day money-back guarantee.",
          },
        ],
      },
    });

    render(<App />);
    const input = await screen.findByPlaceholderText(/Ask a customer support question/i);
    fireEvent.change(input, { target: { value: "What is the refund policy?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(api.sendChat).toHaveBeenCalledWith("What is the refund policy?", null));
    expect(await screen.findByText(/14-day money-back guarantee/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Refund Policy/i })).toBeInTheDocument();
  });
});
