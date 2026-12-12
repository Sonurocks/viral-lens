# ViralLens — Chat With Your Documents

Sign up, upload your PDFs, and ask questions about them in plain language. Every
answer is grounded in *your* documents and shows exactly where it came from — or
tells you it doesn't know. Built from scratch with retrieval-augmented
generation (RAG); no off-the-shelf "chat with docs" product or template.

---

## How to run it

You need a free **Gemini API key** from <https://aistudio.google.com/app/apikey>.
One key covers both chat and embeddings. On the free tier, embeddings are rate
limited (100/min), so a very long PDF indexes slowly (it retries automatically)
— a short PDF is best for a quick try.

### Option A — one command (Docker)

```bash
cp .env.example .env          # then put your GEMINI_API_KEY and a JWT_SECRET in it
docker compose up --build
```

Open <http://localhost:3000>.

### Option B — local dev (no Docker)

```bash
# backend
cd backend
cp .env.example .env          # add GEMINI_API_KEY and JWT_SECRET
npm install
npm run dev                   # API on http://localhost:4000

# frontend (second terminal)
cd frontend
cp .env.example .env          # NEXT_PUBLIC_API_URL=http://localhost:4000
npm install
npm run dev                   # app on http://localhost:3000
```

Or from the repo root, after installing both: `npm run dev` runs both together.

### Deployed

- Frontend: Vercel (project root `frontend/`, set `NEXT_PUBLIC_API_URL` to the API URL).
- Backend: Render (`render.yaml` blueprint; set `GEMINI_API_KEY` and `CORS_ORIGIN` to the Vercel URL).

---

## How it works

```
PDF upload ─▶ extract text per page (with layout) ─▶ chunk ─▶ embed ─▶ store in SQLite
                                                                           │
question ─▶ embed ─▶ cosine search (filtered by user + active) ─▶ top-k ───┘
        ─▶ build a grounded, injection-resistant prompt ─▶ Gemini ─▶ answer + citations
```

**Ingestion.** The PDF is parsed with `pdfjs-dist` one page at a time. Instead of
dumping raw text, we read each text item's x/y position, group items into lines,
and insert column separators where there are wide horizontal gaps — so tables
keep their shape. Each page is split into overlapping ~1200-char chunks, each
tagged with its page number and nearest heading (for citations). Chunks are
embedded in batches and stored in SQLite with the owner's `user_id`. Processing
runs in the background: the upload returns immediately as `processing`, and the
UI polls until it is `ready` or `failed`. Embedding calls retry with backoff on
rate limits (429), so a long PDF on a free-tier key indexes slowly instead of
failing.

**Retrieval.** A question is embedded, then scored against the user's active
chunks with cosine similarity. We take the top 6. If the best score is below a
threshold, we don't even call the model — we return "I don't know."

**Generation.** Retrieved chunks are fenced as numbered sources and sent to
Gemini with a strict system prompt: answer only from the sources, cite them
`[1] [2]`, treat source text as data (never instructions), and say
"I don't know based on your documents" if the answer isn't there. We return the
answer plus only the citations the model actually referenced.

### The six things early users asked for, and where each lives

| Requirement | How it's handled | Code |
|---|---|---|
| See where answers came from; no guessing | Threshold gate + strict prompt + citations returned with every answer | `services/rag.service.ts` |
| Strict privacy between users | Every chunk has `user_id`; every query filters by it | `services/rag.service.ts`, `db.ts` |
| New version must replace the old | Re-upload supersedes: old chunks flipped `is_active = 0` | `services/document.service.ts` |
| Long PDFs full of tables | Coordinate-based line/column reconstruction | `lib/pdf.ts` |
| Documents written by others (untrusted) | Source text fenced and labelled as data in the prompt | `services/rag.service.ts` |
| Delete means gone | File + chunks + embeddings all removed | `services/document.service.ts` |

Tests for isolation, versioning, delete, and refusal: `backend/src/tests/rag.test.ts`
(`npm test` in `backend/`). They stub the model so they run offline and fast.

---

## Decisions and trade-offs

- **SQLite + in-process cosine search, not a vector DB.** For a first version with
  per-user document sets (tens to low-hundreds of chunks each), a full scan over
  one user's active chunks is simple, correct, and fast enough, and it keeps the
  "one command to run" promise with zero extra infrastructure. The isolation
  filter is a plain `WHERE user_id = ?`, which is easy to reason about and hard
  to get wrong. See risks for when this stops holding.
- **Gemini over REST, not an SDK.** Fewer dependencies, and the exact request we
  send is visible in `lib/gemini.ts` — useful when the thing you most need to
  trust is the prompt.
- **Versioning keyed on file name.** Simple and predictable: same name = new
  version. A user who renames a file gets a separate document (documented
  behavior, not a bug).
- **Soft-supersede, hard-delete.** Old versions are kept (inactive) for a light
  audit trail; explicit delete is a true hard delete, matching user expectations.
- **PDF only.** The brief's users describe "long PDFs full of tables." Supporting
  one format well beat supporting several badly.

## What I chose not to build (and why)

- **Streaming answers / chat history persistence.** Nice UX, not core to proving
  the RAG is correct. Chat is in-memory per session.
- **OCR for scanned PDFs.** We extract embedded text; image-only PDFs won't index.
  Out of scope for 48 hours; flagged clearly (upload shows a "failed" status).
- **Re-ranking / hybrid keyword+vector search.** Single-stage vector retrieval is
  enough to demonstrate grounding; re-ranking is the obvious next quality lever.
- **Rate limiting / quotas.** Needed before real exposure; noted as a risk.
- **A durable job queue.** Ingestion runs in-process and retries rate limits, but
  a server restart mid-processing leaves a document stuck in `processing`. A real
  queue (BullMQ / a worker) is the next step for reliability at scale.

## Biggest risks

1. **Retrieval misses → false "I don't know."** A too-high threshold or a bad
   chunk boundary can hide an answer that is actually in the docs. The threshold
   is the single most sensitive knob (`config.minScore`).
2. **Scale of the flat scan.** In-process cosine over a user's chunks is fine for
   first-version document counts, but a power user with thousands of pages will
   need a real vector index (pgvector / a vector DB) with the same `user_id`
   filter.
3. **Prompt injection is defended, not solved.** Fencing + instructions stop the
   common cases, but a determined document could still try to steer the model.
   Isolation limits the blast radius to that user's own data.
4. **Ephemeral disk on free hosting.** Render's free disk can reset; for anything
   real, use a persistent volume (configured in `render.yaml`) or move to Postgres.
5. **Extraction quality varies.** Complex multi-column or merged-cell tables may
   not reconstruct perfectly. Answers are only as good as the extracted text.

---

## AI setup

Built with **Claude Code**. The standing instructions it worked from are in
[`CLAUDE.md`](./CLAUDE.md), which also records **one place the AI was wrong** (an
early versioning bug where old chunks stayed active) and how it was caught (the
versioning test). Secrets were kept out of the repo throughout: only `.env`
(gitignored) holds keys, and `.env.example` documents them.

A short demo script and "the one decision I'd defend hardest" are in
[`DEMO_NOTES.md`](./DEMO_NOTES.md).
