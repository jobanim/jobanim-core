import pg from "pg";
const { Client } = pg;
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query(`
    do $$
    begin
      begin
        if exists (select 1 from pg_attribute where attrelid='public.offers'::regclass and attname='email' and not attisdropped)
           and exists (select 1 from pg_attribute where attrelid='public.offers'::regclass and attname='active' and not attisdropped) then
          execute 'create index if not exists idx_offers_email_active on public.offers (email, active)';
        else
          raise notice 'skip idx_offers_email_active: guards fail';
        end if;
      exception when undefined_column then
        raise notice 'skip idx_offers_email_active: undefined_column';
      when duplicate_table or duplicate_object then
        null;
      end;

      begin
        if exists (select 1 from pg_attribute where attrelid='public.offers'::regclass and attname='start_date' and not attisdropped)
           and exists (select 1 from pg_attribute where attrelid='public.offers'::regclass and attname='end_date'   and not attisdropped) then
          execute 'create index if not exists idx_offers_dates on public.offers (start_date, end_date)';
        else
          raise notice 'skip idx_offers_dates: guards fail';
        end if;
      exception when undefined_column then
        raise notice 'skip idx_offers_dates: undefined_column';
      when duplicate_table or duplicate_object then
        null;
      end;

      begin
        if exists (select 1 from pg_attribute where attrelid='public.offers'::regclass and attname='premium_top_until' and not attisdropped) then
          execute 'create index if not exists idx_offers_top on public.offers (premium_top_until desc)';
        else
          raise notice 'skip idx_offers_top: guards fail';
        end if;
      exception when undefined_column then
        raise notice 'skip idx_offers_top: undefined_column';
      when duplicate_table or duplicate_object then
        null;
      end;
    end$$;
  `);
  console.log("✅ Index patch done.");
} finally {
  await client.end();
}
