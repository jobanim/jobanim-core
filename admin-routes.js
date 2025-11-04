// admin-routes.js — version blindée
import express from "express";
import fs from "fs";
import path from "path";
import rateLimit from "express-rate-limit";

/* ---------- Utils fichiers ---------- */
function readJSON(p) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); }
  catch { return []; }
}
function writeJSON(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
}
function csvEscape(v) {
  if (v == null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCSV(rows) {
  if (!rows.length) return "";
  const cols = Array.from(new Set(rows.flatMap(r => Object.keys(r))));
  const head = cols.map(csvEscape).join(",");
  const body = rows.map(r => cols.map(c => csvEscape(r[c])).join(",")).join("\n");
  return head + "\n" + body;
}

/* ---------- Utils sécurité ---------- */
function constantTimeEquals(a = "", b = "") {
  // comparaison en temps constant (simple et sans dépendance)
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  if (A.length !== B.length) return false;
  let r = 0;
  for (let i = 0; i < A.length; i++) r |= A[i] ^ B[i];
  return r === 0;
}
const clamp = (s, n) => String(s ?? "").trim().slice(0, n);
const asBool = v => v === true || v === "true" || v === 1 || v === "1";
const isISODate = s => typeof s === "string" && !Number.isNaN(Date.parse(s));

function safePagination(q, { defSize = 50, maxSize = 500 }) {
  const page = Math.max(0, Math.min(1_000_000, parseInt(q.page ?? "0", 10) || 0));
  const size = Math.max(1, Math.min(maxSize, parseInt(q.size ?? String(defSize), 10) || defSize));
  return { page, size };
}

/* ---------- Fabrique de routeur ---------- */
export function makeAdminRouter(opts = {}) {
  const {
    authToken = process.env.ADMIN_TOKEN || "changeme",
    paths = {},
    corsOrigins = null, // ex: ["http://localhost:8081"]
    jsonLimit = "100kb",
    auditLogPath = "./data/admin_audit.log", // append texte
  } = opts;

  const OFFERS_JSON       = paths.OFFERS_JSON       || path.resolve("./data/offers.json");
  const CVS_JSON          = paths.CVS_JSON          || path.resolve("./data/cvs.json");
  const APPLICATIONS_JSON = paths.APPLICATIONS_JSON || path.resolve("./data/applications.json");
  const WHO_DL_JSON       = paths.WHO_DL_JSON       || path.resolve("./data/who_downloaded.json");
  const PURCHASES_JSON    = paths.PURCHASES_JSON    || path.resolve("./data/purchases.json");

  const router = express.Router();

  /* ---------- Middlewares globaux admin ---------- */

  // No cache pour toutes les routes admin
  router.use((_, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    next();
  });

  // (Optionnel) micro CORS dédié admin (si tu veux isoler l’UI admin)
  if (Array.isArray(corsOrigins)) {
    router.use((req, res, next) => {
      const origin = req.headers.origin;
      if (!origin || corsOrigins.includes(origin)) {
        if (origin) {
          res.setHeader("Access-Control-Allow-Origin", origin);
          res.setHeader("Vary", "Origin");
        }
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
        if (req.method === "OPTIONS") return res.sendStatus(204);
        return next();
      }
      return res.status(403).json({ error: "admin_cors_blocked" });
    });
  }

  // Auth Bearer avec comparaison temps constant
  router.use((req, res, next) => {
    const hdr = req.headers.authorization || "";
    const tok = hdr.startsWith("Bearer ") ? hdr.slice(7) : null;
    if (!tok || !constantTimeEquals(tok, authToken)) {
      return res.status(401).json({ error: "unauthorized" });
    }
    next();
  });

  // Rate-limit admin (par IP) — dur mais raisonnable
  const limiter = rateLimit({
    windowMs: 60_000, // 1 min
    limit: 120,       // 120 req/min/admin
    standardHeaders: true,
    legacyHeaders: false,
  });
  router.use(limiter);

  // Parser JSON strict et limité
  router.use(express.json({ limit: jsonLimit, strict: true, type: "application/json" }));

  // Audit minimal (méthode + chemin + user-agent + ip)
  function audit(req, extra = {}) {
    try {
      const line = JSON.stringify({
        t: new Date().toISOString(),
        ip: req.headers["x-forwarded-for"] || req.socket.remoteAddress || "",
        m: req.method,
        p: req.path,
        ua: clamp(req.headers["user-agent"] || "", 200),
        ...extra
      }) + "\n";
      fs.mkdirSync(path.dirname(auditLogPath), { recursive: true });
      fs.appendFileSync(auditLogPath, line);
    } catch { /* ignore */ }
  }

  /* ---------- Accès données ---------- */
  function getAll() {
    return {
      offers:       readJSON(OFFERS_JSON),
      cvs:          readJSON(CVS_JSON),
      applications: readJSON(APPLICATIONS_JSON),
      who_dl:       readJSON(WHO_DL_JSON),
      purchases:    readJSON(PURCHASES_JSON),
    };
  }
  function saveOffers(offers){ writeJSON(OFFERS_JSON, offers); }
  function saveCVs(cvs){ writeJSON(CVS_JSON, cvs); }

  /* ---------- Overview / KPIs ---------- */
  router.get("/overview", (req, res) => {
    const { offers, cvs, applications, who_dl } = getAll();
    const now = Date.now();
    const oneDay = 24*3600*1000;
    const recent = (ts) => {
      const t = new Date(ts).getTime();
      return Number.isFinite(t) && (now - t) <= 7*oneDay;
    };

    const kpis = {
      offers_total: offers.length,
      offers_pending: offers.filter(o => o.status === "pending" || o.active === false).length,
      offers_active: offers.filter(o => o.active !== false).length,
      cvs_total: cvs.length,
      cvs_incomplete: cvs.filter(c => !c.photo && !c.pdf_url).length,
      applicants_7d: applications.filter(a => recent(a.created_at || a.createdAt)).length,
      downloads_7d: who_dl.filter(w => recent(w.downloaded_at || w.time)).length,
    };

    const queues = {
      offers_to_validate: offers.filter(o => o.status === "pending" || o.active === false).slice(0, 20),
      cvs_to_review: cvs.filter(c => c.flagged || !c.photo || !c.skills).slice(0, 20),
      expiring_premium: offers
        .filter(o => o.premium_top_until && isISODate(o.premium_top_until) &&
                     new Date(o.premium_top_until).getTime() < now + 3*oneDay)
        .slice(0, 20),
    };

    res.json({ ok: true, kpis, queues });
  });

  /* ---------- Offres : liste + patch ---------- */
  router.get("/offers", (req, res) => {
    const { offers } = getAll();
    const { status, email, q } = req.query;
    const { page, size } = safePagination(req.query, { defSize: 100, maxSize: 500 });

    let out = offers;
    if (status === "pending") out = out.filter(o => o.status === "pending" || o.active === false);
    else if (status === "active") out = out.filter(o => o.active !== false && o.status !== "pending");

    if (email) out = out.filter(o => (o.email||"").toLowerCase() === String(email).toLowerCase());

    if (q) {
      const s = String(q).toLowerCase();
      out = out.filter(o => [o.title, o.city, o.company, o.theme]
        .filter(Boolean).some(v => String(v).toLowerCase().includes(s)));
    }

    const start = page * size;
    res.json({ ok: true, items: out.slice(start, start + size), page, size, total: out.length });
  });

  router.patch("/offers/:id", (req, res) => {
    const { offers } = getAll();
    const id = String(req.params.id || "");
    const i = offers.findIndex(o => String(o.id) === id);
    if (i === -1) return res.status(404).json({ error: "offer_not_found" });

    const allowed = new Set([
      "title","city","company","active","status","bumped_at",
      "premium_logo","premium_apply","premium_top_until","apply_txt","email"
    ]);

    const upd = {};
    for (const k of Object.keys(req.body || {})) {
      if (!allowed.has(k)) continue;
      let v = req.body[k];
      if (["title","city","company","apply_txt","email"].includes(k)) v = clamp(v, k==="apply_txt" ? 1200 : 200);
      if (["active","premium_logo","premium_apply"].includes(k)) v = asBool(v);
      if (k === "premium_top_until" || k === "bumped_at") {
        if (v && !isISODate(v)) return res.status(400).json({ error: "bad_date_format", field: k });
      }
      if (k === "status" && !["pending","active"].includes(String(v))) {
        return res.status(400).json({ error: "bad_status" });
      }
      upd[k] = v;
    }

    offers[i] = { ...offers[i], ...upd, updated_at: new Date().toISOString() };
    saveOffers(offers);
    audit(req, { action: "patch_offer", id, fields: Object.keys(upd) });
    res.json({ ok: true, item: offers[i] });
  });

  /* ---------- CVs : liste + patch ---------- */
  router.get("/cvs", (req, res) => {
    const { cvs } = getAll();
    const { status, email, q } = req.query;
    const { page, size } = safePagination(req.query, { defSize: 100, maxSize: 500 });

    let out = cvs;
    if (status === "pending") out = out.filter(c => c.status === "pending" || c.approved === false);
    if (email) out = out.filter(c => (c.email||"").toLowerCase() === String(email).toLowerCase());
    if (q) {
      const s = String(q).toLowerCase();
      out = out.filter(c => [c.name, c.city, c.skills, c.title]
        .filter(Boolean).some(v => String(v).toLowerCase().includes(s)));
    }

    const start = page * size;
    res.json({ ok: true, items: out.slice(start, start + size), page, size, total: out.length });
  });

  router.patch("/cvs/:id", (req, res) => {
    const { cvs } = getAll();
    const id = String(req.params.id || "");
    const i = cvs.findIndex(c => String(c.id) === id);
    if (i === -1) return res.status(404).json({ error: "cv_not_found" });

    const allowed = new Set(["approved","flagged","hide_photo","name","city","skills","title"]);
    const upd = {};
    for (const k of Object.keys(req.body || {})) {
      if (!allowed.has(k)) continue;
      let v = req.body[k];
      if (["name","city","title"].includes(k)) v = clamp(v, 140);
      if (k === "skills") v = clamp(v, 1000);
      if (["approved","flagged","hide_photo"].includes(k)) v = asBool(v);
      upd[k] = v;
    }

    cvs[i] = { ...cvs[i], ...upd, updated_at: new Date().toISOString() };
    saveCVs(cvs);
    audit(req, { action: "patch_cv", id, fields: Object.keys(upd) });
    res.json({ ok: true, item: cvs[i] });
  });

  /* ---------- Candidatures & téléchargements ---------- */
  router.get("/applicants", (req, res) => {
    const { applications } = getAll();
    const { offer_id, email } = req.query;
    const { page, size } = safePagination(req.query, { defSize: 200, maxSize: 1000 });

    let out = applications;
    if (offer_id) out = out.filter(a => String(a.offer_id) === String(offer_id));
    if (email) out = out.filter(a => (a.email||"").toLowerCase() === String(email).toLowerCase());

    const start = page * size;
    res.json({ ok: true, items: out.slice(start, start + size), page, size, total: out.length });
  });

  router.get("/who-downloaded", (req, res) => {
    const { who_dl } = getAll();
    const { email } = req.query;
    const { page, size } = safePagination(req.query, { defSize: 200, maxSize: 1000 });

    let out = who_dl;
    if (email) out = out.filter(w => (w.email||"").toLowerCase() === String(email).toLowerCase());

    const start = page * size;
    res.json({ ok: true, items: out.slice(start, start + size), page, size, total: out.length });
  });

  /* ---------- Exports CSV ---------- */
  router.get("/exports/:type.csv", (req, res) => {
    const { offers, cvs, applications, who_dl, purchases } = getAll();
    const map = { offers, cvs, applications, who_downloaded: who_dl, purchases };

    const allowedTypes = new Set(Object.keys(map));
    const type = String(req.params.type || "");
    if (!allowedTypes.has(type)) return res.status(404).send("unknown export");

    // petit throttle par export (éviter spam)
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${type}.csv"`);
    res.setHeader("X-Content-Type-Options", "nosniff");

    const csv = toCSV(map[type].slice(0, 50_000)); // coupe dur à 50k lignes
    audit(req, { action: "export_csv", type, rows: map[type].length });
    res.send(csv);
  });

  /* ---------- Outils / jobs ---------- */
  router.post("/sitemap/rebuild", (req, res) => {
    audit(req, { action: "sitemap_rebuild" });
    // hook réel à brancher ici
    res.json({ ok: true, message: "sitemap rebuild queued" });
  });

  router.post("/cache/purge", (req, res) => {
    audit(req, { action: "cache_purge" });
    // invalidation réelle à brancher ici
    res.json({ ok: true, message: "cache purge queued" });
  });

  router.post("/notifications/push", (req, res) => {
    const message = clamp(req.body?.message ?? "", 2000);
    const segment = clamp(req.body?.segment ?? "all", 120);
    audit(req, { action: "push", segment, len: message.length });
    // branchement réel Web Push/Email ici
    res.json({ ok: true, sent: { segment, message, at: new Date().toISOString() } });
  });

  /* ---------- Backups ---------- */
  router.get("/backups/snapshot", (_req, res) => {
    const data = getAll();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, snapshot_at: new Date().toISOString(), data });
  });

  /* ---------- 404 admin ---------- */
  router.use((_, res) => res.status(404).json({ error: "admin_not_found" }));

  return router;
}
