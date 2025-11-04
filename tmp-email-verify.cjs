const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const sql = `
alter table candidates add column if not exists email_verified boolean default false;
alter table candidates add column if not exists email_verified_at timestamptz;
create index if not exists idx_candidates_email_verified on candidates(email_verified);
`;

(async () => {
  try {
    console.log("🚀 Patch email_verified…");
    await pool.query(sql);
    console.log("✅ Patch OK");
  } catch (e) {
    console.error("❌ Patch FAILED:", e.message || e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();