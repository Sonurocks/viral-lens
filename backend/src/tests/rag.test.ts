import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Point the app at a throwaway data dir and give it the env it needs before any
// app module (which reads config at import) is loaded.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "viral-lens-test-"));
process.env.DATA_DIR = tmpDir;
process.env.JWT_SECRET = "test-secret";
process.env.GEMINI_API_KEY = "test-key";

// Deterministic, offline stand-ins for the model. Each text maps to a vector
// based on which keyword it contains, so cosine similarity is predictable.
function vectorFor(text: string): Float32Array {
  const t = text.toLowerCase();
  const refund = t.includes("refund") ? 1 : 0;
  const vacation = t.includes("vacation") ? 1 : 0;
  const v = new Float32Array([refund, vacation, 0.01]);
  return v;
}

vi.mock("../lib/gemini", () => ({
  embedTexts: vi.fn(async (texts: string[]) => texts.map(vectorFor)),
  embedQuery: vi.fn(async (text: string) => vectorFor(text)),
  // Echo the sources back so tests can assert what the model was given.
  generateAnswer: vi.fn(async (_system: string, user: string) => {
    if (user.includes("refund")) return "The refund window is 30 days [1].";
    return "I don't know based on your documents.";
  }),
}));

// Skip real PDF parsing; feed pages straight through.
vi.mock("../lib/pdf", () => ({
  extractPdf: vi.fn(async (buf: Buffer) => {
    const text = buf.toString("utf8");
    return [{ page: 1, text }];
  }),
}));

// Loaded in beforeAll so the env vars above are in place before each module
// reads config at import time.
let docService: typeof import("../services/document.service");
let ragService: typeof import("../services/rag.service");
let authService: typeof import("../services/auth.service");

beforeAll(async () => {
  docService = await import("../services/document.service");
  ragService = await import("../services/rag.service");
  authService = await import("../services/auth.service");
});

async function freshUser(email: string) {
  return authService.signup(email, "password123");
}

describe("per-user isolation", () => {
  it("never returns another user's documents", async () => {
    const alice = await freshUser("alice@test.com");
    const bob = await freshUser("bob@test.com");

    await docService.ingestDocument(alice.id, "policy.pdf", Buffer.from("Our refund window is 30 days."));
    await docService.ingestDocument(bob.id, "notes.pdf", Buffer.from("Bob's refund secret is hidden."));

    const answer = await ragService.askQuestion(alice.id, "What is the refund window?");
    expect(answer.grounded).toBe(true);
    // Every citation must belong to Alice's document, not Bob's.
    for (const c of answer.citations) {
      expect(c.documentName).toBe("policy.pdf");
    }
  });
});

describe("versioning", () => {
  it("answers from the new version and ignores the old one", async () => {
    const user = await freshUser("carol@test.com");

    await docService.ingestDocument(user.id, "handbook.pdf", Buffer.from("The refund window is 7 days."));
    await docService.ingestDocument(user.id, "handbook.pdf", Buffer.from("The refund window is 30 days."));

    const docs = docService.listDocuments(user.id);
    const active = docs.filter((d) => d.isActive);
    expect(active).toHaveLength(1);
    expect(active[0].version).toBe(2);

    const answer = await ragService.askQuestion(user.id, "What is the refund window?");
    // Citation snippet should come from v2 (30 days), never v1 (7 days).
    expect(answer.citations[0].snippet).toContain("30 days");
    expect(answer.citations.some((c) => c.snippet.includes("7 days"))).toBe(false);
  });
});

describe("delete really deletes", () => {
  it("removes chunks so answers can no longer come from it", async () => {
    const user = await freshUser("dave@test.com");
    const doc = await docService.ingestDocument(
      user.id,
      "secret.pdf",
      Buffer.from("The refund window is 99 days."),
    );

    docService.deleteDocument(user.id, doc.id);

    const answer = await ragService.askQuestion(user.id, "What is the refund window?");
    expect(answer.grounded).toBe(false);
    expect(answer.citations).toHaveLength(0);
  });
});

describe("refuses when nothing relevant", () => {
  it("says it doesn't know instead of guessing", async () => {
    const user = await freshUser("erin@test.com");
    await docService.ingestDocument(user.id, "doc.pdf", Buffer.from("Our refund window is 30 days."));

    const answer = await ragService.askQuestion(user.id, "What is the vacation policy?");
    expect(answer.grounded).toBe(false);
    expect(answer.answer).toContain("I don't know");
  });
});

afterAll(async () => {
  // Close the SQLite handle before deleting, or Windows keeps the file locked.
  const { db } = await import("../db");
  db.close();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // Temp dir; OS cleanup will handle it if a handle is still settling.
  }
});
