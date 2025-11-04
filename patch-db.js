/**
 * patch-db.js — patch express de la base:
 * - crée public.offers si besoin
 * - ajoute email + active si manquent
 * - initialise active=true
 * - crée l’index idx_offers_email_active seulement si les colonnes existent
 *
 * Utilise process.env.DATABASE_URL si présent,
 * sinon DSN par défaut postgres://postgres:postgres@localhost:5432/jobanim
 */
const { Client } = require("pg");

const dsn = process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/jobanim";

const SQL = `
set search_path to public;

create extension if not exists pgcrypto;

create table if not exists public.offers (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.offers add column if not exists email  text;
alter table public.offers add column if not exists active boolean;

update public.offers set active = true where active is null;

do $$
begin
  if exists (select 1 from pg_attribute where attrelid='public.offers'::regclass and attname='email'  and not attisdropped)
     and exists (select 1 from pg_attribute where attrelid='public.offers'::regclass and attname='active' and not attisdropped)
     and not exists (select 1 from pg_indexes   where schemaname='public' and indexname='idx_offers_email_active') then
    execute 'create index idx_offers_email_active on public.offers (email, active)';
  end if;
end$$;
`;

(async () => {
  const client = new Client({ connectionString: dsn });
  try {
    console.log("Connecting to:", dsn.replace(/:([^@/]+)@/, ":****@"));
    await client.connect();
    await client.query("begin");
    await client.query(SQL);
    await client.query("commit");
    console.log("✅ Patch DB appliqué (email/active + index si possible).");
  } catch (e) {
    try { await client.query("rollback"); } catch {}
    console.error("❌ Patch DB échec:", e.message || e);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
})();
