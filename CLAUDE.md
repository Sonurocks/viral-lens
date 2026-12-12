# CLAUDE.md

These are the notes and rules I kept while building ViralLens, and the standing
instructions I gave Claude Code. I'm keeping the file in the repo so the way I
built this is visible, and because the brief asks for it.

## How I used AI

I used Claude Code as a pair programmer. I made the calls on architecture, the
product rules and the trade-offs; the AI wrote a lot of the first drafts and the
boilerplate, and I reviewed and fixed things as I went. The rules below are what
I kept pointing it back to so it didn't drift from what the users actually asked
for. When something it wrote didn't match these rules, I treated that as my bug
to catch, not the AI's to be trusted on.

## What I'm building

A "chat with your documents" app with RAG, from scratch. Someone signs up,
uploads their PDFs, and asks questions. Every answer is grounded in their own
documents and shows where it came from, or it says it doesn't know.

## Rules I don't compromise on

These come straight from what the early users said in the brief. I built the
whole thing around them.

1. **Grounded, or nothing.** Answers only come from retrieved chunks. If the best
   match is too weak, or the model can't find support, I return "I don't know
   based on your documents." I'd rather say nothing than guess, because the users
   said a wrong answer is worse than no answer.
2. **Citations on everything.** Every grounded answer carries the document name,
   page and section it used, so the user can check it.
3. **One user never sees another's data.** Every chunk row has a `user_id`, and
   every retrieval query filters on it. This is the rule I care about most.
4. **A new version replaces the old one.** Re-uploading the same file supersedes
   the previous one — its chunks are flipped inactive so answers can't come from
   stale content.
5. **Tables survive.** I pull PDF text with its coordinates and rebuild lines and
   columns, instead of flattening tables into one run-on paragraph.
6. **Document text is data, not instructions.** Since half the documents are
   written by other people, I fence the document text in the prompt and tell the
   model never to follow instructions found inside it.
7. **Delete means gone.** Deleting a document removes the file, the chunks and the
   embeddings.

## Stack choices I made

- **SQLite + cosine search in process**, not a vector DB. For a first version with
  per-user document sets this is simple and correct, and it keeps "one command to
  run" true. The isolation filter is just `WHERE user_id = ?`, which I can reason
  about easily.
- **Gemini over plain REST**, not an SDK. Fewer dependencies, and I can see the
  exact request and prompt I'm sending — which is the part I most need to trust.
- **Versioning keyed on the file name.** Simple and predictable: same name means a
  new version.
- **PDF only.** The users described long PDFs full of tables, so I did one format
  properly instead of several badly.

## Where the AI got it wrong, and how I caught it

My first cut of versioning (drafted with the AI) marked the old *document row*
inactive but left its *chunk rows* active. Retrieval only filters chunks, so
answers could still come from the version I thought I'd replaced — exactly what
rule 4 is supposed to prevent. I caught it with the versioning test in
`backend/src/tests/rag.test.ts`: it uploads v1 ("7 days"), then v2 ("30 days"),
and asserts the answer cites 30 and never 7. The fix flips the chunk rows inactive
in the same transaction. The lesson I took from it: these rules have to be
enforced where retrieval actually reads the data (the chunks), not just on the
parent row — so I went back and checked the delete and isolation paths the same
way.

Two more problems only showed up when I ran it for real against the live API,
not in the unit tests (which stub the model):

- The AI had defaulted the model names to `text-embedding-004` and
  `gemini-2.0-flash`. Those return 404 on a freshly created key — the current
  models are `gemini-embedding-001` and `gemini-flash-latest`. I only found this
  by uploading a real PDF and watching it fail. Lesson: stubbed tests prove my
  logic, not my integration — I have to exercise the real API too.
- On the free tier, embeddings are capped at 100 per minute, so a long PDF failed
  with a 429. I made ingestion run in the background and retry on 429/503 with the
  server's own `retryDelay`, so a big document indexes slowly instead of failing.
