const { Pool } = require("pg");
const fs = require("fs");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// 0) Garantir "candidates" avant toute FK
const sqlEnsureCandidates = `
create extension if not exists pgcrypto;
create table if not exists candidates (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null default now()
);
`;

// 1) PATCH préalable (avec DO $$) — exécuté en un seul bloc
const sqlPre = `
-- cv_downloads : colonnes minimales + FK
create table if not exists cv_downloads (id bigserial primary key);
alter table cv_downloads add column if not exists candidate_id uuid;
alter table cv_downloads add column if not exists recruiter_email text;
alter table cv_downloads add column if not exists offer_id bigint;
alter table cv_downloads add column if not exists downloaded_at timestamptz not null default now();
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

-- candidate_purchases : colonnes minimales + FK
create table if not exists candidate_purchases (id bigserial primary key);
alter table candidate_purchases add column if not exists candidate_id uuid;
alter table candidate_purchases add column if not exists product_code text;
alter table candidate_purchases add column if not exists start_at timestamptz;
alter table candidate_purchases add column if not exists end_at timestamptz;
alter table candidate_purchases add column if not exists stripe_session_id text;
alter table candidate_purchases add column if not exists created_at timestamptz not null default now();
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
`;

// 2) Migration “main” — on l’exécute ENTIEREMENT (pas de split) pour préserver DO $$ éventuels
const mainSqlPath = "./migrations/2025-10-10_candidates.sql";
if (!fs.existsSync(mainSqlPath)) {
  console.error("Fichier SQL manquant:", mainSqlPath);
  process.exit(1);
}
const sqlMain = fs.readFileSync(mainSqlPath, "utf8");

(async () => {
  try {
    console.log("🚀 Migration résiliente…");
    await pool.query(sqlEnsureCandidates); // 0
    await pool.query(sqlPre);              // 1
    await pool.query(sqlMain);             // 2 (AUCUN SPLIT)
    console.log("✅ Terminé !");
  } catch (err) {
    console.error("❌ Erreur migration:", err.message || err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
