const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://postgres:Celeste06@localhost:5432/jobanim" });
(async () => {
  const token = process.argv[2];
  const r = await pool.query(`
    select token, purpose, email, created_at, expires_at, consumed_at
    from email_tokens
    where token = $1
  `,[token]);
  console.table(r.rows);
  await pool.end();
})();