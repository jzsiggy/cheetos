import { useState, useCallback } from "react";
import ChatList from "./components/ChatList";
import ChatView from "./components/ChatView";

export default function App() {
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);

  const handleDeleteChat = useCallback(
    (deletedId: string) => {
      if (deletedId === selectedChatId) {
        setSelectedChatId(null);
      }
    },
    [selectedChatId],
  );

  return (
    <div className="app-layout">
      <aside className="app-sidebar">
        <ChatList
          selectedChatId={selectedChatId}
          onSelectChat={setSelectedChatId}
          onDeleteChat={handleDeleteChat}
        />
      </aside>
      <main className="app-main">
        {selectedChatId ? (
          <ChatView chatId={selectedChatId} />
        ) : (
          <div className="app-empty-state">
            <p className="app-empty-text">
              Select a chat to start messaging
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
