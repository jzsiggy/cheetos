import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "../trpc";
import type { MessageRole, Citation } from "@legora/server/trpc";
import FilePanel from "./FilePanel";

interface Props {
  chatId: string;
}

export default function ChatView({ chatId }: Props) {
  const [content, setContent] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const messagesQuery = useQuery(
    trpc.message.listByChat.queryOptions({ chatId })
  );

  const sendMessage = useMutation(
    trpc.message.create.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: trpc.message.listByChat.queryKey({ chatId }),
        });
        setContent("");
      },
    })
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messagesQuery.data]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (content.trim() && !sendMessage.isPending) {
      sendMessage.mutate({ chatId, content: content.trim() });
    }
  };

  const messages = messagesQuery.data ?? [];
  const isEmpty = messages.length === 0 && !sendMessage.isPending;

  return (
    <div className="chat-view">
      <FilePanel chatId={chatId} />
      <div className="messages-area">
        {messagesQuery.isError && (
          <div className="error-state">
            <p>Failed to load messages. Please try again.</p>
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble
            key={msg.id}
            role={msg.role}
            content={msg.content}
            citations={msg.citations ?? []}
          />
        ))}

        {sendMessage.isPending && (
          <div className="message-row assistant">
            <div className="thinking-bubble">Thinking...</div>
          </div>
        )}

        {sendMessage.isError && (
          <div className="message-row assistant">
            <div className="error-bubble">
              Failed to send message. Please try again.
            </div>
          </div>
        )}

        {isEmpty && (
          <div className="empty-state">
            <p>No messages yet. Say something!</p>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="input-area">
        <form onSubmit={handleSend}>
          <input
            className="input-pill"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Type a message..."
            disabled={sendMessage.isPending}
          />
          <button
            className="btn-pill"
            type="submit"
            disabled={sendMessage.isPending || !content.trim()}
          >
            {sendMessage.isPending ? "Sending..." : "Send"}
          </button>
        </form>
      </div>
    </div>
  );
}

function MessageBubble({
  role,
  content,
  citations,
}: {
  role: MessageRole;
  content: string;
  citations: Citation[];
}) {
  const byMarker = new Map(citations.map((c) => [c.marker, c]));
  return (
    <div className={`message-row ${role}`}>
      <div className={`message-bubble ${role}`}>
        {role === "assistant" && (
          <div className="message-role-label">Assistant</div>
        )}
        <span className="message-content">
          {renderWithCitations(content, byMarker)}
        </span>
        {citations.length > 0 && (
          <div className="citations">
            <div className="citations-title">Sources</div>
            {citations.map((c) => (
              <div key={c.marker} className="citation">
                <span className="citation-marker">[{c.marker}]</span>
                <div className="citation-body">
                  <span className="citation-source">
                    {c.fileName}
                    {c.sectionPath ? ` — ${c.sectionPath}` : ""}
                    {c.page != null ? ` (p.${c.page})` : ""}
                    {c.fileDeleted && (
                      <span className="citation-deleted"> (deleted)</span>
                    )}
                  </span>
                  <span className="citation-snippet">{c.snippet}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Render assistant text with inline [n] markers turned into superscript chips.
function renderWithCitations(
  content: string,
  byMarker: Map<number, Citation>,
) {
  return content.split(/(\[\d+\])/g).map((part, i) => {
    const m = part.match(/^\[(\d+)\]$/);
    if (m) {
      const n = Number(m[1]);
      const cite = byMarker.get(n);
      return (
        <sup
          key={i}
          className={`cite-marker${cite ? "" : " cite-marker-unknown"}`}
          title={cite ? `${cite.fileName}: ${cite.snippet}` : undefined}
        >
          [{n}]
        </sup>
      );
    }
    return <span key={i}>{part}</span>;
  });
}
