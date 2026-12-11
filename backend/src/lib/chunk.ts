import { config } from "../config";
import type { PdfPage } from "./pdf";

export interface Chunk {
  page: number;
  section: string | null;
  content: string;
}

// A short, heading-like line: title case or ALL CAPS, not too long, no trailing
// period. Used only as a hint for citations, so a loose guess is fine.
function looksLikeHeading(line: string): boolean {
  const t = line.trim();
  if (t.length < 3 || t.length > 80) return false;
  if (/[.:;]$/.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 10) return false;
  const isUpper = t === t.toUpperCase() && /[A-Z]/.test(t);
  const isNumbered = /^\d+(\.\d+)*\s+\S/.test(t);
  return isUpper || isNumbered;
}

function splitText(text: string, size: number, overlap: number): string[] {
  const clean = text.replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length <= size) return clean ? [clean] : [];

  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    // Prefer to break on a paragraph or line boundary near the limit.
    if (end < clean.length) {
      const window = clean.slice(start, end);
      const breakAt = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"));
      if (breakAt > size * 0.5) end = start + breakAt;
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    start = end - overlap;
  }
  return chunks;
}

export function chunkPages(pages: PdfPage[]): Chunk[] {
  const chunks: Chunk[] = [];
  let currentSection: string | null = null;

  for (const { page, text } of pages) {
    // Track the most recent heading seen so each chunk carries a section hint.
    for (const line of text.split("\n")) {
      if (looksLikeHeading(line)) currentSection = line.trim();
    }
    const sectionForPage = currentSection;
    for (const content of splitText(text, config.chunkSize, config.chunkOverlap)) {
      chunks.push({ page, section: sectionForPage, content });
    }
  }
  return chunks;
}
