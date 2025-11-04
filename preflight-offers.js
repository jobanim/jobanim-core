import pg from "pg";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

(async ()=>{
  console.log("⏳ PRE-FLIGHT OFFERS…");
  const c = await pool.connect();
  try{
    await c.query("BEGIN");
    await c.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_name='offers' AND column_name='email') THEN
          EXECUTE 'ALTER TABLE offers ADD COLUMN email text';
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_name='offers' AND column_name='active') THEN
          EXECUTE 'ALTER TABLE offers ADD COLUMN active boolean';
        END IF;
      END $$;
    `);

    await c.query(`UPDATE offers SET active = COALESCE(active, true)`);

    await c.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_name='offers' AND column_name='email')
           AND EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_name='offers' AND column_name='active')
           AND NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname='idx_offers_email_active')
        THEN
          EXECUTE 'CREATE INDEX idx_offers_email_active ON offers (email, active)';
        END IF;
      END $$;
    `);

    await c.query("COMMIT");
    console.log("✅ PRE-FLIGHT OK");
  }catch(e){
    await c.query("ROLLBACK");
    console.error("❌ PRE-FLIGHT FAIL:", e.message);
    process.exitCode = 1;
  }finally{
    c.release(); await pool.end();
  }
})();
