# Nosramus

[![CI](https://github.com/zeldwaif/nosramus/actions/workflows/ci.yml/badge.svg)](https://github.com/zeldwaif/nosramus/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Next.js](https://img.shields.io/badge/Next.js-16-black)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**A research assistant that answers questions about your papers and cites the exact passage it used.**
Import papers from arXiv, Semantic Scholar, a DOI or a PDF; ask a question; get a streamed answer
where every `[n]` expands to the quoted text, page and section it came from.

**Live demo:** [nosramus.vercel.app](https://nosramus.vercel.app) (sign in with Google)

![Nosramus landing page](docs/screenshots/landing.png)

## How it works

```mermaid
flowchart LR
  subgraph Ingest
    A[arXiv / Semantic Scholar / DOI / PDF] --> B[Extract text per page]
    B --> C[Section- and page-aware chunking]
    C --> D[Embed chunks · Voyage or OpenAI]
    D --> E[(Postgres + pgvector<br/>+ full-text index)]
  end
  subgraph Ask
    Q[Question] --> K{Cached?}
    K -- yes --> S[Stream cached answer]
    K -- no --> G[Agentic search loop<br/>up to 3 tool calls]
    G --> H[Hybrid retrieval<br/>vector + keyword, fused with RRF]
    H --> E
    H --> R[Cross-encoder rerank<br/>+ per-paper cap]
    R --> P[Claude answers from excerpts only]
    P --> T[Streamed answer with citations<br/>+ contradiction panel]
  end
```

## Engineering decisions

| Problem | What Nosramus does | Where |
| --- | --- | --- |
| Pure vector search misses exact terms (model names, symbols, acronyms) | **Hybrid retrieval**: pgvector cosine similarity and Postgres full-text search, merged with Reciprocal Rank Fusion (k = 60) | `lib/retrieval.ts`, `0005_hybrid_search.sql` |
| Top results are close but not the best excerpt | Over-fetch 30 candidates, **rerank with a cross-encoder**, and fall back to the fused order if the reranker is unavailable | `lib/rerank.ts` |
| One long paper crowds out the rest of the library | **Per-paper cap** applied after reranking | `lib/retrieval.ts` |
| Comparative questions need more than one search | **Bounded agentic loop**: Claude calls a `search_library` tool up to 3 times, results deduplicated | `lib/agent-retrieval.ts` |
| PDFs contain long runs with no sentence breaks | Chunker splits on paragraphs, then sentences, then words, with tested invariants: every chunk fits the budget and none is overlap-only | `lib/chunking.ts` |
| Papers disagree | The model flags conflicting claims in a structured block, parsed into a contradictions panel | `lib/contradictions.ts` |
| Repeated questions cost tokens and time | **Per-user response cache** keyed by SHA-256 of the normalized question and the selected papers, with a 1-hour TTL | `lib/query-cache.ts` |
| Did a change make retrieval better or worse? | **Golden-set evaluation**: keyword recall plus LLM-as-judge faithfulness (1–5) on fixed questions, run with `npm run eval` | `scripts/eval.ts`, `eval/golden-set.json` |

### Security

An early version of vector search took the user ID from the client, so a crafted request could
search another user's library. The fix moved identity to the database:

- **Row-level security** on every table, so each user can read only their own papers, chunks and conversations.
- The search functions are **`security invoker`** and read the user from the session (`auth.uid()`),
  never from request input (`0002_harden_match_chunks.sql`).
- The service-role key never reaches the browser; only server code uses it, through `lib/supabase/admin.ts`.
- After sign-in, only same-app relative paths are accepted as redirect targets, which blocks open redirects (`lib/safe-redirect.ts`, tested).

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4 |
| Auth | Supabase Auth (Google OAuth) |
| Data | Supabase Postgres + pgvector, full-text search, 9 SQL migrations |
| Storage | Supabase Storage (private `papers` bucket) |
| Generation | Anthropic Claude, streamed |
| Embeddings and rerank | Voyage AI (default) or OpenAI, 1024 dimensions |
| Quality | Vitest unit tests, ESLint, GitHub Actions CI, golden-set eval |

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

Before first use, run the SQL migrations in `supabase/migrations/` in order. `SETUP.md` walks through
every account, key and dashboard setting, and `/setup` in the running app checks your configuration.

```bash
npm test           # unit tests (Vitest)
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run build      # production build
npm run eval       # golden-set retrieval and answer evaluation (needs live keys)
```

CI runs typecheck, lint, tests and a production build on every push and pull request.

## Project layout

```
app/
  (app)/                authenticated shell: chat, library, usage
  api/chat/             retrieval + streaming answers
  api/papers/           search, import, upload, retry, delete, extracted facts
  api/conversations/    list, read, rename, delete
  login/ setup/ auth/   Google sign-in, configuration check, OAuth callback
components/             chat view, streaming text, citations, contradictions, library
lib/
  chunking.ts           paragraph → sentence → word splitter with overlap
  embeddings.ts         provider-agnostic embeddings
  ingest.ts             extract → chunk → embed → store
  retrieval.ts          hybrid search, RRF, rerank, per-paper cap
  agent-retrieval.ts    bounded tool-use search loop
  query-cache.ts        per-user answer cache
  contradictions.ts     parse conflicting-claim blocks
  sources/              arXiv, Semantic Scholar, identifier resolution
  supabase/             browser, server and service-role clients
supabase/migrations/    schema, RLS, hybrid search, facts, logs, cache
scripts/eval.ts         golden-set evaluation
```

## Limitations and next steps

- PDF extraction is text-only: figures and tables are not yet understood.
- The golden set is small (one paper, ten questions). Growing it across papers and domains is the
  next step for trustworthy retrieval comparisons.
- Cost and latency are logged per query (`/usage`), but there's no per-user budget yet.

## License

MIT
