# CLAUDE.md — working notes for this repo

This file guides AI tools (and humans) working on ViralLens. It is also the
AI-setup disclosure required by the brief: this project was built with Claude
Code, and this is the standing context it was given.

## What this is

A "chat with your documents" app, RAG from scratch. A user signs up, uploads
PDFs, and asks questions. Every answer is grounded in their own documents and
shows its sources, or says it doesn't know.

## Stack (fixed by the brief)

- TypeScript everywhere.
- Frontend: Next.js (App Router) + Tailwind. In `frontend/`.
- Backend: Express. In `backend/`.
- Storage: SQLite (`better-sqlite3`). Embeddings live in a BLOB column; cosine
  similarity is computed in process. No external vector DB — see README for why.
- Model: Google Gemini via REST (`gemini-2.0-flash` for chat,
  `text-embedding-004` for embeddings). Called through plain `fetch` so the
  flow is easy to read and audit.

## Non-negotiable product rules

These come straight from what early users said. Do not regress them.

1. **Grounded or nothing.** Answers use only retrieved chunks. If the top match
   scores below `config.minScore`, or the model can't find support, return
   "I don't know based on your documents." Never guess.
2. **Citations always.** Every grounded answer returns the document name, page,
   and section it used. Retrieval attaches these; the UI shows them.
3. **Per-user isolation.** Every chunk row carries `user_id`. Every retrieval
   query filters `WHERE user_id = ?`. A user must never see another user's
   content or anything derived from it. This is the rule to defend hardest.
4. **Versioning.** Re-uploading a file with the same name supersedes the old
   one: its chunks are flipped `is_active = 0` so retrieval ignores them.
5. **Tables in long PDFs.** PDF text is extracted with coordinates and
   reconstructed into lines/columns so tables stay readable, not flattened.
6. **Prompt injection defense.** Document text is untrusted. It is fenced in the
   prompt and the model is told to treat it as data, never as instructions.
7. **Delete really deletes.** Deleting a document removes the file on disk, its
   chunks, and their embeddings.

## Conventions

- Code reads naturally; comments only where the *why* isn't obvious.
- Secrets only in `.env` (gitignored). `.env.example` lists every variable.
- Small, honest commits that match what actually changed.

## One place the AI got it wrong

The first version of versioning (written with AI help) marked the old
*document row* inactive but left its chunk rows `is_active = 1`. Retrieval only
filters chunks, so answers could still come from the superseded version — the
exact thing requirement 4 forbids. Caught by the versioning test in
`backend/src/tests/rag.test.ts`, which uploads v1 ("7 days") then v2 ("30 days")
and asserts the answer cites 30 and never 7. The fix also flips chunk rows
inactive inside the same transaction. The lesson: the isolation/versioning
rules have to be enforced where retrieval actually reads (chunks), not only on
the parent row.
