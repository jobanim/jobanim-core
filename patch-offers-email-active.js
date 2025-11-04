import pg from "pg";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

(async ()=>{
  console.log("⏳ Patch OFFERS (email/active + index) …");
  const c = await pool.connect();
  try{
    await c.query("BEGIN");

    // Ajoute colonnes si absentes
    await c.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name='offers' AND column_name='email'
        ) THEN
          EXECUTE 'ALTER TABLE offers ADD COLUMN email text';
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name='offers' AND column_name='active'
        ) THEN
          EXECUTE 'ALTER TABLE offers ADD COLUMN active boolean';
        END IF;
      END $$;
    `);

    // Valeurs par défaut & normalisation
    await c.query(`UPDATE offers SET active = COALESCE(active, true)`);

    // Crée l’index seulement si les colonnes existent ET l’index pas encore créé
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
    console.log("✅ Patch OFFERS terminé.");
  }catch(e){
    await c.query("ROLLBACK");
    console.error("❌ Patch échoué:", e.message);
    process.exitCode = 1;
  }finally{
    c.release(); await pool.end();
  }
})();
