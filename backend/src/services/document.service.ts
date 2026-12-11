import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { db, type DocumentRow } from "../db";
import { chunkPages } from "../lib/chunk";
import { embedTexts } from "../lib/gemini";
import { newId } from "../lib/id";
import { extractPdf } from "../lib/pdf";
import { toBuffer } from "../lib/vector";

export interface DocumentView {
  id: string;
  name: string;
  version: number;
  isActive: boolean;
  pageCount: number;
  status: string;
  error: string | null;
  createdAt: number;
}

function toView(row: DocumentRow): DocumentView {
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    isActive: row.is_active === 1,
    pageCount: row.page_count,
    status: row.status,
    error: row.error,
    createdAt: row.created_at,
  };
}

export function listDocuments(userId: string): DocumentView[] {
  const rows = db
    .prepare("SELECT * FROM documents WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as DocumentRow[];
  return rows.map(toView);
}

export function getDocument(userId: string, docId: string): DocumentRow | undefined {
  return db
    .prepare("SELECT * FROM documents WHERE id = ? AND user_id = ?")
    .get(docId, userId) as DocumentRow | undefined;
}

// Re-uploading a file with the same name creates a new version. The previous
// active version (and its chunks) is flipped inactive so retrieval can never
// pull an answer from stale content. We keep the old rows for an audit trail;
// a hard delete is a separate, explicit action.
function supersedePrevious(userId: string, name: string): number {
  const prev = db
    .prepare("SELECT MAX(version) AS v FROM documents WHERE user_id = ? AND name = ?")
    .get(userId, name) as { v: number | null };
  const nextVersion = (prev.v ?? 0) + 1;

  const deactivate = db.transaction(() => {
    db.prepare("UPDATE documents SET is_active = 0 WHERE user_id = ? AND name = ?").run(userId, name);
    db.prepare("UPDATE chunks SET is_active = 0 WHERE user_id = ? AND document_id IN (SELECT id FROM documents WHERE user_id = ? AND name = ?)").run(
      userId,
      userId,
      name,
    );
  });
  deactivate();
  return nextVersion;
}

export async function ingestDocument(
  userId: string,
  originalName: string,
  buffer: Buffer,
): Promise<DocumentView> {
  const name = originalName.trim();
  const version = supersedePrevious(userId, name);

  const docId = newId();
  const filePath = path.join(config.uploadsDir, `${docId}.pdf`);
  fs.writeFileSync(filePath, buffer);

  const doc: DocumentRow = {
    id: docId,
    user_id: userId,
    name,
    version,
    is_active: 1,
    file_path: filePath,
    page_count: 0,
    status: "processing",
    error: null,
    created_at: Date.now(),
  };
  db.prepare(
    `INSERT INTO documents (id, user_id, name, version, is_active, file_path, page_count, status, error, created_at)
     VALUES (@id, @user_id, @name, @version, @is_active, @file_path, @page_count, @status, @error, @created_at)`,
  ).run(doc);

  try {
    const pages = await extractPdf(buffer);
    const chunks = chunkPages(pages);
    if (chunks.length === 0) throw new Error("No readable text found in this PDF");

    const embeddings = await embedTexts(chunks.map((c) => c.content));

    const insertChunk = db.prepare(
      `INSERT INTO chunks (id, document_id, user_id, is_active, page, section, content, embedding)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?)`,
    );
    const insertAll = db.transaction(() => {
      chunks.forEach((chunk, i) => {
        insertChunk.run(
          newId(),
          docId,
          userId,
          chunk.page,
          chunk.section,
          chunk.content,
          toBuffer(embeddings[i]),
        );
      });
      db.prepare("UPDATE documents SET status = 'ready', page_count = ? WHERE id = ?").run(
        pages.length,
        docId,
      );
    });
    insertAll();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Processing failed";
    db.prepare("UPDATE documents SET status = 'failed', error = ? WHERE id = ?").run(message, docId);
  }

  return toView(getDocument(userId, docId)!);
}

// A real delete: the file on disk, every chunk and its embedding, and the
// document row. Scoped to the owner so one user can never delete another's data.
export function deleteDocument(userId: string, docId: string): boolean {
  const doc = getDocument(userId, docId);
  if (!doc) return false;

  db.transaction(() => {
    db.prepare("DELETE FROM chunks WHERE document_id = ? AND user_id = ?").run(docId, userId);
    db.prepare("DELETE FROM documents WHERE id = ? AND user_id = ?").run(docId, userId);
  })();

  try {
    if (fs.existsSync(doc.file_path)) fs.unlinkSync(doc.file_path);
  } catch {
    // File already gone; the DB rows are what matter for retrieval.
  }
  return true;
}
