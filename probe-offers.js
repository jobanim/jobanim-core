import pg from "pg";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const SHOW_COLS = `
  select column_name, data_type, is_nullable
  from information_schema.columns
  where table_name='offers'
  order by ordinal_position
`;

const INSERT_SQL = `
  insert into offers(
    email, title, qty, start_date, end_date,
    type_accueil, "itinérant", hebergement, theme,
    age_min, age_max, specificite,
    salaire_net, salaire_unit,
    ville, code_postal, region, pays,
    active, created_at, updated_at
  ) values (
    $1,$2,$3,$4,$5,
    $6,$7,$8,$9,
    $10,$11,$12,
    $13,$14,
    $15,$16,$17,$18,
    true, now(), now()
  )
  returning id, email, title, start_date, end_date, active
`;

(async ()=>{
  const p = new Pool({ connectionString: process.env.DATABASE_URL });
  const c = await p.connect();
  try{
    console.log("== Colonnes OFFERS ==");
    const cols = await c.query(SHOW_COLS);
    console.table(cols.rows);

    const params = [
      "recruteur@test.fr",     // email
      "Animateur ALSH",        // title
      1,                       // qty
      "2025-11-01",            // start_date
      null,                    // end_date
      "ALSH",                  // type_accueil
      false,                   // "itinérant"
      true,                    // hebergement
      "Multisport",            // theme
      6,                       // age_min
      12,                      // age_max
      "Accueil inclusif",      // specificite
      80,                      // salaire_net
      "jour",                  // salaire_unit
      "Albi",                  // ville
      "81000",                 // code_postal
      "Occitanie",             // region
      "France"                 // pays
    ];

    console.log("\n== Tentative INSERT ==");
    const ins = await c.query(INSERT_SQL, params);
    console.log("OK →", ins.rows[0]);
  }catch(e){
    console.error("ERREUR SQL →", e.message, e.code ? `(code ${e.code})` : "");
  }finally{
    c.release(); await p.end();
  }
})();
