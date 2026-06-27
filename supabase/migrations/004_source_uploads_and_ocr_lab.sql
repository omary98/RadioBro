-- RadioBro: Migration 004
-- Source document uploads + OCR Lab tables + storage policies

-- =============================================
-- 1. EXTEND source_documents
-- =============================================
alter table public.source_documents
  add column if not exists original_file_name text,
  add column if not exists mime_type text,
  add column if not exists file_size bigint,
  add column if not exists updated_at timestamptz not null default now();

create trigger trg_source_documents_updated_at
  before update on public.source_documents
  for each row execute procedure update_updated_at_column();

-- =============================================
-- 2. ADD block_type to draft_facts
--    (needed for OCR Lab which may produce tables/callouts)
-- =============================================
alter table public.draft_facts
  add column if not exists block_type text not null default 'bullet';

-- =============================================
-- 3. ADD ocr_lab_run_id to ingestion_jobs
--    (links an ingestion job back to its OCR Lab run)
-- =============================================
alter table public.ingestion_jobs
  add column if not exists ocr_lab_run_id uuid;

-- =============================================
-- 4. OCR LAB RUNS
-- =============================================
create table if not exists public.ocr_lab_runs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_book_id uuid references public.source_books(id) on delete set null,
  source_document_id uuid references public.source_documents(id) on delete set null,
  source_chunk_id uuid references public.source_chunks(id) on delete set null,
  run_title text not null,
  chapter text,
  section_title text,
  subsection_title text,
  page_start integer,
  page_end integer,
  citation_label text,
  raw_ocr_text text,
  cleaned_ocr_text text,
  generated_prompt text,
  ai_output_json jsonb,
  mode text not null default 'copy_paste'
    check (mode in ('copy_paste', 'automatic')),
  status text not null default 'draft'
    check (status in ('draft', 'imported', 'reviewed', 'published', 'failed')),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ocr_lab_runs enable row level security;

create policy "Users can manage own ocr lab runs"
  on public.ocr_lab_runs for all
  using (auth.uid() = user_id);

create trigger trg_ocr_lab_runs_updated_at
  before update on public.ocr_lab_runs
  for each row execute procedure update_updated_at_column();

-- =============================================
-- 5. OCR LAB ARTICLE PROPOSALS
-- =============================================
create table if not exists public.ocr_lab_article_proposals (
  id uuid primary key default uuid_generate_v4(),
  run_id uuid not null references public.ocr_lab_runs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  article_temp_id text,
  target_article_id uuid references public.articles(id) on delete set null,
  ingestion_job_id uuid references public.ingestion_jobs(id) on delete set null,
  proposed_title text not null,
  proposed_article_type text,
  proposed_summary text,
  proposed_system text,
  proposed_region text,
  pediatric_relevance boolean default false,
  adult_relevance boolean default true,
  emergency_relevance boolean default false,
  verification_status text default 'needs_review',
  evidence_text text,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'created', 'linked')),
  created_at timestamptz not null default now()
);

alter table public.ocr_lab_article_proposals enable row level security;

create policy "Users can manage own ocr lab article proposals"
  on public.ocr_lab_article_proposals for all
  using (auth.uid() = user_id);

-- =============================================
-- 6. INDEXES
-- =============================================
create index if not exists idx_ocr_lab_runs_user on public.ocr_lab_runs(user_id);
create index if not exists idx_ocr_lab_runs_status on public.ocr_lab_runs(status, user_id);
create index if not exists idx_ocr_lab_proposals_run on public.ocr_lab_article_proposals(run_id);
create index if not exists idx_source_documents_book on public.source_documents(source_book_id);
create index if not exists idx_draft_facts_block_type on public.draft_facts(block_type);

-- =============================================
-- 7. STORAGE: source-pdfs bucket + policies
-- =============================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'source-pdfs',
  'source-pdfs',
  false,
  52428800,  -- 50 MB limit
  array['application/pdf', 'application/x-pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800;

-- Drop any pre-existing policies on source-pdfs to avoid conflicts
do $$ begin
  drop policy if exists "source_pdfs_insert" on storage.objects;
  drop policy if exists "source_pdfs_select" on storage.objects;
  drop policy if exists "source_pdfs_delete" on storage.objects;
  drop policy if exists "source_pdfs_update" on storage.objects;
exception when others then null;
end $$;

-- Upload: authenticated users, own folder only
create policy "source_pdfs_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'source-pdfs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Read: authenticated users, own files only
create policy "source_pdfs_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'source-pdfs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Delete: authenticated users, own files only
create policy "source_pdfs_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'source-pdfs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
