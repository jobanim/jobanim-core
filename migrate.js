import pg from "pg";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const sql = `
-- 1️⃣ Ajouter les colonnes si elles n'existent pas
ALTER TABLE candidates
  ADD COLUMN IF NOT EXISTS poste_recherche TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT false;

-- 2️⃣ Créer la contrainte de longueur
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'candidates_poste_recherche_len'
  ) THEN
    ALTER TABLE candidates
      ADD CONSTRAINT candidates_poste_recherche_len
      CHECK (char_length(coalesce(poste_recherche, '')) <= 50);
  END IF;
END$$;
`;

(async () => {
  try {
    console.log("⏳ Migration en cours…");
    await pool.query(sql);
    console.log("✅ Colonne et contrainte OK.");
  } catch (e) {
    console.error("❌ Migration échouée:", e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
