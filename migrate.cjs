const { Pool } = require("pg");
const fs = require("fs");

const sqlPath = "./migrations/2025-10-10_candidates.sql";
if (!fs.existsSync(sqlPath)) {
  console.error("Fichier SQL manquant:", sqlPath);
  process.exit(1);
}

const sql = fs.readFileSync(sqlPath, "utf8");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

(async () => {
  try {
    console.log("🚀 Migration en cours…");
    await pool.query(sql);
    console.log("✅ Migration terminée !");
  } catch (err) {
    console.error("❌ Erreur migration:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
