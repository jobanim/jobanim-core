const { Pool } = require("pg");
const crypto = require("crypto");
const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://postgres:Celeste06@localhost:5432/jobanim" });
const BASE = process.env.PUBLIC_BASE_URL || "http://localhost:8080";

(async () => {
  const email = "candidat@test.fr".toLowerCase();

  // s'assurer que le candidat existe
  await pool.query("insert into candidates(email) values($1) on conflict (email) do nothing", [email]);

  // nettoyer les anciens tokens non consommés pour cette adresse (facultatif mais propre)
  await pool.query(
    "delete from email_tokens where purpose='email_verify' and lower(email)=lower($1) and consumed_at is null",
    [email]
  );

  // créer un token 24h
  const token = crypto.randomBytes(24).toString("hex");
  await pool.query(
    "insert into email_tokens(token, purpose, email, payload, created_at, expires_at, consumed_at) values($1,'email_verify',$2,'{}', now(), now() + interval '24 hours', null) on conflict (token) do nothing",
    [token, email]
  );

  console.log(BASE + "/public/cv/verify-email?token=" + encodeURIComponent(token));
  await pool.end();
})();