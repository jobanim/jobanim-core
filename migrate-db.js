import pg from "pg";
const { Pool } = pg;

const DATABASE_URL = process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/jobanim";
const pool = new Pool({ connectionString: DATABASE_URL });

const sql = `
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS candidates (
  id                  uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  email               text NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  photo_url           text,
  cv_pdf_url          text,
  cv_parsed           jsonb,
  prenom              text,
  date_naissance      date,
  code_postal         text,
  ville               text,
  pays                text,
  phone               text,
  whatsapp_opt_in     boolean DEFAULT false,
  activites           text[],
  diplomas            jsonb,
  permis_b            boolean,
  availability_start  date,
  availability_end    date,
  availability_mode   text,
  opt_who_dl_until    timestamptz,
  opt_top_until       timestamptz,
  email_verified      boolean,
  email_verified_at   timestamptz,
  poste_recherche     text
);

-- Normalise et dédoublonne emails
UPDATE candidates SET email = LOWER(email) WHERE email <> LOWER(email);
DELETE FROM candidates a
USING candidates b
WHERE a.email = b.email
  AND (a.created_at, a.ctid) < (b.created_at, b.ctid);

ALTER TABLE candidates ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE candidates ADD COLUMN IF NOT EXISTS whatsapp_opt_in boolean DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='candidates_email_key') THEN
    ALTER TABLE candidates ADD CONSTRAINT candidates_email_key UNIQUE (email);
  END IF;
END $$;

-- CHECK SANS SOUS-REQUÊTE
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='chk_poste_recherche_len') THEN
    ALTER TABLE candidates
      ADD CONSTRAINT chk_poste_recherche_len
      CHECK (poste_recherche IS NULL OR char_length(poste_recherche) <= 50) NOT VALID;
    ALTER TABLE candidates VALIDATE CONSTRAINT chk_poste_recherche_len;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='chk_activites_len') THEN
    ALTER TABLE candidates
      ADD CONSTRAINT chk_activites_len
      CHECK (activites IS NULL OR cardinality(activites) <= 5) NOT VALID;
    ALTER TABLE candidates VALIDATE CONSTRAINT chk_activites_len;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='chk_diplomas_len') THEN
    ALTER TABLE candidates
      ADD CONSTRAINT chk_diplomas_len
      CHECK (diplomas IS NULL OR (jsonb_typeof(diplomas)='array' AND jsonb_array_length(diplomas) <= 3)) NOT VALID;
    ALTER TABLE candidates VALIDATE CONSTRAINT chk_diplomas_len;
  END IF;
END $$;

-- ⚠️ Remplace les 2 CHECK impossibles par un TRIGGER de validation JSON
CREATE OR REPLACE FUNCTION trg_validate_diplomas()
RETURNS trigger AS $BODY$
DECLARE
  e jsonb;
  nm text;
  st text;
BEGIN
  IF NEW.diplomas IS NULL THEN
    RETURN NEW;
  END IF;

  IF jsonb_typeof(NEW.diplomas) <> 'array' THEN
    RAISE EXCEPTION 'diplomas must be a JSON array';
  END IF;

  FOR e IN SELECT * FROM jsonb_array_elements(NEW.diplomas)
  LOOP
    nm := COALESCE(e->>'name','');
    st := COALESCE(e->>'status','');

    IF char_length(nm) > 50 THEN
      RAISE EXCEPTION 'diploma name too long (>50): %', nm;
    END IF;

    IF st NOT IN ('', 'en_cours','complet','equivalence') THEN
      RAISE EXCEPTION 'invalid diploma status: %', st;
    END IF;
  END LOOP;

  RETURN NEW;
END
$BODY$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_diplomas_insupd ON candidates;
CREATE TRIGGER trg_validate_diplomas_insupd
BEFORE INSERT OR UPDATE OF diplomas ON candidates
FOR EACH ROW EXECUTE FUNCTION trg_validate_diplomas();

-- Index de recherche
CREATE INDEX IF NOT EXISTS idx_cand_trgm_prenom ON candidates USING gin (prenom gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cand_trgm_ville  ON candidates USING gin (ville  gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cand_trgm_cp     ON candidates USING gin (code_postal gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cand_trgm_pays   ON candidates USING gin (pays gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cand_trgm_poste  ON candidates USING gin (poste_recherche gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cand_created_at  ON candidates (created_at DESC);

-- Tokens email
CREATE TABLE IF NOT EXISTS email_tokens (
  id          bigserial PRIMARY KEY,
  purpose     text NOT NULL,
  email       text NOT NULL,
  token       text NOT NULL UNIQUE,
  payload     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_tokens_email   ON email_tokens (email);
CREATE INDEX IF NOT EXISTS idx_email_tokens_expires ON email_tokens (expires_at);

-- Logs téléchargements CV
CREATE TABLE IF NOT EXISTS cv_downloads (
  id              bigserial PRIMARY KEY,
  candidate_id    uuid NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  recruiter_email text NOT NULL,
  offer_id        text,
  downloaded_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dl_candidate_time ON cv_downloads (candidate_id, downloaded_at DESC);
`;

(async ()=>{
  console.log("⏳ Migration DB…");
  const c = await pool.connect();
  try{
    await c.query('BEGIN');
    await c.query(sql);
    await c.query('COMMIT');
    console.log("✅ Migration terminée.");
  }catch(e){
    await c.query('ROLLBACK');
    console.error("❌ Migration échouée:", e.message);
    process.exitCode = 1;
  }finally{
    c.release();
    await pool.end();
  }
})();
