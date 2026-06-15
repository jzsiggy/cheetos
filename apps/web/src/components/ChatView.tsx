import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "../trpc";
import type { MessageRole } from "@legora/server/trpc";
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
          <MessageBubble key={msg.id} role={msg.role} content={msg.content} />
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

function MessageBubble({ role, content }: { role: MessageRole; content: string }) {
  return (
    <div className={`message-row ${role}`}>
      <div className={`message-bubble ${role}`}>
        {role === "assistant" && (
          <div className="message-role-label">Assistant</div>
        )}
        {content}
      </div>
    </div>
  );
}
