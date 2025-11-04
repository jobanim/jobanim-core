// check-db.js — vérifie si la base existe
import "dotenv/config";
import { Pool } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquante");

  const u = new URL(url);
  const dbName = u.pathname.replace(/^\//, "");
  const adminUrl = `postgres://${u.username}:${u.password}@${u.hostname}:${u.port || 5432}/postgres`;

  const pool = new Pool({ connectionString: adminUrl });

  const { rows } = await pool.query("SELECT datname FROM pg_database WHERE datname = $1", [dbName]);
  if (rows.length > 0) {
    console.log(`✅ La base "${dbName}" existe bien.`);
  } else {
    console.log(`❌ La base "${dbName}" n'existe pas.`);
  }

  await pool.end();
}

main().catch(e => {
  console.error("Erreur :", e);
  process.exit(1);
});
