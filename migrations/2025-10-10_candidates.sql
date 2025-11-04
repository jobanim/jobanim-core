-- ==== PRÉREQUIS ====
create extension if not exists pgcrypto;  -- pour gen_random_uuid()

-- ==== TABLE candidates ====
create table if not exists candidates (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null default now(),
  phone text,
  whatsapp_opt_in boolean default false
);

-- Ajouts de colonnes (safe si relancé)
alter table candidates add column if not exists photo_url text;
alter table candidates add column if not exists cv_pdf_url text;
alter table candidates add column if not exists cv_parsed jsonb default '{}'::jsonb;
alter table candidates add column if not exists prenom text;
alter table candidates add column if not exists date_naissance date;
alter table candidates add column if not exists code_postal text;
alter table candidates add column if not exists ville text;
alter table candidates add column if not exists pays text;
alter table candidates add column if not exists phone text;
alter table candidates add column if not exists whatsapp_opt_in boolean default false;
alter table candidates add column if not exists activites text[];
alter table candidates add column if not exists diplomas jsonb default '[]'::jsonb;
alter table candidates add column if not exists permis_b boolean default false;
alter table candidates add column if not exists availability_start date;
alter table candidates add column if not exists availability_end date;
alter table candidates add column if not exists availability_mode text
  check (availability_mode in ('vacances','hors_vacances','les_deux'));
alter table candidates add column if not exists opt_who_dl_until timestamptz;
alter table candidates add column if not exists opt_top_until timestamptz;

-- Index utiles
create index if not exists idx_candidates_email on candidates (lower(email));
create index if not exists idx_candidates_opt_top_until on candidates (opt_top_until);
create index if not exists idx_candidates_availability_end on candidates (availability_end);

-- ==== TABLE cv_downloads ====
create table if not exists cv_downloads (
  id bigserial primary key,
  candidate_id uuid not null references candidates(id) on delete cascade,
  recruiter_email text not null,
  offer_id bigint,
  downloaded_at timestamptz not null default now()
);
create index if not exists idx_cv_downloads_candidate_id on cv_downloads (candidate_id);
create index if not exists idx_cv_downloads_downloaded_at on cv_downloads (downloaded_at desc);

-- ==== TABLE candidate_purchases ====
create table if not exists candidate_purchases (
  id bigserial primary key,
  candidate_id uuid not null references candidates(id) on delete cascade,
  product_code text not null,          -- WHO_DL | TOP | WHO_DL_PLUS_TOP
  start_at timestamptz not null,
  end_at timestamptz not null,
  stripe_session_id text unique,
  created_at timestamptz not null default now()
);
create index if not exists idx_candidate_purchases_candidate_id on candidate_purchases (candidate_id);
create index if not exists idx_candidate_purchases_end_at on candidate_purchases (end_at desc);

-- ==== PATCH 01 : rendre les tables compatibles si déjà créées sans colonnes ====

-- cv_downloads : s'assurer des colonnes
create table if not exists cv_downloads (
  id bigserial primary key
);
alter table cv_downloads add column if not exists candidate_id uuid;
alter table cv_downloads add column if not exists recruiter_email text;
alter table cv_downloads add column if not exists offer_id bigint;
alter table cv_downloads add column if not exists downloaded_at timestamptz not null default now();

-- FK cv_downloads(candidate_id) -> candidates(id) si absente
do $$
begin
  if not exists (
    select 1 from information_schema.table_constraints
    where constraint_name = 'cv_downloads_candidate_id_fkey'
      and table_name = 'cv_downloads'
  ) then
    alter table cv_downloads
      add constraint cv_downloads_candidate_id_fkey
      foreign key (candidate_id) references candidates(id) on delete cascade;
  end if;
end$$;

-- Index cv_downloads
create index if not exists idx_cv_downloads_candidate_id on cv_downloads (candidate_id);
create index if not exists idx_cv_downloads_downloaded_at on cv_downloads (downloaded_at desc);

-- candidate_purchases : s'assurer des colonnes
create table if not exists candidate_purchases (
  id bigserial primary key
);
alter table candidate_purchases add column if not exists candidate_id uuid;
alter table candidate_purchases add column if not exists product_code text;
alter table candidate_purchases add column if not exists start_at timestamptz;
alter table candidate_purchases add column if not exists end_at timestamptz;
alter table candidate_purchases add column if not exists stripe_session_id text;
alter table candidate_purchases add column if not exists created_at timestamptz not null default now();

-- FK candidate_purchases(candidate_id) -> candidates(id) si absente
do $$
begin
  if not exists (
    select 1 from information_schema.table_constraints
    where constraint_name = 'candidate_purchases_candidate_id_fkey'
      and table_name = 'candidate_purchases'
  ) then
    alter table candidate_purchases
      add constraint candidate_purchases_candidate_id_fkey
      foreign key (candidate_id) references candidates(id) on delete cascade;
  end if;
end$$;

-- Index candidate_purchases
create index if not exists idx_candidate_purchases_candidate_id on candidate_purchases (candidate_id);
create index if not exists idx_candidate_purchases_end_at on candidate_purchases (end_at desc);
