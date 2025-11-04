-- Tokens email (liens magiques)
create table if not exists email_tokens (
  token text primary key,
  purpose text not null check (purpose in ('offer-manage','candidate-verify')),
  email text not null,
  payload jsonb,                -- ex: {"offer_id":"…"} ou {"candidate_id":"…"}
  expires_at timestamptz not null default (now() + interval '2 days'),
  used_at timestamptz
);

create index if not exists email_tokens_expires_idx on email_tokens(expires_at);

-- Colonne de gestion sur les offres (URL secrète)
alter table offers add column if not exists manage_token text unique;
