import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";

// A unit of extracted text. Paged formats (PDF) yield one entry per page with
// a 1-based page number; flat formats (DOCX, text) yield a single entry with
// page = null.
export interface ParsedPage {
  page: number | null;
  text: string;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export async function parseDocument(
  name: string,
  mimeType: string | null,
  bytes: Buffer,
): Promise<ParsedPage[]> {
  const ext = extensionOf(name);

  if (ext === "pdf" || mimeType === "application/pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];
    return pages.map((t, i) => ({ page: i + 1, text: t ?? "" }));
  }

  if (ext === "docx" || (mimeType?.includes("wordprocessingml") ?? false)) {
    const { value } = await mammoth.extractRawText({ buffer: bytes });
    return [{ page: null, text: value }];
  }

  // Plain text / markdown.
  return [{ page: null, text: bytes.toString("utf-8") }];
}
