import pg from "pg";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function tryQuery(c, label, sql){
  try { await c.query(sql); console.log("✔", label); }
  catch(e){ console.log("⚠", label, "→", e.message); }
}

(async ()=>{
  console.log("⏳ Patch offers: owner + body nullable + default + expire_at nullable …");
  const c = await pool.connect();
  try{
    await c.query("BEGIN");

    // 1) Tenter de s’assurer qu’on est owner (sinon les ALTER peuvent échouer)
    await tryQuery(c, "ALTER OWNER", `ALTER TABLE offers OWNER TO postgres`);

    // 2) Rendre body nullable
    await tryQuery(c, "DROP NOT NULL body", `ALTER TABLE offers ALTER COLUMN body DROP NOT NULL`);

    // 3) Mettre un défaut '' sur body (pour les futurs inserts sans body)
    await tryQuery(c, "SET DEFAULT body=''", `ALTER TABLE offers ALTER COLUMN body SET DEFAULT ''`);

    // 4) Normaliser les NULL existants
    await tryQuery(c, "UPDATE body COALESCE", `UPDATE offers SET body = COALESCE(body, '')`);

    // 5) Rendre expire_at nullable (on n’utilise plus ce champ côté API)
    await tryQuery(c, "DROP NOT NULL expire_at", `ALTER TABLE offers ALTER COLUMN expire_at DROP NOT NULL`);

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
