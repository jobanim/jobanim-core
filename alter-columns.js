// alter-columns.js — ajoute les colonnes manquantes dans cvs
import "dotenv/config";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run(sql) {
  try {
    await pool.query(sql);
    console.log("✅", sql);
  } catch (e) {
    console.error("❌", sql, "→", e.code, e.message);
    throw e;
  }
}

(async () => {
  console.log("🚀 Connexion DB…");
  await run("ALTER TABLE cvs ADD COLUMN IF NOT EXISTS diploma_level TEXT;");
  await run("ALTER TABLE cvs ADD COLUMN IF NOT EXISTS activities TEXT[];");
  await run("ALTER TABLE cvs ADD COLUMN IF NOT EXISTS parsed_text TEXT;");
  await pool.end();
  console.log("🏁 Terminé.");
})();
