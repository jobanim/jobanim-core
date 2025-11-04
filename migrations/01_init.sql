-- Extensions (déjà faites dans psql, mais inoffensives ici)
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- USERS
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  role text check (role in ('candidate','recruiter','admin')) not null,
  email text unique not null,
  email_verified_at timestamptz,
  created_at timestamptz default now()
);

-- RECRUITERS
create table if not exists recruiters (
  user_id uuid primary key references users(id) on delete cascade,
  org_name text,
  phone text,
  billing_ok boolean default false
);

-- OFFERS
create table if not exists offers (
  id uuid primary key default gen_random_uuid(),
  recruiter_id uuid references recruiters(user_id) on delete cascade,
  title text not null,
  body text not null,
  location text,
  postal_code text,
  contract_type text,
  start_date date not null,
  expire_at date not null,
  created_at timestamptz default now(),
  is_active boolean default true,
  boosted_until timestamptz,
  deleted_at timestamptz
);
create index if not exists ix_offers_active on offers(is_active, expire_at desc);
create index if not exists ix_offers_search on offers using gin ((to_tsvector('french', coalesce(title,'') || ' ' || coalesce(body,''))));
create index if not exists ix_offers_boost on offers((now() < boosted_until));

-- CVS
create table if not exists cvs (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid references users(id) on delete cascade,
  pdf_url text not null,
  text_full tsvector,
  postal_code text,
  diploma text,
  activity text,
  birth_date date,
  age_int int,
  created_at timestamptz default now(),
  unique (candidate_id)
);
create index if not exists ix_cvs_search on cvs using gin (text_full);
create index if not exists ix_cvs_meta on cvs(postal_code, diploma, activity);

-- APPLICATIONS
create table if not exists applications (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid references offers(id) on delete cascade,
  candidate_id uuid references users(id) on delete cascade,
  cv_id uuid references cvs(id),
  created_at timestamptz default now(),
  unique (offer_id, candidate_id)
);

-- MAGIC TOKENS
create table if not exists magic_tokens (
  id bigserial primary key,
  user_id uuid references users(id) on delete cascade,
  purpose text check (purpose in ('verify_email','delete_offer','resume_apply')) not null,
  token_hash text not null,
  meta jsonb,
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists ix_magic_tokens on magic_tokens(user_id, purpose, expires_at);

-- PAYMENTS
create table if not exists payments (
  id bigserial primary key,
  user_id uuid references users(id),
  stripe_customer_id text,
  stripe_session_id text,
  product text, -- 'cv_one_shot','cv_sub','offer_3m','offer_12m'
  status text,
  metadata jsonb,
  created_at timestamptz default now()
);

-- CV DOWNLOADS
create table if not exists cv_downloads (
  id bigserial primary key,
  recruiter_id uuid references recruiters(user_id) on delete cascade,
  cv_id uuid references cvs(id) on delete cascade,
  downloaded_at timestamptz default now(),
  unique (recruiter_id, cv_id)
);
