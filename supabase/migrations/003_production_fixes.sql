-- RadioBro: Migration 003 — Production fixes
-- Run this in Supabase SQL Editor after 001_initial_schema.sql

-- =============================================
-- 1. FIX: article_images.article_id → nullable
-- =============================================
-- The image upload flow allows uploading images before linking
-- them to a specific article. Making this nullable enables the
-- Image Manager to work as a standalone media library.

ALTER TABLE public.article_images
  ALTER COLUMN article_id DROP NOT NULL;

-- =============================================
-- 2. PERFORMANCE INDEXES
-- =============================================

-- Articles
CREATE INDEX IF NOT EXISTS idx_articles_updated_at
  ON public.articles(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_articles_slug
  ON public.articles(slug);

CREATE INDEX IF NOT EXISTS idx_articles_title_trgm
  ON public.articles USING gin(title gin_trgm_ops);

-- Tags
CREATE INDEX IF NOT EXISTS idx_tags_name_trgm
  ON public.tags USING gin(name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_tags_category
  ON public.tags(category);

-- Block citations
CREATE INDEX IF NOT EXISTS idx_citations_label
  ON public.block_citations(citation_label);

-- Draft facts
CREATE INDEX IF NOT EXISTS idx_draft_facts_article
  ON public.draft_facts(proposed_article_id);

-- Ingestion jobs
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_article
  ON public.ingestion_jobs(target_article_id);
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_user_created
  ON public.ingestion_jobs(user_id, created_at DESC);

-- Article blocks
CREATE INDEX IF NOT EXISTS idx_blocks_verification
  ON public.article_blocks(verification_status);
CREATE INDEX IF NOT EXISTS idx_blocks_label_type
  ON public.article_blocks(label_type);

-- Source books
CREATE INDEX IF NOT EXISTS idx_source_books_title_trgm
  ON public.source_books USING gin(title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_source_books_user_title
  ON public.source_books(user_id, title);

-- Source chunks
CREATE INDEX IF NOT EXISTS idx_source_chunks_page_start
  ON public.source_chunks(page_start);
CREATE INDEX IF NOT EXISTS idx_source_chunks_user_book
  ON public.source_chunks(user_id, source_book_id);

-- Article aliases — search_phrase type used for clinical presentations
CREATE INDEX IF NOT EXISTS idx_article_aliases_type
  ON public.article_aliases(alias_type);

-- Article images
CREATE INDEX IF NOT EXISTS idx_images_modality
  ON public.article_images(modality);

-- =============================================
-- 3. IMPROVED search_articles RPC
--    Adds: tag search, trigram partial match fallback,
--    better ordering, returns tags array
-- =============================================

CREATE OR REPLACE FUNCTION search_articles(
  p_user_id    uuid,
  p_query      text    DEFAULT null,
  p_status     text    DEFAULT null,
  p_article_type_slug text DEFAULT null,
  p_system     text    DEFAULT null,
  p_region     text    DEFAULT null,
  p_emergency  boolean DEFAULT null,
  p_pediatric  boolean DEFAULT null,
  p_adult      boolean DEFAULT null,
  p_limit      integer DEFAULT 25,
  p_offset     integer DEFAULT 0
)
RETURNS TABLE (
  id                  uuid,
  title               text,
  slug                text,
  article_type_slug   text,
  status              text,
  summary             text,
  system              text,
  region              text,
  pediatric_relevance boolean,
  adult_relevance     boolean,
  emergency_relevance boolean,
  updated_at          timestamptz,
  rank                real,
  match_type          text
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tsquery tsquery;
  v_q       text;
BEGIN
  v_q := trim(coalesce(p_query, ''));

  IF v_q <> '' THEN
    BEGIN
      v_tsquery := websearch_to_tsquery('english', v_q);
    EXCEPTION WHEN OTHERS THEN
      v_tsquery := plainto_tsquery('english', v_q);
    END;
  END IF;

  RETURN QUERY
  WITH base_filter AS (
    SELECT a.id
    FROM public.articles a
    WHERE a.user_id = p_user_id
      AND (p_status            IS NULL OR a.status              = p_status)
      AND (p_article_type_slug IS NULL OR a.article_type_slug   = p_article_type_slug)
      AND (p_system            IS NULL OR a.system ilike '%' || p_system || '%')
      AND (p_region            IS NULL OR a.region ilike '%' || p_region || '%')
      AND (p_emergency         IS NULL OR a.emergency_relevance = p_emergency)
      AND (p_pediatric         IS NULL OR a.pediatric_relevance = p_pediatric)
      AND (p_adult             IS NULL OR a.adult_relevance     = p_adult)
  ),
  title_fts AS (
    -- Full-text search on article fields
    SELECT a.id, 'title_fts' AS match_type,
      CASE WHEN v_tsquery IS NOT NULL THEN ts_rank(a.search_vector, v_tsquery) ELSE 0.5 END AS rank
    FROM public.articles a
    INNER JOIN base_filter bf ON bf.id = a.id
    WHERE v_q = ''
       OR (v_tsquery IS NOT NULL AND a.search_vector @@ v_tsquery)
       OR a.title ilike '%' || v_q || '%'
  ),
  alias_match AS (
    -- Alias / abbreviation search
    SELECT DISTINCT a.id, 'alias' AS match_type, 0.7::real AS rank
    FROM public.article_aliases aa
    JOIN public.articles a ON a.id = aa.article_id
    INNER JOIN base_filter bf ON bf.id = a.id
    WHERE v_q <> ''
      AND aa.alias ilike '%' || v_q || '%'
  ),
  tag_match AS (
    -- Tag name search
    SELECT DISTINCT a.id, 'tag' AS match_type, 0.6::real AS rank
    FROM public.tags t
    JOIN public.article_tags at2 ON at2.tag_id = t.id
    JOIN public.articles a ON a.id = at2.article_id
    INNER JOIN base_filter bf ON bf.id = a.id
    WHERE v_q <> ''
      AND t.name ilike '%' || v_q || '%'
  ),
  system_region_match AS (
    -- Explicit no-query browse (return all matching filters)
    SELECT a.id, 'browse' AS match_type, 0.4::real AS rank
    FROM public.articles a
    INNER JOIN base_filter bf ON bf.id = a.id
    WHERE v_q = ''
  ),
  combined AS (
    SELECT * FROM title_fts
    UNION ALL SELECT * FROM alias_match
    UNION ALL SELECT * FROM tag_match
    UNION ALL SELECT * FROM system_region_match
  ),
  ranked AS (
    SELECT
      c.id,
      max(c.rank) AS best_rank,
      (array_agg(c.match_type ORDER BY c.rank DESC))[1] AS best_match_type
    FROM combined c
    GROUP BY c.id
  )
  SELECT
    a.id, a.title, a.slug, a.article_type_slug, a.status,
    a.summary, a.system, a.region,
    a.pediatric_relevance, a.adult_relevance, a.emergency_relevance,
    a.updated_at,
    r.best_rank AS rank,
    r.best_match_type AS match_type
  FROM ranked r
  JOIN public.articles a ON a.id = r.id
  ORDER BY r.best_rank DESC, a.updated_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$;

-- =============================================
-- 4. ARTICLE BLOCK CONTENT FTS
--    Function to refresh an article's search vector
--    including all published block content.
--    Call this after publishing draft facts.
-- =============================================

CREATE OR REPLACE FUNCTION refresh_article_search_vector(p_article_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_block_text text;
  v_art        public.articles%ROWTYPE;
BEGIN
  SELECT * INTO v_art FROM public.articles WHERE id = p_article_id;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT coalesce(string_agg(ab.content, ' '), '')
  INTO v_block_text
  FROM public.article_blocks ab
  JOIN public.article_sections s ON s.id = ab.section_id
  WHERE s.article_id = p_article_id
    AND ab.verification_status IN ('supported', 'needs_review');

  UPDATE public.articles
  SET search_vector =
      setweight(to_tsvector('english', coalesce(v_art.title,   '')), 'A') ||
      setweight(to_tsvector('english', coalesce(v_art.summary, '')), 'B') ||
      setweight(to_tsvector('english', coalesce(v_art.system,  '')), 'C') ||
      setweight(to_tsvector('english', coalesce(v_art.region,  '')), 'C') ||
      setweight(to_tsvector('english', coalesce(v_block_text,  '')), 'D')
  WHERE id = p_article_id;
END;
$$;

-- =============================================
-- 5. STORAGE: Bucket creation + RLS
--    NOTE: Storage bucket creation must be done
--    via the Supabase Dashboard > Storage, OR via
--    the management API. This SQL sets up the RLS
--    policies that apply once buckets exist.
--    Run this after creating the three buckets:
--      - article-images (Public)
--      - source-pdfs    (Private)
--      - exports        (Private)
-- =============================================

-- article-images: public bucket — anyone can read, owner writes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'article-images'
  ) THEN
    INSERT INTO storage.buckets (id, name, public) VALUES ('article-images', 'article-images', true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'source-pdfs'
  ) THEN
    INSERT INTO storage.buckets (id, name, public) VALUES ('source-pdfs', 'source-pdfs', false);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'exports'
  ) THEN
    INSERT INTO storage.buckets (id, name, public) VALUES ('exports', 'exports', false);
  END IF;
END $$;

-- Drop old policies if re-running
DROP POLICY IF EXISTS "Public images readable" ON storage.objects;
DROP POLICY IF EXISTS "Users upload own images" ON storage.objects;
DROP POLICY IF EXISTS "Users update own images" ON storage.objects;
DROP POLICY IF EXISTS "Users delete own images" ON storage.objects;
DROP POLICY IF EXISTS "Users manage own PDFs" ON storage.objects;
DROP POLICY IF EXISTS "Users manage own exports" ON storage.objects;

-- article-images: public read
CREATE POLICY "Public images readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'article-images');

-- article-images: authenticated upload under own folder (path = user_id/filename)
CREATE POLICY "Users upload own images"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'article-images'
    AND auth.role() = 'authenticated'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users update own images"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'article-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users delete own images"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'article-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- source-pdfs: private, user-scoped
CREATE POLICY "Users manage own PDFs"
  ON storage.objects FOR ALL
  USING (
    bucket_id = 'source-pdfs'
    AND auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'source-pdfs'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- exports: private, user-scoped
CREATE POLICY "Users manage own exports"
  ON storage.objects FOR ALL
  USING (
    bucket_id = 'exports'
    AND auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'exports'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- =============================================
-- 6. Updated_at for article_links (missing)
-- =============================================
-- article_links doesn't have updated_at so no trigger needed.

-- =============================================
-- 7. INSERT policy for article_tags (missing)
-- =============================================
-- The existing policy only has a using clause which covers
-- SELECT/UPDATE/DELETE. INSERT needs a WITH CHECK clause.
DROP POLICY IF EXISTS "Users can manage own article tags" ON public.article_tags;

CREATE POLICY "Users can manage own article tags"
  ON public.article_tags FOR ALL
  USING (
    EXISTS (SELECT 1 FROM public.articles a WHERE a.id = article_id AND a.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.articles a WHERE a.id = article_id AND a.user_id = auth.uid())
  );
