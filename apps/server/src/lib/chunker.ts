import type { ParsedPage } from "./parser";

export interface DocumentChunkData {
  chunkIndex: number;
  sectionPath: string | null;
  page: number | null;
  charStart: number;
  charEnd: number;
  content: string;
  tokenCount: number;
}

// Rough token estimate (~4 chars/token) — good enough for budgeting.
const CHARS_PER_TOKEN = 4;
const TARGET_CHARS = 600 * CHARS_PER_TOKEN; // ~600 tokens
const MAX_CHARS = 800 * CHARS_PER_TOKEN; // hard cap before forcing a break
const OVERLAP_CHARS = 80 * CHARS_PER_TOKEN; // ~80 tokens of overlap
const MIN_CHUNK_CHARS = 1;

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / CHARS_PER_TOKEN));
}

interface Heading {
  level: number;
  title: string;
}

// Detect whether a line is a heading and at what depth, supporting markdown
// (`## Title`), legal numbering (`4.2 Termination`), and short ALL-CAPS titles.
function detectHeading(line: string): Heading | null {
  const t = line.trim();
  if (!t) return null;

  const md = t.match(/^(#{1,6})\s+(.+?)\s*#*$/);
  if (md) return { level: md[1].length, title: md[2].trim() };

  if (t.length <= 120) {
    const num = t.match(/^(\d+(?:\.\d+)*)\.?\s+\S.*$/);
    if (num) return { level: num[1].split(".").length, title: t };
  }

  if (
    t.length <= 80 &&
    t.split(/\s+/).length <= 12 &&
    /^[A-Z0-9][A-Z0-9 ,.'"()\-/&]+$/.test(t) &&
    /[A-Z]{2,}/.test(t)
  ) {
    return { level: 1, title: t };
  }

  return null;
}

interface Line {
  text: string;
  start: number;
  end: number;
}

function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let idx = 0;
  for (const raw of text.split("\n")) {
    lines.push({ text: raw, start: idx, end: idx + raw.length });
    idx += raw.length + 1; // +1 for the consumed "\n"
  }
  return lines;
}

// Find a natural break point at or before `end` (paragraph > line > word),
// without going earlier than a sensible minimum, so chunks split on boundaries.
function findBreak(text: string, from: number, end: number): number {
  const minEnd = from + Math.floor(TARGET_CHARS / 2);
  const para = text.lastIndexOf("\n\n", end);
  if (para > minEnd) return para;
  const line = text.lastIndexOf("\n", end);
  if (line > minEnd) return line;
  const space = text.lastIndexOf(" ", end);
  if (space > minEnd) return space;
  return end;
}

// Break a single [start, end) span of `pageText` into overlapping chunks that
// respect the size targets.
function packSpan(
  pageText: string,
  start: number,
  end: number,
  sectionPath: string | null,
  page: number | null,
  pageBase: number,
  emit: (chunk: Omit<DocumentChunkData, "chunkIndex">) => void,
): void {
  let pos = start;
  while (pos < end) {
    let chunkEnd = Math.min(pos + TARGET_CHARS, end);
    if (chunkEnd < end) {
      chunkEnd = findBreak(pageText, pos, chunkEnd);
      if (chunkEnd > pos + MAX_CHARS) chunkEnd = pos + MAX_CHARS;
    }

    const content = pageText.slice(pos, chunkEnd).trim();
    if (content.length >= MIN_CHUNK_CHARS) {
      emit({
        sectionPath,
        page,
        charStart: pageBase + pos,
        charEnd: pageBase + chunkEnd,
        content,
        tokenCount: estimateTokens(content),
      });
    }

    if (chunkEnd >= end) break;
    pos = Math.max(chunkEnd - OVERLAP_CHARS, pos + 1);
  }
}

// Structure-aware chunking with a boundary-aware fallback. Sections are built
// per page, so a chunk never crosses a page boundary. The heading stack is
// carried across pages so a section that continues onto the next page keeps its
// path.
export function chunkDocument(pages: ParsedPage[]): DocumentChunkData[] {
  const chunks: DocumentChunkData[] = [];
  const headingStack: string[] = [];
  let currentPath: string | null = null;
  let pageBase = 0;

  const pushHeading = (h: Heading): string => {
    headingStack.length = h.level - 1; // drop same/deeper levels
    headingStack[h.level - 1] = h.title;
    return headingStack.slice(0, h.level).filter(Boolean).join(" > ");
  };

  for (const { page, text } of pages) {
    const lines = splitLines(text);

    // Build (path, [start, end)) segments split at heading lines.
    const segments: { path: string | null; start: number; end: number }[] = [];
    let segStart = 0;
    let segPath = currentPath;

    for (const line of lines) {
      const heading = detectHeading(line.text);
      if (heading) {
        if (line.start > segStart) {
          segments.push({ path: segPath, start: segStart, end: line.start });
        }
        currentPath = pushHeading(heading);
        segPath = currentPath;
        segStart = line.start;
      }
    }
    segments.push({ path: segPath, start: segStart, end: text.length });

    for (const seg of segments) {
      packSpan(text, seg.start, seg.end, seg.path, page, pageBase, (chunk) =>
        chunks.push({ ...chunk, chunkIndex: chunks.length }),
      );
    }

    pageBase += text.length + 2; // pages joined conceptually by "\n\n"
  }

  return chunks;
}
