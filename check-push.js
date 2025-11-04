import "dotenv/config";
import { Pool } from "pg";

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const { rows } = await pool.query(
    "select email, count(*) as n from push_subscriptions group by email"
  );
  console.log(rows);
  await pool.end();
})().catch(err => { console.error(err); process.exit(1); });
