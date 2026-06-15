import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "../trpc";
import type { MessageRole, Citation } from "@legora/server/trpc";
import FilePanel from "./FilePanel";
import { useDocumentUpload } from "../hooks/useDocumentUpload";

interface Props {
  chatId: string;
}

export default function ChatView({ chatId }: Props) {
  const [content, setContent] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const upload = useDocumentUpload(chatId);

  // Drag-and-drop uploading anywhere over the chat. A depth counter keeps the
  // overlay stable across dragenter/leave on nested children.
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);

  const hasFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types ?? []).includes("Files");

  const handleDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  };
  const handleDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepth.current -= 1;
    if (dragDepth.current <= 0) {
      dragDepth.current = 0;
      setIsDragging(false);
    }
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);
    if (hasFiles(e)) {
      void upload.uploadFiles(e.dataTransfer.files);
    }
  };

  const messagesQuery = useQuery(
    trpc.message.listByChat.queryOptions({ chatId })
  );

  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const knownFileIds = useRef<Set<string> | null>(null);

  // Shares the cache (and polling) with FilePanel's identical query.
  const filesQuery = useQuery(trpc.file.listByChat.queryOptions({ chatId }));
  const docs = filesQuery.data ?? [];

  // Auto-attach documents uploaded while composing: any file id that appears
  // after the initial load gets pre-selected as a forced reference.
  useEffect(() => {
    if (!filesQuery.data) return;
    const ids = new Set(filesQuery.data.map((d) => d.id));
    if (knownFileIds.current === null) {
      knownFileIds.current = ids; // baseline: don't auto-select existing docs
      return;
    }
    const fresh = filesQuery.data.filter((d) => !knownFileIds.current!.has(d.id));
    if (fresh.length > 0) {
      setSelectedFileIds((prev) => {
        const next = new Set(prev);
        fresh.forEach((d) => next.add(d.id));
        return next;
      });
    }
    knownFileIds.current = ids;
  }, [filesQuery.data]);

  const sendMessage = useMutation(
    trpc.message.create.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: trpc.message.listByChat.queryKey({ chatId }),
        });
        setContent("");
        setSelectedFileIds(new Set());
      },
    })
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messagesQuery.data]);

  const readyDocs = docs.filter((d) => d.status === "ready");
  const processingDocs = docs.filter(
    (d) => d.status === "uploading" || d.status === "processing"
  );
  const existingIds = new Set(docs.map((d) => d.id));
  // Selected forced references, pruned to documents that still exist and ready.
  const selectedReadyIds = readyDocs
    .filter((d) => selectedFileIds.has(d.id))
    .map((d) => d.id);

  const isBlocked = processingDocs.length > 0;

  const toggleSelected = (fileId: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (content.trim() && !sendMessage.isPending && !isBlocked) {
      sendMessage.mutate({
        chatId,
        content: content.trim(),
        fileIds: selectedReadyIds,
      });
    }
  };

  const messages = messagesQuery.data ?? [];
  const isEmpty = messages.length === 0 && !sendMessage.isPending;

  // Drop selections for documents that were deleted.
  useEffect(() => {
    setSelectedFileIds((prev) => {
      if ([...prev].every((id) => existingIds.has(id))) return prev;
      return new Set([...prev].filter((id) => existingIds.has(id)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs.length]);

  return (
    <div
      className="chat-view"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="drop-overlay">
          <div className="drop-overlay-card">
            <div className="drop-overlay-title">Drop documents to add them</div>
            <div className="drop-overlay-subtitle">PDF, DOCX, TXT or Markdown</div>
          </div>
        </div>
      )}
      <FilePanel chatId={chatId} upload={upload} />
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
        {readyDocs.length > 0 && (
          <div className="attach-row">
            <span className="attach-label">Reference:</span>
            {readyDocs.map((d) => {
              const on = selectedFileIds.has(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  className={`attach-chip${on ? " attach-chip-on" : ""}`}
                  onClick={() => toggleSelected(d.id)}
                  title={
                    on
                      ? "Click to stop referencing this document"
                      : "Click to force-reference this document"
                  }
                >
                  {on ? "✓ " : "+ "}
                  {d.name}
                </button>
              );
            })}
          </div>
        )}
        {isBlocked && (
          <div className="attach-hint">
            Waiting for {processingDocs.map((d) => d.name).join(", ")} to finish
            processing…
          </div>
        )}
        <form onSubmit={handleSend}>
          <input
            className="input-pill"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={
              isBlocked ? "Waiting for documents to process…" : "Type a message..."
            }
            disabled={sendMessage.isPending}
          />
          <button
            className="btn-pill"
            type="submit"
            disabled={sendMessage.isPending || !content.trim() || isBlocked}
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
