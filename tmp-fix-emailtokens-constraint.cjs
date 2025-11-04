const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://postgres:Celeste06@localhost:5432/jobanim" });

(async () => {
  try {
    console.log("🔧 Patch constraint email_tokens_purpose_check…");
    await pool.query(`
      alter table email_tokens
      drop constraint if exists email_tokens_purpose_check;
      alter table email_tokens
      add constraint email_tokens_purpose_check
      check (purpose in ('cv_validate','cv_edit','cv_delete','email_verify'));
    `);
    console.log("✅ Constraint OK");
  } catch (e) {
    console.error("❌ Patch failed:", e.message || e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();