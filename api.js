// Charge les variables d'environnement (.env)
import 'dotenv/config';

import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { Pool } from "pg";

const PORT = process.env.PORT || 8080;
const ORIGIN = process.env.ORIGIN || "http://localhost:8080";
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error("❌ DATABASE_URL manquante dans .env");
  process.exit(1);
}

// Connexion à PostgreSQL
const pool = new Pool({ connectionString: DATABASE_URL });

// Vérifie que la base répond
async function testDb() {
  const r = await pool.query("select now() as now");
  return r.rows[0].now;
}

// App Express
const app = express();
app.use(express.json());
app.use(cors({ origin: ORIGIN }));
app.use(helmet({ contentSecurityPolicy: false }));
app.use(rateLimit({ windowMs: 60_000, max: 120 }));

// Route de test serveur
app.get("/health", (req, res) => res.json({ ok: true }));

// Route de test base de données
app.get("/dbcheck", async (req, res) => {
  try {
    const now = await testDb();
    res.json({ ok: true, db_now: now });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "DB indisponible" });
  }
});
// === ROUTE POUR AJOUTER UNE OFFRE ===
app.post("/offers", async (req, res) => {
  const { email, title, body, location, postal_code, start_date, contract_type } = req.body;
  if (!email || !title || !body) {
    return res.status(400).json({ ok: false, error: "Champs obligatoires manquants" });
  }

  try {
    // 1) Upsert user en recruteur
    const u = await pool.query(
      "INSERT INTO users (email, role) VALUES ($1,'recruiter') ON CONFLICT (email) DO UPDATE SET role='recruiter' RETURNING id",
      [email]
    );
    const userId = u.rows[0].id;

    // 2) S’assurer que la ligne existe dans recruiters (FK)
    await pool.query(
      "INSERT INTO recruiters (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
      [userId]
    );

    // 3) Créer l’offre
    //   - cast de start_date en date
    //   - règle J-1 pour expire_at
    const o = await pool.query(
      `INSERT INTO offers
        (recruiter_id, title, body, location, postal_code, contract_type, start_date, expire_at)
       VALUES
        ($1, $2, $3, $4, $5, $6, $7::date, ($7::date - interval '1 day'))
       RETURNING id, title, start_date, expire_at, created_at`,
      [userId, title, body, location || null, postal_code || null, contract_type || null, start_date]
    );

    res.json({ ok: true, offer: o.rows[0] });
  } catch (err) {
    console.error("CREATE OFFER ERROR:", err);
    res.status(500).json({ ok: false, error: "Erreur lors de la création" });
  }
});
// Liste publique des offres (recherche + filtre CP)
app.get("/public/offers", async (req, res) => {
  const q = (req.query.q || "").toString().trim();
  const cp = (req.query.cp || "").toString().trim();
  const limit = 24;
  const page = Number(req.query.page || 0);
  const offset = page * limit;

  try {
    const rows = await pool.query(
      `
      select id, title, body, location, postal_code,
             to_char(start_date, 'YYYY-MM-DD') as start_date,
             to_char(expire_at,  'YYYY-MM-DD') as expire_at,
             created_at
      from offers
      where is_active = true
        and deleted_at is null
        and expire_at >= current_date
        and ($1 = '' or to_tsvector('french', coalesce(title,'')||' '||coalesce(body,'')) @@ plainto_tsquery('french',$1))
        and ($2 = '' or postal_code = $2)
      order by created_at desc
      limit $3 offset $4
      `,
      [q, cp, limit, offset]
    );
    // petit résumé texte pour affichage
    const items = rows.rows.map(o => ({
      ...o,
      snippet: (o.body || "").slice(0, 160)
    }));
    res.json({ items });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "list fail" });
  }
});
// --- POSTULER À UNE OFFRE ---
// POST /public/offers/:id/apply
app.post("/public/offers/:id/apply", async (req, res) => {
  const offerId = req.params.id;
  const { email, pdf_url } = req.body;

  if (!email || !pdf_url) {
    return res.status(400).json({ ok:false, error:"Email et pdf_url requis" });
  }

  try {
    // Offre existante et active ?
    const off = await pool.query(
      "select id from offers where id=$1 and is_active=true and (deleted_at is null) and expire_at >= current_date",
      [offerId]
    );
    if (off.rowCount === 0) return res.status(404).json({ ok:false, error:"Offre introuvable ou expirée" });

    // Upsert user en candidate
    const u = await pool.query(
      "insert into users(email, role) values ($1,'candidate') on conflict(email) do update set role='candidate' returning id",
      [email]
    );
    const candidateId = u.rows[0].id;

    // Upsert CV
    let cv = await pool.query("select id from cvs where candidate_id=$1", [candidateId]);
    if (cv.rowCount === 0) {
      cv = await pool.query(
        "insert into cvs(candidate_id, pdf_url) values ($1,$2) returning id",
        [candidateId, pdf_url]
      );
    } else {
      cv = await pool.query(
        "update cvs set pdf_url=$1 where candidate_id=$2 returning id",
        [pdf_url, candidateId]
      );
    }
    const cvId = cv.rows[0].id;

    // Insert candidature (unique par offre+candidat)
    const appRes = await pool.query(
      "insert into applications(offer_id, candidate_id, cv_id) values ($1,$2,$3) returning id, created_at",
      [offerId, candidateId, cvId]
    );

    return res.json({ ok:true, application: appRes.rows[0] });
  } catch (e) {
    if (e.code === '23505') { // violation de contrainte unique
      return res.status(409).json({ ok:false, error:"Candidature déjà envoyée pour cette offre" });
    }
    console.error("APPLY ERROR:", e);
    return res.status(500).json({ ok:false, error:"Erreur lors de la candidature" });
  }
});

// Démarre le serveur
app.listen(PORT, () => {
  console.log(`✅ API up on http://localhost:${PORT}`);
});
