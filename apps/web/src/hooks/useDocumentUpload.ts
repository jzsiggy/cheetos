import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTRPC, trpcClient } from "../trpc";

export interface DocumentUpload {
  uploadFiles: (files: FileList | File[] | null) => Promise<void>;
  busy: boolean;
  error: string | null;
  clearError: () => void;
}

// Shared upload flow used by both the upload button and the drag-and-drop zone.
// For each file: reserve a row + presigned URL, PUT the bytes straight to
// storage, then confirm so the server begins processing.
export function useDocumentUpload(chatId: string): DocumentUpload {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const invalidate = () =>
    queryClient.invalidateQueries({
      queryKey: trpc.file.listByChat.queryKey({ chatId }),
    });

  const uploadOne = async (file: File) => {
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

  const uploadFiles = async (files: FileList | File[] | null) => {
    const arr = files ? Array.from(files) : [];
    if (arr.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      for (const file of arr) {
        await uploadOne(file);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
      await invalidate();
    } finally {
      setBusy(false);
    }
  };

  return { uploadFiles, busy, error, clearError: () => setError(null) };
}
