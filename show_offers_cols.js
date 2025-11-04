import pg from "pg";
const { Pool } = pg;
const p = new Pool({ connectionString: process.env.DATABASE_URL });

const sql = `
select column_name, is_nullable, column_default
from information_schema.columns
where table_name = 'offers' and column_name in ('body','expire_at')
order by column_name`;

(async ()=>{
  const r = await p.query(sql);
  console.table(r.rows);
  await p.end();
})();
