# RadioBro — Radiology Knowledge Database

A production-ready personal radiology knowledge reference app for a radiology consultant.  
Built on Vite + React + TypeScript + Tailwind CSS + Supabase + Vercel.

---

## Setup

### 1. Supabase Project

1. Create a new project at [supabase.com](https://supabase.com).
2. Go to **SQL Editor** and run the migration files in order:
   - `supabase/migrations/001_initial_schema.sql` — tables, RLS, FTS, RPCs
   - `supabase/migrations/003_production_fixes.sql` — indexes, storage buckets, bug fixes

   > `002_seed_article_types.sql` is informational only — types are seeded automatically on first login.

3. Storage buckets are created by migration 003. If you prefer to create them manually:
   - `article-images` — set to **Public**
   - `source-pdfs` — Private
   - `exports` — Private

### 2. Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in your Supabase values from your project Settings → API:

```
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

**Never commit `.env` to git.**

### 3. Local Development

```bash
npm install
npm run dev
```

### 4. Vercel Deployment

1. Push to GitHub.
2. Import the repo in [Vercel](https://vercel.com).
3. Add environment variables in Vercel dashboard:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Framework: Vite (auto-detected).
5. `vercel.json` handles SPA routing automatically.

---

## First Use

### Step 1: Create your account
Go to your deployed URL → Sign Up → confirm email → Sign In.
Default article types are seeded automatically on first login.

### Step 2: Add a source book
- Go to **Source Library** → **Add Book**
- Fill in title, abbreviation (e.g. `Grainger`), edition, year

### Step 3: Add source chunks
- Select your book in Source Library
- Click **Add Source Chunk**
- Paste OCR'd or copied text from the textbook
- Fill in chapter, section, page numbers

### Step 4: Create your first article
- Go to **Articles** → **New Article**
- Fill in title, type (e.g. Disease/Entity), summary
- Click **Create**
- Then go to **Edit** → **Apply Template** to scaffold all sections
- Add blocks to each section

### Step 5: Use the 6-step ingestion workflow

The Ingestion Workspace has 6 panels:

**Panel 1 — Source Setup**
- Select a source book and source chunk (or paste raw text)
- Fill in chapter, section, and page numbers — these become the citation label for every fact

**Panel 2 — Target Article**
- Link to an existing article (to append facts) or enter a new article title
- Select article type — the template sections guide the AI on how to organise content

**Panel 3 — Prompt Generator**
- Configure options: include existing content, duplicate/conflict detection, image suggestions
- Click **Generate Ingestion Prompt** — this builds a 25-rule no-hallucination prompt
- Click **Copy Prompt** → paste into Claude, GPT-4, or Gemini

**Panel 4 — Import AI Output**
- Paste the JSON output returned by the AI
- Click **Validate JSON** to check schema compliance
- Click **Import Draft Facts** — creates an ingestion job and imports all facts + aliases

**Panel 5 — Review Table**
- Open the ingestion job
- For each fact: **Publish** (adds to article with citation), **Approve**, **Flag**, **Reject**
- Facts without `evidence_text` are blocked from publishing
- Facts flagged as `unsupported` are blocked from the Publish panel
- Download **Export CSV** for the full review table

**Panel 6 — Publish**
- Summary of fact statuses
- Click **Publish Facts to Article** to push all pending (with evidence) facts to the article

### Step 6: Review Center
- Go to **Review Center** to resolve:
  - **Unsupported** — blocks with no evidence
  - **Needs Review** — blocks flagged during ingestion
  - **Conflicts** — contradictory facts
  - **Duplicates** — candidate duplicate facts
  - **Flagged** — OCR unclear, inference needed, or missing context issues from AI review_flags

### Step 7: Finalize article
- In the article editor, change status to **Published** when all facts are reviewed
- Export the article as **Markdown** (with footnote citations) or **JSON** (with full evidence)

---

## Article Types (default)

| # | Type | Slug |
|---|------|------|
| 1 | Disease / Entity | disease-entity |
| 2 | Anatomy | anatomy |
| 3 | Physiology / Pathophysiology | physiology |
| 4 | Imaging Sign | imaging-sign |
| 5 | Differential Diagnosis | differential |
| 6 | Imaging Protocol | protocol |
| 7 | Procedure / IR | procedure-ir |
| 8 | Classification / Staging | classification-staging |
| 9 | Normal Variant | normal-variant |
| 10 | Reporting Checklist | reporting-checklist |
| 11 | Modality Technique | modality-technique |
| 12 | Complication | complication |
| 13 | Syndrome | syndrome |
| 14 | Emergency / On-call | emergency-oncall |

---

## Ingestion JSON Format (v2)

The AI must output a JSON object matching this shape (enforced by Zod in `src/lib/validation/ingestionSchemaV2.ts`):

```json
{
  "article_title": "Pulmonary Embolism",
  "article_type": "disease-entity",
  "source": {
    "source_book_title": "Grainger & Allison's Diagnostic Radiology",
    "chapter": "Chapter 12",
    "section_title": "Pulmonary Vasculature",
    "page_start": 847,
    "page_end": 852,
    "citation_label": "Grainger p.847–852"
  },
  "proposed_aliases": [
    {
      "alias": "PE",
      "alias_type": "abbreviation",
      "evidence_text": "Pulmonary embolism (PE) is defined as...",
      "citation_label": "Grainger p.847",
      "verification_status": "supported"
    }
  ],
  "proposed_tags": [...],
  "proposed_sections": [...],
  "facts": [
    {
      "proposed_section_title": "Epidemiology",
      "proposed_parent_section_title": null,
      "proposed_bullet": "Incidence: 1–2 per 1000/year in general population",
      "block_type": "bullet",
      "label_type": "high_yield",
      "evidence_text": "The annual incidence of PE is approximately 1–2 per 1000 persons per year...",
      "citation_label": "Grainger p.847",
      "page_start": 847,
      "page_end": 847,
      "verification_status": "supported",
      "reason_for_status": "",
      "possible_duplicate_of": null,
      "possible_conflict_with": null,
      "notes": ""
    }
  ],
  "suggested_images": [...],
  "review_flags": [
    {
      "type": "ocr_unclear",
      "description": "Table 12.2 text is garbled",
      "evidence_text": "T@ble 12.2 sh0ws...",
      "citation_label": "Grainger p.849"
    }
  ]
}
```

`verification_status` values: `supported | needs_review | unsupported | conflict | duplicate_candidate | rejected`  
`review_flag.type` values: `ocr_unclear | unsupported | possible_conflict | possible_duplicate | inference_needed | missing_context`

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript, Vite 6 |
| Styling | Tailwind CSS v4 |
| State | Zustand, TanStack Query |
| Routing | React Router v7 |
| Validation | Zod |
| Backend | Supabase (Auth, Postgres, Storage, RLS) |
| Deployment | Vercel |

---

## Security

- RLS policies on every table — users only access their own data
- Supabase anon key used client-side (safe by RLS design)
- No private keys in client code
- Auth via Supabase Auth with email/password
- Sessions persist with auto-refresh
