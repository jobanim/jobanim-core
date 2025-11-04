import pg from "pg";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const sql = `
BEGIN;

-- 1) tout en minuscule
UPDATE candidates SET email = lower(email);

-- 2) supprimer doublons (on garde la ligne la plus récente)
DELETE FROM candidates a
USING candidates b
WHERE a.email = b.email
  AND a.ctid < b.ctid;

-- 3) ajouter unique si absent
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.candidates'::regclass
      AND conname = 'candidates_email_key'
  ) THEN
    ALTER TABLE candidates
      ADD CONSTRAINT candidates_email_key UNIQUE (email);
  END IF;
END$$;

COMMIT;
`;

(async () => {
  try {
    console.log("⏳ Fix email unique…");
    await pool.query(sql);
    console.log("✅ Email normalisé, doublons purgés, contrainte UNIQUE ajoutée.");
  } catch (e) {
    console.error("❌ Fix échoué:", e.message);
    try { await pool.query("ROLLBACK"); } catch {}
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
