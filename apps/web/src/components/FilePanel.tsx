import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC, trpcClient } from "../trpc";
import type { FileStatus } from "@legora/server/trpc";

interface Props {
  chatId: string;
}

const ACCEPT = ".pdf,.docx,.txt,.md";

const STATUS_LABEL: Record<FileStatus, string> = {
  uploading: "Uploading…",
  processing: "Processing…",
  ready: "Ready",
  failed: "Failed",
};

export default function FilePanel({ chatId }: Props) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filesQuery = useQuery(
    trpc.file.listByChat.queryOptions(
      { chatId },
      {
        // Poll while any document is still uploading or processing, then stop.
        refetchInterval: (query) => {
          const data = query.state.data;
          const pending = data?.some(
            (d) => d.status === "uploading" || d.status === "processing",
          );
          return pending ? 1500 : false;
        },
      },
    ),
  );

  const invalidate = () =>
    queryClient.invalidateQueries({
      queryKey: trpc.file.listByChat.queryKey({ chatId }),
    });

  const deleteFile = async (fileId: string) => {
    setError(null);
    try {
      await trpcClient.file.delete.mutate({ fileId });
      await invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document");
    }
  };

  const retryFile = async (fileId: string) => {
    setError(null);
    try {
      await trpcClient.file.retry.mutate({ fileId });
      await invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to retry document");
    }
  };

  const uploadOne = async (file: File) => {
    // 1. Reserve a row + presigned URL. 2. PUT bytes straight to storage.
    // 3. Confirm so the server marks it ready.
    const { uploadUrl, fileId } = await trpcClient.file.createUploadUrl.mutate({
      chatId,
      name: file.name,
      mimeType: file.type || undefined,
      size: file.size,
    });
    await invalidate(); // surface the `uploading` row immediately

    const put = await fetch(uploadUrl, { method: "PUT", body: file });
    if (!put.ok) {
      throw new Error(`Upload to storage failed (${put.status})`);
    }

    await trpcClient.file.confirmUpload.mutate({ fileId });
    await invalidate();
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      for (const file of Array.from(fileList)) {
        await uploadOne(file);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
      await invalidate();
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const docs = filesQuery.data ?? [];

  return (
    <div className="doc-panel">
      <div className="doc-panel-header">
        <span className="doc-panel-title">Documents</span>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => handleFiles(e.target.files)}
        />
        <button
          className="doc-upload-btn"
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          {busy ? "Uploading…" : "+ Upload"}
        </button>
      </div>

      {error && <p className="doc-panel-error">{error}</p>}

      <div className="doc-list">
        {filesQuery.isError && (
          <span className="doc-empty">Failed to load documents.</span>
        )}
        {!filesQuery.isError && docs.length === 0 && (
          <span className="doc-empty">No documents yet. Upload one to add context.</span>
        )}
        {docs.map((doc) => (
          <div key={doc.id} className="doc-chip" title={doc.name}>
            <span className="doc-chip-name">{doc.name}</span>
            <span
              className={`doc-status doc-status-${doc.status}`}
              title={doc.status === "failed" && doc.error ? doc.error : undefined}
            >
              {STATUS_LABEL[doc.status]}
            </span>
            {doc.status === "failed" && (
              <button
                className="doc-chip-retry"
                type="button"
                onClick={() => retryFile(doc.id)}
              >
                Retry
              </button>
            )}
            <button
              className="doc-chip-delete"
              type="button"
              aria-label={`Delete ${doc.name}`}
              title="Delete document"
              onClick={() => deleteFile(doc.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
