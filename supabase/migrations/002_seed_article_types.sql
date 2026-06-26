-- RadioBro: Seed Default Article Types
-- Run this AFTER creating a user account.
-- Replace 'YOUR_USER_ID' with your actual user UUID from auth.users.

-- NOTE: This file is a template. The app will also seed these automatically
-- when the first user logs in via the onboarding flow.

-- The default article types and their template sections are defined in
-- src/lib/defaultArticleTypes.ts and seeded via the app on first login.

-- Manual SQL example (replace YOUR_USER_ID):
/*
insert into public.article_types (user_id, name, slug, description, icon, color, template_sections)
values (
  'YOUR_USER_ID',
  'Disease / Entity',
  'disease-entity',
  'Core disease and imaging entity articles covering pathology, imaging features, differentials, and clinical relevance.',
  'Activity',
  '#0f766e',
  '[
    {"key":"overview","title":"Overview","order":0},
    {"key":"key-facts","title":"Key Facts","order":1},
    {"key":"terminology","title":"Terminology","order":2},
    {"key":"epidemiology","title":"Epidemiology","order":3},
    {"key":"etiology","title":"Etiology / Risk Factors","order":4},
    {"key":"pathophysiology","title":"Pathophysiology","order":5},
    {"key":"clinical-presentation","title":"Clinical Presentation","order":6},
    {"key":"imaging","title":"Imaging","order":7},
    {"key":"imaging-xray","title":"X-ray","order":8,"parent_key":"imaging"},
    {"key":"imaging-us","title":"Ultrasound","order":9,"parent_key":"imaging"},
    {"key":"imaging-ct","title":"CT","order":10,"parent_key":"imaging"},
    {"key":"imaging-mri","title":"MRI","order":11,"parent_key":"imaging"},
    {"key":"imaging-nm","title":"Nuclear Medicine","order":12,"parent_key":"imaging"},
    {"key":"imaging-angio","title":"Angiography / Fluoroscopy","order":13,"parent_key":"imaging"},
    {"key":"imaging-other","title":"Other Modalities","order":14,"parent_key":"imaging"},
    {"key":"differential","title":"Differential Diagnosis","order":15},
    {"key":"staging","title":"Staging / Classification","order":16},
    {"key":"complications","title":"Complications","order":17},
    {"key":"management","title":"Management Relevance","order":18},
    {"key":"report-checklist","title":"Radiology Report Checklist","order":19},
    {"key":"pitfalls","title":"Common Pitfalls / Mimics","order":20},
    {"key":"related","title":"Related Articles","order":21},
    {"key":"references","title":"References / Sources","order":22}
  ]'::jsonb
);
*/
