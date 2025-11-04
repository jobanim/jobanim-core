const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://postgres:Celeste06@localhost:5432/jobanim" });

const sql = `
create table if not exists email_tokens (
  token text primary key,
  purpose text not null,
  email   text not null,
  payload jsonb default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  consumed_at timestamptz
);

-- Ajouts idempotents si la table existait déjà
alter table email_tokens add column if not exists purpose   text;
alter table email_tokens add column if not exists email     text;
alter table email_tokens add column if not exists payload   jsonb default '{}'::jsonb;
alter table email_tokens add column if not exists created_at timestamptz default now();
alter table email_tokens add column if not exists expires_at timestamptz;
alter table email_tokens add column if not exists consumed_at timestamptz;

-- Indices utiles
create index if not exists idx_email_tokens_email   on email_tokens (lower(email));
create index if not exists idx_email_tokens_purpose on email_tokens (purpose);
create index if not exists idx_email_tokens_expires on email_tokens (expires_at);
`;

(async () => {
  try {
    console.log("🚀 Patch email_tokens…");
    await pool.query(sql);
    console.log("✅ email_tokens OK");
  } catch (e) {
    console.error("❌ Patch FAILED:", e.message || e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();