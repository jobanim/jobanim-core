import pg from "pg";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const sql = `
DO $$
BEGIN
  -- body: le rendre nullable + défaut '', et normaliser les NULL existants
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'offers' AND column_name = 'body'
  ) THEN
    BEGIN
      EXECUTE 'ALTER TABLE offers ALTER COLUMN body DROP NOT NULL';
      EXECUTE 'ALTER TABLE offers ALTER COLUMN body SET DEFAULT ''''''';
      EXECUTE 'UPDATE offers SET body = COALESCE(body, '''''')';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  -- expire_at: le rendre nullable (on utilise end_date côté API)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'offers' AND column_name = 'expire_at'
  ) THEN
    BEGIN
      EXECUTE 'ALTER TABLE offers ALTER COLUMN expire_at DROP NOT NULL';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
END$$;
`;

(async ()=>{
  console.log("⏳ Patch compat héritage (body/expire_at) …");
  const c = await pool.connect();
  try{
    await c.query("BEGIN");
    await c.query(sql);
    await c.query("COMMIT");
    console.log("✅ Patch terminé.");
  }catch(e){
    await c.query("ROLLBACK");
    console.error("❌ Patch échoué:", e.message);
    process.exitCode = 1;
  }finally{
    c.release(); await pool.end();
  }
})();
