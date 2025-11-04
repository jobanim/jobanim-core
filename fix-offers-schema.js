import pg from "pg";
const { Pool } = pg;

const url = process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/jobanim";
const pool = new Pool({ connectionString: url });

const sql = `
-- extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- table minimale si absente
CREATE TABLE IF NOT EXISTS offers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ajoute les colonnes attendues si manquantes (sans casse-pipe NOT NULL au début)
ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS email            text,
  ADD COLUMN IF NOT EXISTS title            text,
  ADD COLUMN IF NOT EXISTS qty              int,
  ADD COLUMN IF NOT EXISTS start_date       date,
  ADD COLUMN IF NOT EXISTS end_date         date,
  ADD COLUMN IF NOT EXISTS type_accueil     text,
  ADD COLUMN IF NOT EXISTS itinérant        boolean,
  ADD COLUMN IF NOT EXISTS hebergement      boolean,
  ADD COLUMN IF NOT EXISTS theme            text,
  ADD COLUMN IF NOT EXISTS age_min          int,
  ADD COLUMN IF NOT EXISTS age_max          int,
  ADD COLUMN IF NOT EXISTS specificite      text,
  ADD COLUMN IF NOT EXISTS salaire_net      int,
  ADD COLUMN IF NOT EXISTS salaire_unit     text,
  ADD COLUMN IF NOT EXISTS ville            text,
  ADD COLUMN IF NOT EXISTS code_postal      text,
  ADD COLUMN IF NOT EXISTS region           text,
  ADD COLUMN IF NOT EXISTS pays             text,
  ADD COLUMN IF NOT EXISTS logo_url         text,
  ADD COLUMN IF NOT EXISTS contact_email    text,
  ADD COLUMN IF NOT EXISTS contact_site     text,
  ADD COLUMN IF NOT EXISTS contact_addr1    text,
  ADD COLUMN IF NOT EXISTS contact_addr2    text,
  ADD COLUMN IF NOT EXISTS contact_cp       text,
  ADD COLUMN IF NOT EXISTS contact_ville    text,
  ADD COLUMN IF NOT EXISTS active           boolean;

-- pose des valeurs par défaut raisonnables là où c'est NULL
UPDATE offers SET qty = 1          WHERE qty IS NULL;
UPDATE offers SET itinérant = false WHERE itinérant IS NULL;
UPDATE offers SET hebergement = false WHERE hebergement IS NULL;
UPDATE offers SET salaire_net = 0   WHERE salaire_net IS NULL;
UPDATE offers SET salaire_unit = 'jour' WHERE salaire_unit IS NULL;
UPDATE offers SET active = true     WHERE active IS NULL;

-- maintenant qu'il y a des valeurs, on renforce quelques contraintes (sans bloquer s'il y a des lignes vides)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='offers' AND column_name='email') THEN
    -- laisse nullable pour ne pas casser les vieilles lignes, l'API garantit la présence
    NULL;
  END IF;
END$$;

-- indexes (créés uniquement si colonnes présentes)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='offers' AND column_name='email')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='offers' AND column_name='active')
     AND NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname='idx_offers_email_active') THEN
    EXECUTE 'CREATE INDEX idx_offers_email_active ON offers (email, active)';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='offers' AND column_name='start_date')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='offers' AND column_name='end_date')
     AND NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname='idx_offers_dates') THEN
    EXECUTE 'CREATE INDEX idx_offers_dates ON offers (start_date, end_date)';
  END IF;
END$$;
`;

(async () => {
  console.log("⏳ Fix schema offers…");
  const c = await pool.connect();
  try{
    await c.query("BEGIN");
    await c.query(sql);
    await c.query("COMMIT");
    console.log("✅ Schéma offers réparé.");
  }catch(e){
    await c.query("ROLLBACK");
    console.error("❌ Migration échouée:", e.message);
    process.exitCode = 1;
  }finally{
    c.release();
    await pool.end();
  }
})();
