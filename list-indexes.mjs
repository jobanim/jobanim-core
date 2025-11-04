import pg from "pg";
const { Client } = pg;
const c = new Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const { rows } = await c.query(`
  select indexname, indexdef
  from pg_indexes
  where schemaname='public' and tablename='offers'
  order by indexname
`);
console.log(rows);
await c.end();
