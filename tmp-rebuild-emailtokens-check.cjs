const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://postgres:Celeste06@localhost:5432/jobanim" });

(async () => {
  try {
    const r = await pool.query("select distinct purpose from email_tokens");
    const present = new Set(r.rows.map(x => (x.purpose ?? "").toString()).filter(Boolean));

    // valeurs "officielles" qu'on veut garder
    const base = new Set(["cv_validate","cv_edit","cv_delete","email_verify"]);
    // union: valeurs existantes + officielles
    const all = Array.from(new Set([...present, ...base]));

    // SQL literals correctement quotés
    const lit = all.map(v => "'" + v.replace(/'/g, "''") + "'").join(", ");

    const sql = `
      alter table email_tokens drop constraint if exists email_tokens_purpose_check;
      alter table email_tokens
        add constraint email_tokens_purpose_check
        check (purpose is null or purpose in (${lit}));
    `;
    console.log("Recreating CHECK with values:", all);
    await pool.query(sql);
    console.log("✅ Constraint recreated OK");
  } catch (e) {
    console.error("❌ Failed:", e.message || e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();