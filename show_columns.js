import pg from "pg";
const { Pool } = pg;

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const sql = `
  select column_name, data_type, is_nullable
  from information_schema.columns
  where table_name = 'candidates'
  order by ordinal_position;
`;

(async () => {
  try {
    const { rows } = await pool.query(sql);
    console.table(rows);
  } catch (e) {
    console.error("Erreur :", e.message);
  } finally {
    await pool.end();
  }
})();
