-- RadioBro: Radiology Knowledge Database
-- Migration 001: Initial Schema

-- =============================================
-- EXTENSIONS
-- =============================================
create extension if not exists "uuid-ossp";
create extension if not exists "pg_trgm";
create extension if not exists "unaccent";

-- =============================================
-- PROFILES
-- =============================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'owner',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- =============================================
-- SOURCE BOOKS
-- =============================================
create table public.source_books (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  authors text,
  edition text,
  year integer,
  publisher text,
  isbn text,
  abbreviation text,
  color text default '#64748b',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.source_books enable row level security;

create policy "Users can manage own source books"
  on public.source_books for all
  using (auth.uid() = user_id);

-- =============================================
-- SOURCE DOCUMENTS
-- =============================================
create table public.source_documents (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_book_id uuid references public.source_books(id) on delete set null,
  file_name text,
  storage_path text,
  document_type text default 'pdf',
  notes text,
  created_at timestamptz not null default now()
);

alter table public.source_documents enable row level security;

create policy "Users can manage own source documents"
  on public.source_documents for all
  using (auth.uid() = user_id);

-- =============================================
-- SOURCE CHUNKS
-- =============================================
create table public.source_chunks (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_book_id uuid references public.source_books(id) on delete set null,
  source_document_id uuid references public.source_documents(id) on delete set null,
  chapter text,
  section_title text,
  subsection_title text,
  page_start integer,
  page_end integer,
  location_label text,
  raw_text text not null,
  search_vector tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.source_chunks enable row level security;

create policy "Users can manage own source chunks"
  on public.source_chunks for all
  using (auth.uid() = user_id);

-- Full-text search index for source chunks
create index idx_source_chunks_search on public.source_chunks using gin(search_vector);
create index idx_source_chunks_book on public.source_chunks(source_book_id);

-- Trigger to update search vector
create or replace function update_source_chunk_search_vector()
returns trigger language plpgsql as $$
begin
  new.search_vector :=
    setweight(to_tsvector('english', coalesce(new.chapter, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.section_title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.subsection_title, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.raw_text, '')), 'C');
  return new;
end;
$$;

create trigger trg_source_chunks_search
  before insert or update on public.source_chunks
  for each row execute procedure update_source_chunk_search_vector();

-- =============================================
-- ARTICLE TYPES & TEMPLATES
-- =============================================
create table public.article_types (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  icon text default 'FileText',
  color text default '#64748b',
  template_sections jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, slug)
);

alter table public.article_types enable row level security;

create policy "Users can manage own article types"
  on public.article_types for all
  using (auth.uid() = user_id);

-- =============================================
-- TAGS
-- =============================================
create table public.tags (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  category text,
  color text,
  created_at timestamptz not null default now(),
  unique(user_id, name)
);

alter table public.tags enable row level security;

create policy "Users can manage own tags"
  on public.tags for all
  using (auth.uid() = user_id);

-- =============================================
-- ARTICLES
-- =============================================
create table public.articles (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  slug text not null,
  article_type_id uuid references public.article_types(id) on delete set null,
  article_type_slug text,
  status text not null default 'draft' check (status in ('draft', 'review', 'published', 'archived')),
  summary text,
  system text,
  region text,
  pediatric_relevance boolean default false,
  adult_relevance boolean default true,
  emergency_relevance boolean default false,
  search_vector tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, slug)
);

alter table public.articles enable row level security;

create policy "Users can manage own articles"
  on public.articles for all
  using (auth.uid() = user_id);

create index idx_articles_search on public.articles using gin(search_vector);
create index idx_articles_status on public.articles(status);
create index idx_articles_type on public.articles(article_type_slug);
create index idx_articles_user on public.articles(user_id);

-- Full-text search for articles
create or replace function update_article_search_vector()
returns trigger language plpgsql as $$
begin
  new.search_vector :=
    setweight(to_tsvector('english', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.summary, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.system, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(new.region, '')), 'C');
  return new;
end;
$$;

create trigger trg_articles_search
  before insert or update on public.articles
  for each row execute procedure update_article_search_vector();

-- =============================================
-- ARTICLE ALIASES
-- =============================================
create table public.article_aliases (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  alias text not null,
  alias_type text not null default 'synonym' check (alias_type in ('synonym', 'abbreviation', 'search_phrase', 'clinical_presentation')),
  created_at timestamptz not null default now()
);

alter table public.article_aliases enable row level security;

create policy "Users can manage own article aliases"
  on public.article_aliases for all
  using (auth.uid() = user_id);

create index idx_article_aliases_article on public.article_aliases(article_id);
create index idx_article_aliases_alias_trgm on public.article_aliases using gin(alias gin_trgm_ops);

-- =============================================
-- ARTICLE TAGS
-- =============================================
create table public.article_tags (
  article_id uuid not null references public.articles(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  primary key (article_id, tag_id)
);

alter table public.article_tags enable row level security;

create policy "Users can manage own article tags"
  on public.article_tags for all
  using (
    exists (
      select 1 from public.articles a
      where a.id = article_id and a.user_id = auth.uid()
    )
  );

-- =============================================
-- ARTICLE SECTIONS
-- =============================================
create table public.article_sections (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  parent_section_id uuid references public.article_sections(id) on delete cascade,
  template_section_key text,
  title text not null,
  order_index integer not null default 0,
  is_visible boolean not null default true,
  is_collapsed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.article_sections enable row level security;

create policy "Users can manage own article sections"
  on public.article_sections for all
  using (auth.uid() = user_id);

create index idx_sections_article on public.article_sections(article_id);
create index idx_sections_parent on public.article_sections(parent_section_id);

-- =============================================
-- ARTICLE BLOCKS
-- =============================================
create table public.article_blocks (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  section_id uuid not null references public.article_sections(id) on delete cascade,
  block_type text not null default 'bullet' check (block_type in ('bullet', 'paragraph', 'table', 'callout', 'checklist', 'heading')),
  content text not null default '',
  table_data jsonb,
  order_index integer not null default 0,
  label_type text check (label_type in ('high_yield', 'pitfall', 'emergency', 'classic_sign', 'differential', 'reporting', 'protocol', 'management', 'pediatric', 'adult', 'anatomy', 'procedure', 'complication', 'mimic')),
  verification_status text not null default 'needs_review' check (verification_status in ('supported', 'needs_review', 'unsupported', 'conflict', 'duplicate_candidate')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.article_blocks enable row level security;

create policy "Users can manage own article blocks"
  on public.article_blocks for all
  using (auth.uid() = user_id);

create index idx_blocks_section on public.article_blocks(section_id);

-- =============================================
-- BLOCK CITATIONS
-- =============================================
create table public.block_citations (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  block_id uuid not null references public.article_blocks(id) on delete cascade,
  source_book_id uuid references public.source_books(id) on delete set null,
  source_chunk_id uuid references public.source_chunks(id) on delete set null,
  page_start integer,
  page_end integer,
  chapter text,
  section_title text,
  citation_label text not null,
  evidence_text text,
  evidence_visibility text not null default 'hidden' check (evidence_visibility in ('hidden', 'visible')),
  confidence text not null default 'high' check (confidence in ('high', 'medium', 'low')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.block_citations enable row level security;

create policy "Users can manage own block citations"
  on public.block_citations for all
  using (auth.uid() = user_id);

create index idx_citations_block on public.block_citations(block_id);
create index idx_citations_chunk on public.block_citations(source_chunk_id);

-- =============================================
-- ARTICLE IMAGES
-- =============================================
create table public.article_images (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  section_id uuid references public.article_sections(id) on delete set null,
  storage_path text not null,
  file_name text,
  file_size integer,
  mime_type text,
  caption text,
  modality text,
  view_or_sequence text,
  source_book_id uuid references public.source_books(id) on delete set null,
  source_chunk_id uuid references public.source_chunks(id) on delete set null,
  citation_label text,
  notes text,
  order_index integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.article_images enable row level security;

create policy "Users can manage own article images"
  on public.article_images for all
  using (auth.uid() = user_id);

create index idx_images_article on public.article_images(article_id);
create index idx_images_section on public.article_images(section_id);

-- =============================================
-- ARTICLE LINKS
-- =============================================
create table public.article_links (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_article_id uuid not null references public.articles(id) on delete cascade,
  target_article_id uuid not null references public.articles(id) on delete cascade,
  relationship_type text not null default 'related' check (relationship_type in ('related', 'differential', 'complication', 'protocol', 'anatomy', 'sign', 'staging', 'procedure')),
  created_at timestamptz not null default now(),
  unique(source_article_id, target_article_id, relationship_type)
);

alter table public.article_links enable row level security;

create policy "Users can manage own article links"
  on public.article_links for all
  using (auth.uid() = user_id);

create index idx_links_source on public.article_links(source_article_id);
create index idx_links_target on public.article_links(target_article_id);

-- =============================================
-- INGESTION JOBS
-- =============================================
create table public.ingestion_jobs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'review', 'completed', 'abandoned')),
  source_book_id uuid references public.source_books(id) on delete set null,
  source_chunk_ids uuid[],
  target_article_id uuid references public.articles(id) on delete set null,
  article_type_slug text,
  raw_prompt text,
  raw_output text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ingestion_jobs enable row level security;

create policy "Users can manage own ingestion jobs"
  on public.ingestion_jobs for all
  using (auth.uid() = user_id);

create index idx_ingestion_jobs_status on public.ingestion_jobs(status);

-- =============================================
-- DRAFT FACTS
-- =============================================
create table public.draft_facts (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  ingestion_job_id uuid references public.ingestion_jobs(id) on delete cascade,
  proposed_article_id uuid references public.articles(id) on delete set null,
  proposed_section_title text,
  proposed_block_content text not null,
  evidence_text text,
  source_chunk_id uuid references public.source_chunks(id) on delete set null,
  citation_label text,
  page_start integer,
  page_end integer,
  label_type text,
  verification_status text not null default 'needs_review' check (verification_status in ('approved', 'needs_review', 'unsupported', 'conflict', 'duplicate_candidate', 'rejected')),
  review_note text,
  possible_duplicate_of text,
  possible_conflict_with text,
  published_block_id uuid references public.article_blocks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.draft_facts enable row level security;

create policy "Users can manage own draft facts"
  on public.draft_facts for all
  using (auth.uid() = user_id);

create index idx_draft_facts_job on public.draft_facts(ingestion_job_id);
create index idx_draft_facts_status on public.draft_facts(verification_status);

-- =============================================
-- MERGE CONFLICTS
-- =============================================
create table public.merge_conflicts (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  article_id uuid references public.articles(id) on delete cascade,
  block_a_id uuid references public.article_blocks(id) on delete set null,
  block_b_id uuid references public.article_blocks(id) on delete set null,
  draft_fact_a_id uuid references public.draft_facts(id) on delete set null,
  draft_fact_b_id uuid references public.draft_facts(id) on delete set null,
  conflict_type text not null check (conflict_type in ('duplicate', 'conflict', 'unclear', 'support_gap')),
  description text,
  status text not null default 'unresolved' check (status in ('unresolved', 'merged', 'kept_separate', 'rejected')),
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.merge_conflicts enable row level security;

create policy "Users can manage own merge conflicts"
  on public.merge_conflicts for all
  using (auth.uid() = user_id);

create index idx_conflicts_article on public.merge_conflicts(article_id);
create index idx_conflicts_status on public.merge_conflicts(status);

-- =============================================
-- HELPER FUNCTIONS
-- =============================================

-- Updated_at trigger function
create or replace function update_updated_at_column()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Apply updated_at triggers
create trigger trg_profiles_updated_at before update on public.profiles for each row execute procedure update_updated_at_column();
create trigger trg_source_books_updated_at before update on public.source_books for each row execute procedure update_updated_at_column();
create trigger trg_source_chunks_updated_at before update on public.source_chunks for each row execute procedure update_updated_at_column();
create trigger trg_article_types_updated_at before update on public.article_types for each row execute procedure update_updated_at_column();
create trigger trg_articles_updated_at before update on public.articles for each row execute procedure update_updated_at_column();
create trigger trg_sections_updated_at before update on public.article_sections for each row execute procedure update_updated_at_column();
create trigger trg_blocks_updated_at before update on public.article_blocks for each row execute procedure update_updated_at_column();
create trigger trg_citations_updated_at before update on public.block_citations for each row execute procedure update_updated_at_column();
create trigger trg_images_updated_at before update on public.article_images for each row execute procedure update_updated_at_column();
create trigger trg_ingestion_jobs_updated_at before update on public.ingestion_jobs for each row execute procedure update_updated_at_column();
create trigger trg_draft_facts_updated_at before update on public.draft_facts for each row execute procedure update_updated_at_column();
create trigger trg_merge_conflicts_updated_at before update on public.merge_conflicts for each row execute procedure update_updated_at_column();

-- Search function for articles (full-text + alias + tag)
create or replace function search_articles(
  p_user_id uuid,
  p_query text default null,
  p_status text default null,
  p_article_type_slug text default null,
  p_system text default null,
  p_emergency boolean default null,
  p_pediatric boolean default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  title text,
  slug text,
  article_type_slug text,
  status text,
  summary text,
  system text,
  region text,
  pediatric_relevance boolean,
  adult_relevance boolean,
  emergency_relevance boolean,
  updated_at timestamptz,
  rank real,
  match_type text
) language plpgsql security definer as $$
declare
  v_tsquery tsquery;
begin
  -- Parse the search query
  if p_query is not null and p_query != '' then
    v_tsquery := websearch_to_tsquery('english', p_query);
  end if;

  return query
  with article_matches as (
    select
      a.id,
      a.title,
      a.slug,
      a.article_type_slug,
      a.status,
      a.summary,
      a.system,
      a.region,
      a.pediatric_relevance,
      a.adult_relevance,
      a.emergency_relevance,
      a.updated_at,
      case
        when v_tsquery is not null then ts_rank(a.search_vector, v_tsquery)
        else 1.0
      end as rank,
      'article' as match_type
    from public.articles a
    where
      a.user_id = p_user_id
      and (p_status is null or a.status = p_status)
      and (p_article_type_slug is null or a.article_type_slug = p_article_type_slug)
      and (p_system is null or a.system ilike '%' || p_system || '%')
      and (p_emergency is null or a.emergency_relevance = p_emergency)
      and (p_pediatric is null or a.pediatric_relevance = p_pediatric)
      and (
        v_tsquery is null
        or a.search_vector @@ v_tsquery
        or a.title ilike '%' || p_query || '%'
      )
    union all
    select
      a.id,
      a.title,
      a.slug,
      a.article_type_slug,
      a.status,
      a.summary,
      a.system,
      a.region,
      a.pediatric_relevance,
      a.adult_relevance,
      a.emergency_relevance,
      a.updated_at,
      0.8 as rank,
      'alias' as match_type
    from public.article_aliases aa
    join public.articles a on a.id = aa.article_id
    where
      a.user_id = p_user_id
      and p_query is not null
      and aa.alias ilike '%' || p_query || '%'
      and (p_status is null or a.status = p_status)
  )
  select distinct on (am.id)
    am.id, am.title, am.slug, am.article_type_slug, am.status,
    am.summary, am.system, am.region, am.pediatric_relevance,
    am.adult_relevance, am.emergency_relevance, am.updated_at,
    max(am.rank) over (partition by am.id) as rank,
    am.match_type
  from article_matches am
  order by am.id, am.rank desc
  limit p_limit offset p_offset;
end;
$$;

-- Dashboard stats function
create or replace function get_dashboard_stats(p_user_id uuid)
returns jsonb language plpgsql security definer as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'total_articles', (select count(*) from public.articles where user_id = p_user_id),
    'draft_articles', (select count(*) from public.articles where user_id = p_user_id and status = 'draft'),
    'review_articles', (select count(*) from public.articles where user_id = p_user_id and status = 'review'),
    'published_articles', (select count(*) from public.articles where user_id = p_user_id and status = 'published'),
    'source_books', (select count(*) from public.source_books where user_id = p_user_id),
    'source_chunks', (select count(*) from public.source_chunks where user_id = p_user_id),
    'unsupported_blocks', (select count(*) from public.article_blocks ab join public.article_sections s on s.id = ab.section_id join public.articles a on a.id = s.article_id where a.user_id = p_user_id and ab.verification_status = 'unsupported'),
    'needs_review_blocks', (select count(*) from public.article_blocks ab join public.article_sections s on s.id = ab.section_id join public.articles a on a.id = s.article_id where a.user_id = p_user_id and ab.verification_status = 'needs_review'),
    'unresolved_conflicts', (select count(*) from public.merge_conflicts where user_id = p_user_id and status = 'unresolved'),
    'duplicate_candidates', (select count(*) from public.draft_facts where user_id = p_user_id and verification_status = 'duplicate_candidate'),
    'pending_draft_facts', (select count(*) from public.draft_facts where user_id = p_user_id and verification_status = 'needs_review')
  ) into v_result;
  return v_result;
end;
$$;
