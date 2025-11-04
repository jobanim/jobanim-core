// init-db.js — Jobanim: users, cvs, recruiters, offers, applications, email_tokens, push_subscriptions
import "dotenv/config";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run(sql, name){ try{ await pool.query(sql); console.log("✅", name);} catch(e){console.error("❌",name,"→",e.code,e.message); throw e;} }

async function main(){
  console.log("🚀 Connexion…");

  // == socle existant ==
  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      role TEXT,
      email_verified_at TIMESTAMPTZ
    );
  `, "users");

  await run(`
    CREATE TABLE IF NOT EXISTS cvs (
      id BIGSERIAL PRIMARY KEY,
      candidate_id BIGINT REFERENCES users(id),
      pdf_url TEXT,
      postal_code TEXT,
      diploma_level TEXT,
      activities TEXT[],
      age_int INT,
      parsed_text TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );
  `, "cvs");

  // == recruteurs & offres ==
  await run(`
    CREATE TABLE IF NOT EXISTS recruiters (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT now()
    );
  `, "recruiters");

  await run(`
    CREATE TABLE IF NOT EXISTS offers (
      id BIGSERIAL PRIMARY KEY,
      recruiter_id BIGINT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      location TEXT,
      postal_code TEXT,
      contract_type TEXT,
      start_date DATE,
      expire_at DATE,
      is_active BOOLEAN DEFAULT TRUE,
      deleted_at TIMESTAMPTZ,
      manage_token TEXT UNIQUE,
      bumped_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now(),
      CONSTRAINT fk_offers_user FOREIGN KEY (recruiter_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_offers_active ON offers(is_active) WHERE is_active = true;
    CREATE INDEX IF NOT EXISTS idx_offers_created ON offers(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_offers_bumped  ON offers(bumped_at DESC);
  `, "offers");

  // == candidatures ==
  await run(`
    CREATE TABLE IF NOT EXISTS applications (
      id BIGSERIAL PRIMARY KEY,
      offer_id BIGINT REFERENCES offers(id) ON DELETE CASCADE,
      candidate_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
      cv_id BIGINT REFERENCES cvs(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT now(),
      CONSTRAINT uniq_app UNIQUE(offer_id, candidate_id)
    );
    CREATE INDEX IF NOT EXISTS idx_app_offer ON applications(offer_id);
  `, "applications");

  // == tokens & push (déjà utilisés par ton API) ==
  await run(`
    CREATE TABLE IF NOT EXISTS email_tokens (
      token TEXT PRIMARY KEY,
      purpose TEXT NOT NULL,
      email TEXT NOT NULL,
      payload JSONB,
      expires_at TIMESTAMPTZ DEFAULT (now() + interval '90 days'),
      used_at TIMESTAMPTZ
    );
  `, "email_tokens");

  await run(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      email TEXT NOT NULL,
      endpoint TEXT PRIMARY KEY,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    );
  `, "push_subscriptions");

  // == seed rapide : un recruteur + 2 offres ==
  await run(`
    INSERT INTO users(email, role)
    VALUES ('recruteur@test.local','recruiter')
    ON CONFLICT (email) DO UPDATE SET role='recruiter';
    INSERT INTO recruiters(user_id)
    SELECT id FROM users WHERE email='recruteur@test.local'
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO offers (recruiter_id, title, body, location, postal_code, contract_type, start_date, expire_at, is_active, bumped_at)
    SELECT u.id, 'Animateur.trice ALSH', 'Encadrement des 6-11 ans, jeux coopératifs, sorties.', 'Albi', '81000', 'CDD', '2025-12-20', '2025-12-19', true, null
    FROM users u WHERE u.email='recruteur@test.local'
    ON CONFLICT DO NOTHING;

    INSERT INTO offers (recruiter_id, title, body, location, postal_code, contract_type, start_date, expire_at, is_active, bumped_at)
    SELECT u.id, 'Directeur.trice Adjoint.e Colo', 'Gestion d''équipe, projet pédago, sécurité.', 'Toulouse', '31000', 'Saisonnier', '2025-12-22', '2025-12-21', true, now()
    FROM users u WHERE u.email='recruteur@test.local'
    ON CONFLICT DO NOTHING;
  `, "seed offers");

  // seed candidat pour tests apply (si besoin)
  await run(`
    INSERT INTO users(email,role)
    VALUES ('test@jobanim.local','candidate')
    ON CONFLICT (email) DO NOTHING;

    INSERT INTO cvs (candidate_id, pdf_url, postal_code, diploma_level, activities, age_int, parsed_text)
    SELECT id, 'https://example.com/cv.pdf', '81000', 'BAFA', ARRAY['ALSH','ados'], 25, 'test bafa ados'
    FROM users WHERE email='test@jobanim.local'
    ON CONFLICT DO NOTHING;
  `, "seed candidate+cv");

  await pool.end();
  console.log("🎉 Base initialisée !");
}
main().catch(()=>process.exit(1));
