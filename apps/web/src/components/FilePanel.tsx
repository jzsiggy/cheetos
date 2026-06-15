import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC, trpcClient } from "../trpc";
import type { FileStatus } from "@legora/server/trpc";
import type { DocumentUpload } from "../hooks/useDocumentUpload";

interface Props {
  chatId: string;
  upload: DocumentUpload;
}

export const ACCEPT = ".pdf,.docx,.txt,.md";

const STATUS_LABEL: Record<FileStatus, string> = {
  uploading: "Uploading…",
  processing: "Processing…",
  ready: "Ready",
  failed: "Failed",
};

export default function FilePanel({ chatId, upload }: Props) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
    setActionError(null);
    try {
      await trpcClient.file.delete.mutate({ fileId });
      await invalidate();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete document");
    }
  };

  const retryFile = async (fileId: string) => {
    setActionError(null);
    try {
      await trpcClient.file.retry.mutate({ fileId });
      await invalidate();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to retry document");
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    await upload.uploadFiles(fileList);
    if (inputRef.current) inputRef.current.value = "";
  };

  const docs = filesQuery.data ?? [];
  const error = upload.error ?? actionError;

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
          disabled={upload.busy}
        >
          {upload.busy ? "Uploading…" : "+ Upload"}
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
