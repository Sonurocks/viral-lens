import fs from "node:fs";
import Database from "better-sqlite3";
import { config } from "./config";

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(config.uploadsDir, { recursive: true });

export const db = new Database(config.dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id         TEXT PRIMARY KEY,
    email      TEXT NOT NULL UNIQUE,
    password   TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    version     INTEGER NOT NULL,
    is_active   INTEGER NOT NULL DEFAULT 1,
    file_path   TEXT NOT NULL,
    page_count  INTEGER NOT NULL,
    status      TEXT NOT NULL,
    error       TEXT,
    created_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chunks (
    id          TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_active   INTEGER NOT NULL DEFAULT 1,
    page        INTEGER NOT NULL,
    section     TEXT,
    content     TEXT NOT NULL,
    embedding   BLOB NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_documents_user ON documents(user_id);
  CREATE INDEX IF NOT EXISTS idx_chunks_lookup ON chunks(user_id, is_active);
`);

export interface UserRow {
  id: string;
  email: string;
  password: string;
  created_at: number;
}

export interface DocumentRow {
  id: string;
  user_id: string;
  name: string;
  version: number;
  is_active: number;
  file_path: string;
  page_count: number;
  status: string;
  error: string | null;
  created_at: number;
}

export interface ChunkRow {
  id: string;
  document_id: string;
  user_id: string;
  is_active: number;
  page: number;
  section: string | null;
  content: string;
  embedding: Buffer;
}
