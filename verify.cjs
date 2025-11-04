const { Pool } = require("pg");

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  async function q(sql) {
    const r = await pool.query(sql);
    return r.rows;
  }

  try {
    console.log("Tables (schema public) :");
    console.table(await q(
      "select table_name from information_schema.tables where table_schema='public' order by 1"
    ));

    const targets = ["candidates","cv_downloads","candidate_purchases"];
    for (const t of targets) {
      console.log("\nColonnes →", t);
      console.table(await q(
        `select column_name, data_type
           from information_schema.columns
          where table_name='${t}'
          order by 1`
      ));
    }
  } catch (e) {
    console.error("Erreur:", e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
