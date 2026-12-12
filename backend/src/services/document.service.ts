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

export function createDocument(userId: string, originalName: string, buffer: Buffer): DocumentView {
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

  return toView(doc);
}

export async function processDocument(userId: string, docId: string, buffer: Buffer): Promise<void> {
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
}

export async function ingestDocument(
  userId: string,
  originalName: string,
  buffer: Buffer,
): Promise<DocumentView> {
  const doc = createDocument(userId, originalName, buffer);
  await processDocument(userId, doc.id, buffer);
  return toView(getDocument(userId, doc.id)!);
}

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
    //
  }
  return true;
}
