import pg from "pg";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const sql = `
-- Ajoute/renforce created_at & updated_at avec valeurs par défaut
ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

UPDATE offers SET created_at = COALESCE(created_at, now());
UPDATE offers SET updated_at = COALESCE(updated_at, now());

ALTER TABLE offers
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT now(),
  ALTER COLUMN updated_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT now();

-- Active par défaut et non NULL
ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS active boolean;
UPDATE offers SET active = COALESCE(active, true);
ALTER TABLE offers ALTER COLUMN active SET DEFAULT true;

-- Index si pas déjà présents (sécurisés)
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

(async ()=>{
  console.log("⏳ Patch timestamps/offers…");
  const c = await pool.connect();
  try{
    await c.query("BEGIN");
    await c.query(sql);
    await c.query("COMMIT");
    console.log("✅ Patch terminé.");
  }catch(e){
    await c.query("ROLLBACK");
    console.error("❌ Patch échoué:", e.message);
    process.exitCode = 1;
  }finally{
    c.release(); await pool.end();
  }
})();
