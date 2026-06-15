import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "../trpc";

interface Props {
  selectedChatId: string | null;
  onSelectChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
}

export default function ChatList({ selectedChatId, onSelectChat, onDeleteChat }: Props) {
  const [title, setTitle] = useState("");
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const chatsQuery = useQuery(trpc.chat.list.queryOptions());

  const createChat = useMutation(
    trpc.chat.create.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: trpc.chat.list.queryKey() });
        setTitle("");
      },
    })
  );

  const deleteChat = useMutation(
    trpc.chat.delete.mutationOptions({
      onSuccess: (_data, variables) => {
        queryClient.invalidateQueries({ queryKey: trpc.chat.list.queryKey() });
        onDeleteChat(variables.id);
      },
    })
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim()) {
      createChat.mutate({ title: title.trim() });
    }
  };

  return (
    <div className="chat-list">
      <header className="chat-list-header">
        <h2>Zegora</h2>
        <form onSubmit={handleCreate} className="chat-list-form">
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="New chat title..."
          />
          <button
            className="btn-primary"
            type="submit"
            disabled={createChat.isPending || !title.trim()}
          >
            {createChat.isPending ? "Creating..." : "Create Chat"}
          </button>
        </form>
        {createChat.isError && (
          <p className="error-text">Failed to create chat. Please try again.</p>
        )}
      </header>

      <div className="chat-list-items">
        {chatsQuery.isLoading && (
          <p className="empty-text">Loading chats...</p>
        )}

        {chatsQuery.isError && (
          <p className="error-text">Failed to load chats. Please refresh.</p>
        )}

        {chatsQuery.data?.map((chat) => (
          <ChatItem
            key={chat.id}
            title={chat.title}
            selected={chat.id === selectedChatId}
            onSelect={() => onSelectChat(chat.id)}
            onDelete={() => deleteChat.mutate({ id: chat.id })}
          />
        ))}

        {chatsQuery.data?.length === 0 && (
          <p className="empty-text">No chats yet. Create one to get started.</p>
        )}
      </div>
    </div>
  );
}

function ChatItem({
  title,
  selected,
  onSelect,
  onDelete,
}: {
  title: string;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={`chat-item ${selected ? "selected" : ""}`}
      onClick={onSelect}
    >
      <span className="chat-item-title">{title}</span>
      <button
        className="chat-item-delete"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
      >
        ×
      </button>
    </div>
  );
}
