const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://postgres:Celeste06@localhost:5432/jobanim" });
(async () => {
  const r = await pool.query(`
    select column_name, data_type
    from information_schema.columns
    where table_name='email_tokens'
    order by 1
  `);
  console.table(r.rows);
  await pool.end();
})();