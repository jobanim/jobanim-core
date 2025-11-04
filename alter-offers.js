// alter-offers.js — aligne la table offers avec l'API
import "dotenv/config";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run(sql) {
  try {
    await pool.query(sql);
    console.log("✅", sql);
  } catch (e) {
    console.error("❌", sql, "→", e.code, e.message);
  }
}

(async () => {
  console.log("🚀 Connexion DB…");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS bumped_at TIMESTAMPTZ;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS expire_at DATE;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS manage_token TEXT UNIQUE;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS contract_type TEXT;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS start_date DATE;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS location TEXT;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS postal_code TEXT;");
  await run("ALTER TABLE offers ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();");
  await pool.end();
  console.log("🏁 Terminé.");
})();
