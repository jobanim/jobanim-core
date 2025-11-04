const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://postgres:Celeste06@localhost:5432/jobanim" });

(async () => {
  try {
    const q = `
      select column_name, data_type
      from information_schema.columns
      where table_name='candidates'
        and column_name in ('email_verified','email_verified_at')
      order by 1
    `;
    const r = await pool.query(q);
    console.table(r.rows);
  } catch (e) {
    console.error("verify failed:", e.message || e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();