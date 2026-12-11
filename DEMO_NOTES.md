# Demo notes

A short script for the demo video, then the one decision I'd defend hardest.

## Demo (aim for ~3 minutes)

1. **Sign up** as a brand-new user. Point out: anyone can, no setup.
2. **Upload a PDF** with tables (a policy or report). Show the status go from
   `processing` to `ready`, with page count and version `v1`.
3. **Ask a real question** whose answer is in the document. Read the answer, then
   point at the **Sources** block — document name, page, section, and the exact
   snippet it used.
4. **Ask something not in the document.** Show it says *"I don't know based on
   your documents"* instead of guessing. This is the whole point.
5. **Re-upload a newer version** of the same file with one fact changed. Show the
   old version drop under "Older versions (not used for answers)", then ask the
   question again — the answer now reflects the new version, and never cites the old.
6. **Delete a document.** Then ask about it again — the answer is gone, because
   the file, chunks, and embeddings were all removed.
7. **(Optional) Isolation.** Open a second account in a private window, upload a
   different doc, and show neither account can see the other's content or answers.

## The one decision I'd defend hardest

**Per-user isolation enforced at the data layer, as a mandatory `user_id` filter
on every retrieval — not as an application-level check bolted on top.**

Why this one: the users told us a wrong answer is worse than no answer, but the
*worst* answer is one built from someone else's private document. Everything else
in the product is quality; this is trust. So isolation isn't a feature flag or a
middleware guard that a future refactor could slip past — it's in the single
function that reads chunks (`retrieve` in `rag.service.ts`), which cannot run
without a `user_id`, and it's backed by a test that uploads two users' documents
and proves one can never cite the other's. If I had to cut everything else to one
sentence, it's this: no answer is ever assembled from data the asking user
doesn't own.

The honest trade-off: enforcing it in one read path (rather than, say, row-level
security in a database) means the guarantee is only as strong as that path being
the *only* way chunks are read. Today it is. If the app grew more read paths, I'd
move the filter down into the storage layer (pgvector with row-level security) so
it's impossible to query chunks without a user scope at all.
