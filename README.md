# RadioBro — Radiology Knowledge Database

A production-ready personal radiology knowledge reference app for a radiology consultant.  
Built on Vite + React + TypeScript + Tailwind CSS + Supabase + Vercel.

---

## Setup

### 1. Supabase Project

1. Create a new project at [supabase.com](https://supabase.com).
2. Go to **SQL Editor** and run the migration files in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_seed_article_types.sql` (optional reference)
3. Go to **Storage** → create these buckets:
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

### Step 5: Use the ingestion workflow
- Go to **Ingestion Workspace**
- **Step 1**: Select source book and chunk → set article title and type → click **Generate Prompt**
- Copy the prompt → paste into Claude, GPT-4, or any AI model
- **Step 2**: Paste the AI JSON output → click **Import Draft Facts**
- Go to **Jobs & Review** → open your job → review each fact
- Click **Publish** on approved, evidence-backed facts
- Reject or flag unsupported facts

### Step 6: Review and publish
- Go to **Review Center** to resolve unsupported, conflict, and duplicate facts
- In the article editor, change status to **Published** when ready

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

## Ingestion JSON Format

Every fact must include:
- `evidence_text` — the exact sentence(s) from the source text
- `citation_label` — e.g. `Grainger p.412`
- `verification_status` — one of: `needs_review`, `approved`, `unsupported`, `conflict`, `duplicate_candidate`, `rejected`

See `src/lib/validation/ingestionSchema.ts` for the full Zod schema.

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
