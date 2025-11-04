import "dotenv/config";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

(async () => {
  const limit = 24, offset = 0;
  const sqlRows = `
    SELECT id, pdf_url, postal_code, diploma_level AS diploma,
           (CASE WHEN activities IS NULL OR array_length(activities,1)=0 THEN '' ELSE activities[1] END) AS activity,
           age_int, created_at
    FROM cvs
    ORDER BY created_at DESC
    LIMIT ${limit} OFFSET ${offset};
  `;
  const sqlCount = `SELECT COUNT(*)::int AS n FROM cvs;`;

  try {
    const [rowsRes, countRes] = await Promise.all([
      pool.query(sqlRows),
      pool.query(sqlCount)
    ]);
    console.log("rows:", rowsRes.rows);
    console.log("total:", countRes.rows[0].n);
  } catch (e) {
    console.error("QUERY ERROR:", e.code, e.message);
  } finally {
    await pool.end();
  }
})();
