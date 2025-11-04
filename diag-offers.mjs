import pg from "pg";
const { Client } = pg;
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const { rows } = await client.query(`
  select attname
  from pg_attribute
  where attrelid='public.offers'::regclass
    and not attisdropped
  order by attnum
`);
console.log(rows.map(r=>r.attname));
await client.end();
