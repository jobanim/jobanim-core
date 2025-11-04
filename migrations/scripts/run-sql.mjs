import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import dotenv from "dotenv";

dotenv.config(); // charge .env s'il existe

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/run-sql.mjs <chemin/vers/migration.sql>");
  process.exit(1);
}

const sqlPath = path.resolve(process.cwd(), file);
const sql = fs.readFileSync(sqlPath, "utf8");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL manquant. Définis-le dans .env ou en variable d'environnement.");
  process.exit(1);
}

const client = new Client({ connectionString: url });

try {
  await client.connect();
  await client.query(sql);
  console.log("✅ Migration appliquée:", sqlPath);
} catch (e) {
  console.error("❌ Erreur migration:", e.message);
  process.exit(1);
} finally {
  await client.end();
}
