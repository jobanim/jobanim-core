﻿// api.js — Jobanim backend (ESM)
// Stockage fichiers JSON (pas de Postgres ici)
// + International: Pays ISO-2 dans la recherche (q + ?pays= / ?country=)
// + France: départements/régions conservés (cumulatifs si FR demandé)
// + DATA_DIR robuste + Web Push + SSE + recherches sauvegardées

import "dotenv/config";

import express from "express";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import multer from "multer";
import cors from "cors";
import archiver from "archiver";
import compression from "compression";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import slowDown from "express-slow-down";
import { v4 as uuidv4 } from "uuid";
import { nanoid } from "nanoid";
import webpush from "web-push";
import { formatDistanceToNowStrict, parseISO, isValid, addDays } from "date-fns";
import { fr } from "date-fns/locale";
import { fileURLToPath } from "url";
import { makeAdminRouter } from "./admin-routes.js";
import nodemailer from "nodemailer";

const emailCodes = new Map(); // email -> { code, exp }
const brevoTransport = nodemailer.createTransport({
  host: process.env.BREVO_HOST || "smtp-relay.brevo.com",
  port: Number(process.env.BREVO_PORT || 587),
  secure: false,
  auth: {
    user: process.env.BREVO_USER,
    pass: process.env.BREVO_PASS
  }
});

/* ========================== GEO HELPERS ========================== */
function normTxt(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const DEPT_TO_REGION = {
  "01":"Auvergne-Rhone-Alpes","02":"Hauts-de-France","03":"Auvergne-Rhone-Alpes",
  "04":"Provence-Alpes-Cote d’Azur","05":"Provence-Alpes-Cote d’Azur","06":"Provence-Alpes-Cote d’Azur",
  "07":"Auvergne-Rhone-Alpes","08":"Grand Est","09":"Occitanie","10":"Grand Est",
  "11":"Occitanie","12":"Occitanie","13":"Provence-Alpes-Cote d’Azur",
  "14":"Normandie","15":"Auvergne-Rhone-Alpes","16":"Nouvelle-Aquitaine",
  "17":"Nouvelle-Aquitaine","18":"Centre-Val de Loire","19":"Nouvelle-Aquitaine",
  "2A":"Corse","2B":"Corse","20":"Corse",
  "21":"Bourgogne-Franche-Comte","22":"Bretagne","23":"Nouvelle-Aquitaine",
  "24":"Nouvelle-Aquitaine","25":"Bourgogne-Franche-Comte","26":"Auvergne-Rhone-Alpes",
  "27":"Normandie","28":"Centre-Val de Loire","29":"Bretagne",
  "30":"Occitanie","31":"Occitanie","32":"Occitanie",
  "33":"Nouvelle-Aquitaine","34":"Occitanie","35":"Bretagne",
  "36":"Centre-Val de Loire","37":"Centre-Val de Loire","38":"Auvergne-Rhone-Alpes",
  "39":"Bourgogne-Franche-Comte","40":"Nouvelle-Aquitaine","41":"Centre-Val de Loire",
  "42":"Auvergne-Rhone-Alpes","43":"Auvergne-Rhone-Alpes","44":"Pays de la Loire",
  "45":"Centre-Val de Loire","46":"Occitanie","47":"Nouvelle-Aquitaine",
  "48":"Occitanie","49":"Pays de la Loire","50":"Normandie",
  "51":"Grand Est","52":"Grand Est","53":"Pays de la Loire",
  "54":"Grand Est","55":"Grand Est","56":"Bretagne",
  "57":"Grand Est","58":"Bourgogne-Franche-Comte","59":"Hauts-de-France",
  "60":"Hauts-de-France","61":"Normandie","62":"Hauts-de-France",
  "63":"Auvergne-Rhone-Alpes","64":"Nouvelle-Aquitaine","65":"Occitanie",
  "66":"Occitanie","67":"Grand Est","68":"Grand Est",
  "69":"Auvergne-Rhone-Alpes","70":"Bourgogne-Franche-Comte","71":"Bourgogne-Franche-Comte",
  "72":"Pays de la Loire","73":"Auvergne-Rhone-Alpes","74":"Auvergne-Rhone-Alpes",
  "75":"Ile-de-France","76":"Normandie","77":"Ile-de-France",
  "78":"Ile-de-France","79":"Nouvelle-Aquitaine","80":"Hauts-de-France",
  "81":"Occitanie","82":"Occitanie","83":"Provence-Alpes-Cote d’Azur",
  "84":"Provence-Alpes-Cote d’Azur","85":"Pays de la Loire","86":"Nouvelle-Aquitaine",
  "87":"Nouvelle-Aquitaine","88":"Grand Est","89":"Bourgogne-Franche-Comte",
  "90":"Bourgogne-Franche-Comte","91":"Ile-de-France","92":"Ile-de-France",
  "93":"Ile-de-France","94":"Ile-de-France","95":"Ile-de-France",
  "97":"Outre-mer","98":"Outre-mer"
};

const REGION_ALIAS = {
  "paca":"provence-alpes-cote d’azur",
  "idf":"ile-de-france",
  "ra":"auvergne-rhone-alpes", "ara":"auvergne-rhone-alpes",
  "bfc":"bourgogne-franche-comte",
  "cvdl":"centre-val de loire", "centre":"centre-val de loire",
  "na":"nouvelle-aquitaine", "naq":"nouvelle-aquitaine",
  "ge":"grand est","hdf":"hauts-de-france","pdl":"pays de la loire"
};

// Aliases pays → ISO-2
const COUNTRY_ALIASES = (() => {
  const M = new Map();
  const add = (code, ...labels) => { labels.forEach(l => M.set(normTxt(l), code)); };
  add("FR","fr","france","🇫🇷");
  add("ES","es","espagne","spain","🇪🇸","catalunya","catalogne","barcelona","madrid");
  add("IT","it","italie","italy","🇮🇹","roma","milano");
  add("BE","be","belgique","belgium","🇧🇪","bruxelles","brussels");
  add("CH","ch","suisse","switzerland","🇨🇭","geneve","zurich");
  add("DE","de","allemagne","germany","🇩🇪","berlin","munchen","munich");
  add("PT","pt","portugal","🇵🇹","lisboa","porto");
  add("NL","nl","pays bas","pays-bas","netherlands","hollande","🇳🇱","amsterdam","rotterdam");
  add("GB","gb","uk","royaume uni","royaume-uni","angleterre","scotland","wales","ireland du nord","northern ireland","🇬🇧","londres","london");
  add("IE","ie","irlande","ireland","🇮🇪","dublin");
  add("LU","lu","luxembourg","🇱🇺");
  add("AD","ad","andorre","andorra","🇦🇩");
  add("MA","ma","maroc","morocco","🇲🇦","casablanca","rabat");
  add("TN","tn","tunisie","tunisia","🇹🇳");
  add("DZ","dz","algerie","algérie","algeria","🇩🇿");
  add("CA","ca","canada","🇨🇦","montreal","québec","quebec","toronto");
  add("US","us","usa","etats unis","états unis","etats-unis","états-unis","united states","america","🇺🇸","new york","los angeles","san francisco");
  return M;
})();

function normCountry(input) {
  if (!input) return null;
  const s = normTxt(input);
  if (/^[a-z]{2}$/i.test(String(input))) return String(input).toUpperCase();
  return COUNTRY_ALIASES.get(s) || null;
}

function deptFromZip(zip) {
  const z = String(zip || "").trim();
  if (!/^\d{2,5}$/.test(z)) return null;
  const p2 = z.slice(0,2);
  if (p2 !== "20") { if (p2 === "97" || p2 === "98") return p2; return p2; }
  if (z.length >= 3) {
    const p3 = Number(z.slice(0,3));
    if (!Number.isNaN(p3)) return (p3 <= 201) ? "2A" : "2B";
  }
  return "20";
}

// Parse texte → { regions, depts, countries }
function parseGeoQuery(q) {
  const regions = new Set(), depts = new Set(), countries = new Set();
  const s = normTxt(q); if (!s) return { regions, depts, countries };

  // Départements (2A/2B/NN)
  s.replace(/\b(2a|2b|[0-9]{2})\b/g, (_, m) => { depts.add(m.toUpperCase()); return _; });

  // Alias régions FR
  const hay = s;
  const aliasHit = Object.entries(REGION_ALIAS).find(([key]) => hay.includes(key));
  if (aliasHit) regions.add(normTxt(aliasHit[1]));
  else {
    const allRegions = Array.from(new Set(Object.values(DEPT_TO_REGION))).map(normTxt);
    for (const r of allRegions) {
      const re = new RegExp(`\\b${r.replace(/\s+/g, "\\s+")}\\b`, "i");
      if (re.test(hay)) { regions.add(r); break; }
    }
  }

  // Pays
  const toks = s.split(/\s+/).filter(Boolean);
  for (const t of toks) {
    const code = COUNTRY_ALIASES.get(t) || (t.length === 2 ? t.toUpperCase() : null);
    if (code && /^[A-Z]{2}$/.test(code)) countries.add(code);
  }
  return { regions, depts, countries };
}

function offerMatchesGeo(offer, geo) {
  // 1) Pays
  const offerCountry = normCountry(offer.pays || offer.country);
  if (geo.countries && geo.countries.size) {
    if (offerCountry) {
      if (!geo.countries.has(offerCountry)) return false;
      if (offerCountry !== "FR") return true;
    } else {
      if (!geo.countries.has("FR")) return false;
    }
  }
  // 2) FR
  const cp = offer.zip || offer.code_postal || offer.postal_code || "";
  const d = deptFromZip(cp);
  if (!d) {
    if (geo.countries && geo.countries.size && geo.countries.has("FR")) return false;
    return false;
  }
  if (geo.depts?.size && (geo.depts.has(d) || geo.depts.has(d.slice(0,2)))) return true;
  if (geo.regions?.size) {
    const reg = normTxt(DEPT_TO_REGION[d] || "");
    if (geo.regions.has(reg)) return true;
  }
  return false;
}

function extractZipFromCV(c) {
  if (c.code_postal && /^\d{5}$/.test(String(c.code_postal))) return String(c.code_postal);
  const fromVille = (c.ville && String(c.ville).match(/\b(\d{5})\b/))?.[1];
  if (fromVille) return fromVille;
  const fromCity = (c.city && String(c.city).match(/\b(\d{5})\b/))?.[1];
  if (fromCity) return fromCity;
  return null;
}

function cvMatchesGeo(c, geo) {
  // 1) Pays
  const cvCountry = normCountry(c.pays || c.country);
  if (geo.countries && geo.countries.size) {
    if (cvCountry) {
      if (!geo.countries.has(cvCountry)) return false;
      if (cvCountry !== "FR") return true;
    } else {
      if (!geo.countries.has("FR")) return false;
    }
  }

  // 2) FR
  const regField = c.region ? normTxt(String(c.region)) : null;
  const depField = c.departement || c.dept || c.dep || null;
  if (geo.regions?.size && regField && geo.regions.has(regField)) return true;
  if (geo.depts?.size && depField) {
    const dep = String(depField).toUpperCase();
    if (geo.depts.has(dep) || geo.depts.has(dep.slice(0,2))) return true;
  }
  const zip = extractZipFromCV(c);
  if (!zip) {
    if (geo.countries && geo.countries.size && geo.countries.has("FR")) return false;
    return false;
  }
  const d = deptFromZip(zip);
  if (!d) {
    if (geo.countries && geo.countries.size && geo.countries.has("FR")) return false;
    return false;
  }
  if (geo.depts?.size && (geo.depts.has(d) || geo.depts.has(d.slice(0,2)))) return true;
  if (geo.regions?.size) {
    const reg = normTxt(DEPT_TO_REGION[d] || "");
    if (geo.regions.has(reg)) return true;
  }
  return false;
}

/* ========================== BOOT/CONFIG ========================== */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.isAbsolute(process.env.DATA_DIR || "")
  ? process.env.DATA_DIR
  : path.join(__dirname, process.env.DATA_DIR || "data");

const FILES_DIR = path.join(PUBLIC_DIR, "files");
const FILES_CV_DIR = path.join(FILES_DIR, "cvs");
const FILES_LOGO_DIR = path.join(FILES_DIR, "logos");
const NODE_ENV = process.env.NODE_ENV || "development";
const ORIGIN_WHITELIST = (process.env.CORS_ORIGINS || "http://localhost:8080,http://localhost:8081")
  .split(",").map(s => s.trim()).filter(Boolean);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "changeme";
const ADMIN_IPS = (process.env.ADMIN_IPS || "").split(",").map(s => s.trim()).filter(Boolean);

const JSON_BODY_LIMIT = "200kb";
const FILE_CV_MAX = 5 * 1024 * 1024;
const FILE_LOGO_MAX = 2 * 1024 * 1024;

[PUBLIC_DIR, DATA_DIR, FILES_DIR, FILES_CV_DIR, FILES_LOGO_DIR].forEach(d => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

const OFFERS_JSON = path.join(DATA_DIR, "offers.json");
const CVS_JSON = path.join(DATA_DIR, "cvs.json");
const APPLICATIONS_JSON = path.join(DATA_DIR, "applications.json");
const WHO_DL_JSON = path.join(DATA_DIR, "who_downloaded.json");
const PURCHASES_JSON = path.join(DATA_DIR, "purchases.json");

// Push/notifications/recherches
const PUSH_SUBS_JSON      = path.join(DATA_DIR, "push_subs.json");
const NOTIFICATIONS_JSON  = path.join(DATA_DIR, "notifications.json");
const SAVED_SEARCHES_JSON = path.join(DATA_DIR, "saved_searches.json");

/* ========================== I/O HELPERS ========================== */
async function readJson(file, fallback) {
  try { return JSON.parse(await fsp.readFile(file, "utf8")); }
  catch { return fallback; }
}
async function writeJson(file, data) {
  await fsp.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const esc = s => String(s ?? "").trim();
const safeInt = (v, d = 0) => Number.isFinite(+v) ? (+v) : d;
const todayISO = () => new Date().toISOString();
const clamp = (s, n) => String(s ?? "").trim().slice(0, n);

function timeAgo(iso) {
  try {
    const d = typeof iso === "string" ? parseISO(iso) : new Date(iso);
    if (!isValid(d)) return "";
    return formatDistanceToNowStrict(d, { locale: fr, addSuffix: true })
      .replace("environ ", "")
      .replace("minute", "min");
  } catch { return ""; }
}
function checkDates(start, end) {
  if (!start || !end) return true;
  const sd = new Date(start), ed = new Date(end);
  return isValid(sd) && isValid(ed) && sd.getTime() <= ed.getTime();
}

async function getOffers() { return await readJson(OFFERS_JSON, []); }
async function setOffers(v) { await writeJson(OFFERS_JSON, v); }
async function getCVs() {
  try {
    const raw = await fsp.readFile(CVS_JSON, "utf8");
    const txt = raw.replace(/^\uFEFF/, "");
    let data = JSON.parse(txt);
    if (data && !Array.isArray(data) && Array.isArray(data.items)) data = data.items;
    if (!Array.isArray(data)) {
      console.warn("[CVS] Le JSON n'est pas un tableau. Type:", typeof data);
      return [];
    }
    return data;
  } catch (e) {
    console.error("[CVS] Lecture/parse échoué:", e.message, "fichier:", CVS_JSON);
    return [];
  }
}
async function setCVs(v) { await writeJson(CVS_JSON, v); }
async function getApplications() { return await readJson(APPLICATIONS_JSON, []); }
async function setApplications(v) { await writeJson(APPLICATIONS_JSON, v); }
async function getWhoDl() { return await readJson(WHO_DL_JSON, []); }
async function setWhoDl(v) { await writeJson(WHO_DL_JSON, v); }
async function getPurchases() { return await readJson(PURCHASES_JSON, []); }
async function setPurchases(v) { await writeJson(PURCHASES_JSON, v); }

// Push/notifications/recherches
async function getPushSubs()        { return await readJson(PUSH_SUBS_JSON, []); }
async function setPushSubs(v)       { await writeJson(PUSH_SUBS_JSON, v); }
async function getNotifs()          { return await readJson(NOTIFICATIONS_JSON, []); }
async function setNotifs(v)         { await writeJson(NOTIFICATIONS_JSON, v); }
async function getSavedSearches()   { return await readJson(SAVED_SEARCHES_JSON, []); }
async function setSavedSearches(v)  { await writeJson(SAVED_SEARCHES_JSON, v); }

function normOffer(o) {
  return {
    id: o.id || uuidv4(),
    title: clamp(o.title, 140),
    description: clamp(o.description, 8000),
    city: clamp(o.city, 80),
    zip: clamp(o.zip || o.code_postal || "", 12),
    pays: (normCountry(o.pays || o.country) || "FR"),
    email: clamp(o.email, 200),
    company: clamp(o.company, 140),
    theme: clamp(o.theme, 60),
    start_date: o.start_date || null,
    end_date: o.end_date || null,
    active: o.active !== false,
    status: o.status || "active",
    created_at: o.created_at || todayISO(),
    updated_at: todayISO(),
    premium_logo: !!o.premium_logo,
    premium_apply: !!o.premium_apply,
    premium_top_until: o.premium_top_until || null,
    bumped_at: o.bumped_at || null,
    logo_url: o.logo_url || null,
    apply_txt: clamp(o.apply_txt ?? "", 1200)
  };
}
function normCV(c) {
  const phone = clamp(c.phone ?? "", 40);
  return {
    id: c.id || uuidv4(),
    email: clamp(c.email, 200),
    name: clamp(c.name ?? "", 140),
    title: clamp(c.title ?? "", 140),
    city: clamp(c.city ?? "", 80),
    pays: (normCountry(c.pays || c.country) || null),
    region: c.region || c.state || null,
    departement: c.departement || c.dept || c.dep || null,
    code_postal: c.code_postal || c.zip || null,
    skills: c.skills ?? "",
    phone: phone || null,
    whatsapp_opt_in: !!c.whatsapp_opt_in,
    photo: !!c.photo,
    photo_url: c.photo_url || null,
    pdf_url: c.pdf_url || null,
    approved: c.approved !== false,
    flagged: !!c.flagged,
    hide_photo: !!c.hide_photo,
    created_at: c.created_at || todayISO(),
    updated_at: todayISO()
  };
}

/* ========================== PUSH CONFIG ========================== */
const VAPID_PUBLIC  = process.env.VAPID_PUBLIC  || process.env.VAPID_PUBLIC_KEY  || "";
const VAPID_PRIVATE = process.env.VAPID_PRIVATE || process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:contact@jobanim.fr";

const PUSH_ENABLED = !!(VAPID_PUBLIC && VAPID_PRIVATE);
if (PUSH_ENABLED) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
  console.log("[PUSH] Web Push activé");
} else {
  console.warn("[PUSH] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY absentes → Push désactivé");
}

/* ========================== EXPRESS APP ========================== */
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(helmet({
  contentSecurityPolicy: NODE_ENV === "production" ? {
    useDefaults: true,
    directives: {
      "default-src": ["'self'"],
      "img-src": ["'self'", "data:", "blob:"],
      "script-src": ["'self'"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "font-src": ["'self'", "data:"],
      "connect-src": ["'self'"]
    }
  } : false,
  referrerPolicy: { policy: "no-referrer" },
  crossOriginOpenerPolicy: { policy: "same-origin" },
  crossOriginResourcePolicy: { policy: "same-origin" },
  frameguard: { action: "deny" },
  noSniff: true,
  hidePoweredBy: true,
}));
app.use(compression({ threshold: 1024 }));
app.use(cors({
  origin(origin, cb) {
    if (!origin || ORIGIN_WHITELIST.includes(origin)) return cb(null, true);
    return cb(new Error("CORS blocked"), false);
  },
  credentials: true,
  methods: ["GET", "POST", "PATCH", "HEAD", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 600
}));
app.use(express.json({ limit: JSON_BODY_LIMIT, strict: true, type: "application/json" }));
app.use(express.urlencoded({ extended: false, limit: "50kb", type: "application/x-www-form-urlencoded" }));

app.use("/public", express.static(PUBLIC_DIR, {
  index: false, maxAge: 0, etag: false, lastModified: false,
  setHeaders(res) { res.setHeader("Cache-Control", "no-store"); }
}));
// servir aussi les .html posés à la racine (dev local)
app.use(express.static(__dirname, {
  index: false,
  setHeaders(res) {
    res.setHeader("Cache-Control", "no-store");
  }
}));
// admin local uniquement
app.use("/private", express.static(path.join(__dirname, "private"), {
  index: false,
  setHeaders(res) { res.setHeader("Cache-Control", "no-store"); }
}));

app.get("/health", (_req, res) => res.json({ ok: true }));

const limiterGeneral = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });
const limiterWrite   = rateLimit({ windowMs: 60_000, limit: 30,  standardHeaders: true, legacyHeaders: false });
const slowWrite      = slowDown({ windowMs: 60_000, delayAfter: 20, delayMs: () => 250, validate: { delayMs: true } });

app.use(["/public", "/offers", "/cvs", "/applications", "/who-downloaded", "/health"], limiterGeneral);

/* ========================== UPLOADS ========================== */
function fileFilterFactory(allowed) {
  return (_req, file, cb) => {
    const ext = (path.extname(file.originalname) || "").toLowerCase();
    const typeOk = allowed.mimes.includes(file.mimetype);
    const extOk = allowed.exts.includes(ext);
    if (!typeOk || !extOk) return cb(new Error("file_type_rejected"));
    cb(null, true);
  };
}
const uploadCV = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, FILES_CV_DIR),
    filename: (_, file, cb) => cb(null, `cv_${Date.now()}_${uuidv4().slice(0,8)}${(path.extname(file.originalname)||".pdf").toLowerCase()}`)
  }),
  limits: { fileSize: FILE_CV_MAX },
  fileFilter: fileFilterFactory({ mimes: ["application/pdf"], exts: [".pdf"] }),
});
const uploadLogo = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, FILES_LOGO_DIR),
    filename: (_, file, cb) => {
      const ext = (path.extname(file.originalname)||".png").toLowerCase();
      cb(null, `logo_${Date.now()}_${uuidv4().slice(0,8)}${ext}`);
    }
  }),
  limits: { fileSize: FILE_LOGO_MAX },
  fileFilter: fileFilterFactory({ mimes: ["image/png","image/jpeg","image/webp"], exts: [".png",".jpg",".jpeg",".webp"] }),
});
async function assertPdfSignature(absPath) {
  const fd = await fsp.open(absPath, "r");
  try {
    const b = Buffer.alloc(4);
    await fd.read(b, 0, 4, 0);
    if (!(b[0]===0x25 && b[1]===0x50 && b[2]===0x44 && b[3]===0x46)) throw new Error("bad_pdf_signature");
  } finally { await fd.close(); }
}
async function assertImageSignature(absPath) {
  const fd = await fsp.open(absPath, "r");
  try {
    const b = Buffer.alloc(12);
    await fd.read(b, 0, 12, 0);
    const isPng = (b[0]===0x89 && b[1]===0x50 && b[2]===0x4E && b[3]===0x47);
    const isJfif = (b[0]===0xFF && b[1]===0xD8);
    const isWebp = (b.toString("ascii",0,4)==="RIFF" && b.toString("ascii",8,12)==="WEBP");
    if (!(isPng || isJfif || isWebp)) throw new Error("bad_image_signature");
  } finally { await fd.close(); }
}

/* ========================== NORMALIZERS ========================== */
console.log("[DATA_DIR]", DATA_DIR);
console.log("[CVS_JSON]", CVS_JSON);
console.log("[OFFERS_JSON]", OFFERS_JSON);
getCVs().then(v => console.log("[BOOT] CVs count:", v.length)).catch(()=>{});
getOffers().then(v => console.log("[BOOT] Offers count:", v.length)).catch(()=>{});

/* ========================== UTILS RECHERCHE ========================== */
function collectCountriesFromParams(q, qpays, qcountry) {
  const set = new Set();
  const add = (code) => { const c = normCountry(code); if (c) set.add(c); };
  if (qpays) add(qpays);
  if (qcountry) add(qcountry);
  if (q) {
    const { countries } = parseGeoQuery(q);
    for (const c of countries) set.add(c);
  }
  return set;
}

/* ========================== PUBLIC API ========================== */
// Offres list + recherche
app.get("/public/offers", limiterGeneral, async (req, res) => {
  const page = safeInt(req.query.page, 0);
  const size = Math.max(1, Math.min(100, safeInt(req.query.size, 20)));
  const q = esc(req.query.q), city = esc(req.query.city), theme = esc(req.query.theme);
  const qpays = esc(req.query.pays || req.query.country);

  const countries = collectCountriesFromParams(q, qpays, null);

  let out = (await getOffers()).filter(o => o.active !== false && o.status !== "pending");

  if (q || qpays) {
    const s = (q || "").toLowerCase();
    const geo = parseGeoQuery(q || "");
    geo.countries = countries;

    out = out.filter(o => {
      const txtHit = [
        o.title, o.description, o.company, o.city, o.theme,
        o.employer_name, o.recruiter_email, o.ville, o.code_postal, o.pays, o.type_accueil
      ].filter(Boolean).some(v => String(v).toLowerCase().includes(s));

      const geoHit = (geo.regions.size || geo.depts.size || geo.countries.size) ? offerMatchesGeo(o, geo) : false;

      if (geo.countries.size) return geoHit && (s ? (txtHit || true) : true);
      return (geo.regions.size || geo.depts.size) ? (txtHit || geoHit) : txtHit;
    });
  }

  if (city)  out = out.filter(o => (o.city || "").toLowerCase().includes(city.toLowerCase()));
  if (theme) out = out.filter(o => (o.theme || "").toLowerCase() === theme.toLowerCase());

  out.sort((a, b) => {
    const now = Date.now();
    const atop = a.premium_top_until && new Date(a.premium_top_until).getTime() > now ? 1 : 0;
    const btop = b.premium_top_until && new Date(b.premium_top_until).getTime() > now ? 1 : 0;
    if (btop !== atop) return btop - atop;
    const ab = a.bumped_at ? new Date(a.bumped_at).getTime() : 0;
    const bb = b.bumped_at ? new Date(b.bumped_at).getTime() : 0;
    if (bb !== ab) return bb - ab;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const total = out.length, start = page * size;
  res.json({ ok: true, total, items: out.slice(start, start + size), page, size });
});

// Dépôt offre
app.post("/public/offers", limiterWrite, slowWrite, async (req, res) => {
  const { title, description, city, zip, email, company, theme, start_date, end_date, apply_txt, code_postal, pays, country } = req.body || {};
  if (!EMAIL_RE.test(email || "")) return res.status(400).json({ error: "email_invalid" });
  if (!title || !description) return res.status(400).json({ error: "missing_fields" });
  if (!checkDates(start_date, end_date)) return res.status(400).json({ error: "date_range_invalid" });

  const offers = await getOffers();
  const offer = normOffer({
    title, description, city, zip: zip || code_postal, email, company, theme, start_date, end_date,
    status: "pending", active: false, apply_txt: apply_txt || "", pays: pays || country
  });
  offers.push(offer);
  await setOffers(offers);
  res.json({ ok: true, item: offer });
});

// accueil local -> page CVs
app.get("/", (req, res) => {
  res.redirect(308, "/page-cvs.html");
});

// Upload logo
app.post("/public/offers/:id/logo", limiterWrite, slowWrite, uploadLogo.single("logo"), async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const offers = await getOffers();
    const i = offers.findIndex(o => String(o.id) === id);
    if (i === -1) throw Object.assign(new Error("offer_not_found"), { status: 404 });
    const filename = path.basename(req.file.path);
    const abs = path.join(FILES_LOGO_DIR, filename);
    await assertImageSignature(abs);
    const url = `/public/files/logos/${filename}`;
    offers[i].logo_url = url;
    offers[i].updated_at = todayISO();
    await setOffers(offers);
    res.json({ ok: true, item: offers[i] });
  } catch (e) {
    if (req?.file?.path) { try { await fsp.unlink(req.file.path); } catch {} }
    next(e);
  }
});

// Offres par email (pour page-cvs.html)
app.get("/public/offers/by-email", limiterGeneral, async (req, res) => {
  const email = String(req.query.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return res.status(400).json([]);
  const offers = await getOffers();
  const mine = offers.filter(o =>
    (o.email || "").toLowerCase() === email &&
    o.active !== false &&
    o.status !== "pending"
  );
  res.json(mine.map(o => ({ id: o.id, title: o.title, active: o.active, status: o.status })));
});

// Liste CVs + recherche (texte + géo international)
app.get("/public/cvs", limiterGeneral, async (req, res) => {
  const page = safeInt(req.query.page, 0);
  const size = Math.max(1, Math.min(60, safeInt(req.query.size, 20)));
  const q = esc(req.query.q);
  const qpays = esc(req.query.pays || req.query.country);

  const countries = collectCountriesFromParams(q, qpays, null);

  let out = (await getCVs()).filter(c => {
    const v = c.approved;
    if (v === false) return false;
    if (typeof v === "string" && v.trim().toLowerCase() === "false") return false;
    if (v === 0) return false;
    return true;
  });

  if (q || qpays) {
    const s = (q || "").toLowerCase();
    const geo = parseGeoQuery(q || "");
    geo.countries = countries;

    // Texte large
    out = out.filter(c => [
      c.name, c.title, c.city, c.skills, c.ville, c.code_postal, c.region, c.pays
    ].filter(Boolean).some(v => String(v).toLowerCase().includes(s)));

    // Géo si demandé
    if (geo.regions.size || geo.depts.size || geo.countries.size) {
      out = out.filter(c => cvMatchesGeo(c, geo));
    }
  }

  const total = out.length, start = page * size;
  res.json({ ok: true, total, items: out.slice(start, start + size), page, size });
});

// anti-abus pour l'envoi de codes
const rateSendCodeByIp = new Map();    // ip -> { count, reset }
const rateSendCodeByEmail = new Map(); // email -> { count, reset }
const MAX_PER_IP = 20;     // /10 min
const MAX_PER_EMAIL = 5;   // /10 min
const WINDOW_MS = 10 * 60 * 1000;

function canSendCode(ip, email) {
  const now = Date.now();

  // IP
  const ipRec = rateSendCodeByIp.get(ip);
  if (!ipRec || ipRec.reset < now) {
    rateSendCodeByIp.set(ip, { count: 1, reset: now + WINDOW_MS });
  } else {
    if (ipRec.count >= MAX_PER_IP) return false;
    ipRec.count++;
  }

  // EMAIL
  const em = email.toLowerCase();
  const emRec = rateSendCodeByEmail.get(em);
  if (!emRec || emRec.reset < now) {
    rateSendCodeByEmail.set(em, { count: 1, reset: now + WINDOW_MS });
  } else {
    if (emRec.count >= MAX_PER_EMAIL) return false;
    emRec.count++;
  }

  return true;
}

// Dépôt CV
app.post("/public/cvs", limiterWrite, slowWrite, async (req, res) => {
  const { email, name, title, city, skills, pays, country, region, code_postal, departement, dept, dep } = req.body || {};
  if (!EMAIL_RE.test(email || "")) return res.status(400).json({ error: "email_invalid" });
  const cvs = await getCVs();
  const cv = normCV({ email, name, title, city, skills, pays: pays || country, region, code_postal, departement: departement || dept || dep, approved: false });
  cvs.push(cv);
  await setCVs(cvs);
  res.json({ ok: true, item: cv });
});

// Upload fichier CV
app.post("/public/cvs/:id/file", limiterWrite, slowWrite, uploadCV.single("file"), async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const cvs = await getCVs();
    const i = cvs.findIndex(c => String(c.id) === id);
    if (i === -1) throw Object.assign(new Error("cv_not_found"), { status: 404 });
    const filename = path.basename(req.file.path);
    const abs = path.join(FILES_CV_DIR, filename);
    await assertPdfSignature(abs);
    const url = `/public/files/cvs/${filename}`;
    cvs[i].pdf_url = url;
    cvs[i].updated_at = todayISO();
    await setCVs(cvs);
    res.json({ ok: true, item: cvs[i] });
  } catch (e) {
    if (req?.file?.path) { try { await fsp.unlink(req.file.path); } catch {} }
    next(e);
  }
});

// ==== CV: exists & get (GET) — version fichiers JSON (pas de DB)
app.get("/public/cv/exists", async (req, res) => {
  try {
    const email = String(req.query.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ ok:false, error:"email_invalid" });
    const cvs = await getCVs();
    const found = cvs.some(c => (c.email||"").toLowerCase() === email);
    return res.json({ ok:true, exists: found });
  } catch (e) {
    console.error("cv/exists error", e);
    return res.status(500).json({ ok:false, error:"server_error" });
  }
});

app.get("/public/cv/get", async (req, res) => {
  try {
    const email = String(req.query.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ ok:false, error:"email_invalid" });
    const cvs = await getCVs();
    const item = cvs.find(c => (c.email||"").toLowerCase() === email) || null;
    if (!item) return res.json({ ok:true, found:false, item:null });
    return res.json({ ok:true, found:true, item });
  } catch (e) {
    console.error("cv/get error", e);
    return res.status(500).json({ ok:false, error:"server_error" });
  }
});

// --- CV : envoi d'un code 6 chiffres par email ---
app.post("/public/cv/send-code", express.json(), async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!email) return res.status(400).json({ ok: false, error: "email_requis" });

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const exp = Date.now() + 10 * 60 * 1000; // 10 minutes
  emailCodes.set(email, { code, exp });

  try {
    await brevoTransport.sendMail({
      from: process.env.BREVO_FROM || "Jobanim <no-reply@jobanim.com>",
      to: email,
      subject: "Ton code Jobanim",
      text: `Ton code Jobanim est : ${code} (valide 10 minutes)`,
      html: `<p>Ton code Jobanim est : <b>${code}</b></p><p>Valide 10 minutes.</p>`
    });
  } catch (e) {
    console.error("brevo send error", e);
    return res.status(500).json({ ok: false, error: "envoi_impossible" });
  }

  res.json({ ok: true });
});

// --- CV : vérification du code ---
app.post("/public/cv/verify-code", express.json(), (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  if (!email || !code) return res.status(400).json({ ok: false, error: "données_incompletes" });

  const item = emailCodes.get(email);
  if (!item) return res.status(400).json({ ok: false, error: "code_inconnu" });
  if (item.exp < Date.now()) {
    emailCodes.delete(email);
    return res.status(400).json({ ok: false, error: "code_expire" });
  }
  if (item.code !== code) return res.status(400).json({ ok: false, error: "code_invalide" });

  // on peut supprimer une fois validé
  emailCodes.delete(email);
  return res.json({ ok: true });
});

// Postuler à une offre + NOTIF recruteur
app.post("/public/apply", limiterWrite, slowWrite, async (req, res) => {
  const { offer_id, email, message } = req.body || {};
  if (!offer_id || !EMAIL_RE.test(email || "")) return res.status(400).json({ error: "missing_fields" });
  const offers = await getOffers();
  const offer = offers.find(o => String(o.id) === String(offer_id) && o.active !== false);
  if (!offer) return res.status(404).json({ error: "offer_not_found" });

  const applications = await getApplications();
  const appEntry = { id: uuidv4(), offer_id: offer.id, email: clamp(email,200), message: clamp(message ?? "", 2000), created_at: todayISO() };
  applications.push(appEntry);
  await setApplications(applications);

  // PUSH: recruteur
  try {
    await addNotif({
      email: offer.email,
      role: "recruteur",
      kind: "apply",
      title: "Nouvelle candidature",
      body: `Un candidat a postulé sur « ${offer.title} ».`,
      url: `/public/page-postulants.html?offer_id=${encodeURIComponent(offer.id)}`
    });
  } catch {}

  res.json({ ok: true, item: appEntry });
});

// Liste des postulants
app.get("/public/applicants", limiterGeneral, async (req, res) => {
  const offerId = esc(req.query.offer_id);
  const email = esc(req.query.email);
  const applications = await getApplications();
  let out = applications;
  if (offerId) out = out.filter(a => String(a.offer_id) === String(offerId));
  if (email) out = out.filter(a => (a.email || "").toLowerCase() === email.toLowerCase());
  res.json({ ok: true, items: out.slice(0, 1000) });
});

// Journal téléchargements par email candidat
app.get("/public/cv/who-downloaded", limiterGeneral, async (req, res) => {
  const email = esc(req.query.email);
  if (!EMAIL_RE.test(email || "")) return res.status(400).json({ error: "email_invalid" });
  const logs = await getWhoDl();
  const items = logs.filter(w => (w.email || "").toLowerCase() === email.toLowerCase());
  res.json({ ok: true, items });
});

// ZIP de CVs + NOTIF candidat (CV téléchargé)
app.post("/public/cvs/download", limiterWrite, slowWrite, async (req, res) => {
  const { ids = [] } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: "no_ids" });

  const cvs = await getCVs();
  const wanted = cvs.filter(c => ids.some(id => String(id) === String(c.id) && c.pdf_url));
  if (!wanted.length) return res.status(404).json({ error: "no_files" });

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="cvs_${Date.now()}.zip"`);

  const archive = archiver("zip", { zlib: { level: 9 } });
  archive.on("error", err => { try { res.status(500).end(String(err)); } catch {} });
  archive.pipe(res);

  for (const c of wanted) {
    try {
      const rel = (c.pdf_url || "").replace(/^\/public\//, "");
      const abs = path.join(PUBLIC_DIR, rel);
      if (!abs.startsWith(FILES_CV_DIR)) continue;
      await fsp.access(abs);
      archive.file(abs, { name: `cv_${(c.name || "anon").replace(/\s+/g, "_")}_${c.id}.pdf` });
    } catch {}
    // PUSH: candidat
    try {
      if (c.email) {
        await addNotif({
          email: c.email,
          role: "candidat",
          kind: "cv_download",
          title: "Votre CV a été téléchargé",
          body: "Un recruteur a téléchargé votre CV.",
          url: "/public/page-telechargements.html"
        });
      }
    } catch {}
  }
  archive.finalize();
});

// Achats (mock)
app.post("/public/purchase/mock", limiterWrite, slowWrite, async (req, res) => {
  const { email, product } = req.body || {};
  if (!EMAIL_RE.test(email || "")) return res.status(400).json({ error: "email_invalid" });
  if (!product) return res.status(400).json({ error: "product_missing" });
  const purchases = await getPurchases();
  const p = { id: uuidv4(), email, product, created_at: todayISO() };
  purchases.push(p);
  await setPurchases(purchases);
  res.json({ ok: true, item: p });
});

/* ========================== PUSH ROUTES ========================== */
app.get("/public/push/config", (_req, res) => {
  res.json({ publicKey: PUSH_ENABLED ? (VAPID_PUBLIC || "") : "" });
});

app.post("/public/push/subscribe", limiterWrite, async (req, res) => {
  const { email, role, subscription } = req.body || {};
  if (!EMAIL_RE.test(email||"") || !subscription?.endpoint) {
    return res.status(400).json({ error: "bad_params" });
  }
  const all = await getPushSubs();
  const exists = all.find(s => s.subscription?.endpoint === subscription.endpoint);
  if (!exists) {
    all.push({ id:nanoid(), email, role: role || null, subscription, ua:req.headers["user-agent"]||"", created_at: todayISO() });
    await setPushSubs(all);
  }
  res.json({ ok: true });
});
app.post("/public/push/unsubscribe", limiterWrite, async (req, res) => {
  const { endpoint } = req.body || {};
  if (!endpoint) return res.status(400).json({ error: "bad_params" });
  const all = await getPushSubs();
  await setPushSubs(all.filter(s => s.subscription?.endpoint !== endpoint));
  res.json({ ok: true });
});

// Utilitaires push + notifs
async function pushToEmail(email, payload) {
  if (!PUSH_ENABLED) return;
  const subs = (await getPushSubs()).filter(s => (s.email||"").toLowerCase() === String(email||"").toLowerCase());
  const body = JSON.stringify(payload);
  for (const s of subs) {
    try { await webpush.sendNotification(s.subscription, body); }
    catch(e) {
      if (String(e?.statusCode||"").startsWith("4")) {
        const all = await getPushSubs();
        await setPushSubs(all.filter(x => x.id !== s.id));
      }
    }
  }
}
async function addNotif({ email, role, kind, title, body, url }) {
  const all = await getNotifs();
  all.unshift({ id: nanoid(), email, role, kind, title, body, url, created_at: todayISO(), read:false });
  await setNotifs(all);
  const unread = all.filter(n => !n.read && (n.email||"").toLowerCase() === String(email||"").toLowerCase()).length;
  await pushToEmail(email, { title, body, url, badgeCount: unread });
  notifySSE(email, unread);
}

/* ========================== RECHERCHES SAUVEGARDÉES ========================== */
app.post("/public/search/save", limiterWrite, async (req, res) => {
  const { email, role, q, kind } = req.body || {};
  if (!EMAIL_RE.test(email||"") || !q || !["offres","cvs"].includes(kind)) {
    return res.status(400).json({ error:"bad_params" });
  }
  const all = await getSavedSearches();
  const item = { id: nanoid(), email, role, q, kind, created_at: todayISO(), last_seen_at: todayISO(), last_notified_at: null };
  all.push(item);
  await setSavedSearches(all);
  res.json({ ok:true, item });
});

async function scanSavedSearchesAndNotify() {
  const searches = await getSavedSearches();
  if (!searches.length) return;

  const [offers, cvs] = await Promise.all([getOffers(), getCVs()]);
  const nowISO = todayISO();

  for (const s of searches) {
    const since = s.last_notified_at || s.last_seen_at || s.created_at || "1970-01-01";
    const isOffres = s.kind === "offres";
    const dataset = isOffres ? offers : cvs;

    const candidates = dataset.filter(it => {
      const created = new Date(it.created_at || it.updated_at || nowISO).getTime();
      const cutoff = new Date(since).getTime();
      if (!(created > cutoff)) return false;
      const txt = JSON.stringify(it).toLowerCase();
      const needle = String(s.q || "").toLowerCase();
      return txt.includes(needle);
    });

    if (candidates.length) {
      await addNotif({
        email: s.email,
        role: s.role,
        kind: "search_hit",
        title: isOffres ? "Nouvelles offres pour ta recherche" : "Nouveaux CV pour ta recherche",
        body: `+${candidates.length} résultat(s) depuis ta dernière visite.`,
        url: isOffres ? `/public/page-offres.html?q=${encodeURIComponent(s.q)}`
                      : `/public/page-cvs.html?q=${encodeURIComponent(s.q)}`
      });
      s.last_notified_at = nowISO;
    }
  }
  await setSavedSearches(searches);
}
app.post("/admin/notify/scan", async (_req,res) => { await scanSavedSearchesAndNotify(); res.json({ok:true}); });

/* ========================== SSE BADGES ========================== */
const sseClients = new Map(); // emailLower -> Set(res)

function notifySSE(email, unread) {
  const key = (email||"").toLowerCase();
  const set = sseClients.get(key);
  if (!set) return;
  const data = `data: ${JSON.stringify({ unread })}\n\n`;
  for (const res of set) { try { res.write(data); } catch {} }
}

app.get("/public/notifications/stream", async (req, res) => {
  const email = String(req.query.email||"").toLowerCase();
  if (!EMAIL_RE.test(email)) return res.status(400).end();
  res.writeHead(200, { "Content-Type":"text/event-stream", "Cache-Control":"no-store", "Connection":"keep-alive" });
  res.write(`retry: 3000\n\n`);
  const unread = (await getNotifs()).filter(n => !n.read && (n.email||"").toLowerCase()===email).length;
  res.write(`data: ${JSON.stringify({ unread })}\n\n`);

  if (!sseClients.has(email)) sseClients.set(email, new Set());
  sseClients.get(email).add(res);
  req.on("close", () => {
    const set = sseClients.get(email);
    if (set) { set.delete(res); if (!set.size) sseClients.delete(email); }
  });
});

app.get("/public/notifications/count", async (req, res) => {
  const email = String(req.query.email||"").toLowerCase();
  if (!EMAIL_RE.test(email)) return res.json({ unread: 0 });
  const unread = (await getNotifs()).filter(n => !n.read && (n.email||"").toLowerCase()===email).length;
  res.json({ unread });
});

app.post("/public/notifications/read-all", limiterWrite, async (req, res) => {
  const { email } = req.body || {};
  if (!EMAIL_RE.test(email||"")) return res.status(400).json({ error:"bad_email" });
  const all = await getNotifs();
  let changed = 0;
  for (const n of all) {
    if ((n.email||"").toLowerCase()===email.toLowerCase() && !n.read) { n.read = true; changed++; }
  }
  if (changed) await setNotifs(all);
  notifySSE(email, 0);
  res.json({ ok:true, cleared: changed });
});

/* ========================== DEV/SEED ========================== */
if (NODE_ENV !== "production") {
  app.post("/dev/seed-offers", async (_req, res) => {
    const offers = await getOffers();
    const now = todayISO();
    offers.push({
      id: uuidv4(), title: "Animateur·rice périscolaire", description: "Encadrement d’enfants...",
      city: "Albi", zip: "81000", email: "recruteur@test.fr", company: "Mairie d’Albi", theme: "périscolaire",
      pays: "FR",
      start_date: "2026-01-06", end_date: "2026-07-01",
      active: true, status: "active", premium_logo: true, premium_apply: false,
      premium_top_until: addDays(new Date(), 2).toISOString(),
      bumped_at: now, created_at: now, updated_at: now
    });
    await setOffers(offers);
    res.json({ ok: true, count: offers.length });
  });
  app.post("/dev/seed-cvs", async (_req, res) => {
    const cvs = await getCVs();
    const now = todayISO();
    cvs.push({
      id: uuidv4(), email: "candidat@test.fr", name: "Alex T.", title: "Anim’ Polyvalent",
      city: "Albi 81000", code_postal: "81000", region: "Occitanie", departement: "81", pays: "FR",
      skills: "Grands jeux, veillées...", approved: true, photo: false,
      pdf_url: null, flagged: false, hide_photo: false, created_at: now, updated_at: now
    });
    await setCVs(cvs);
    res.json({ ok: true, count: cvs.length });
  });
}

/* ========================== ADMIN / DEBUG ========================== */
function ipAllowed(req) {
  if (ADMIN_IPS.length === 0) return true;
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").toString();
  return ADMIN_IPS.some(x => x === ip || (ip && ip.endsWith(x)));
}
app.use("/admin", (req, res, next) => {
  if (!ipAllowed(req)) return res.status(403).json({ error: "admin_ip_forbidden" });
  next();
}, makeAdminRouter({
  authToken: ADMIN_TOKEN,
  paths: { OFFERS_JSON, CVS_JSON, APPLICATIONS_JSON, WHO_DL_JSON, PURCHASES_JSON, PUSH_SUBS_JSON, NOTIFICATIONS_JSON, SAVED_SEARCHES_JSON },
}));

// Debug brut (temporaire)
app.get("/admin/raw-cvs", async (_req, res) => {
  try { const raw = await fsp.readFile(CVS_JSON, "utf8"); res.type("application/json").send(raw); }
  catch (e) { res.status(500).json({ error: "read_failed", message: String(e?.message || e) }); }
});
app.get("/admin/debug", async (_req, res) => {
  const [cvs, offers, notifs] = await Promise.all([getCVs(), getOffers(), getNotifs()]);
  res.json({
    data_dir: DATA_DIR,
    cvs: { count: cvs.length, sample: cvs.slice(0, 2).map(c => ({ id:c.id, city:c.city, code_postal:c.code_postal, pays:c.pays })) },
    offers: { count: offers.length, sample: offers.slice(0, 2).map(o => ({ id:o.id, ville:o.ville, code_postal:o.code_postal, zip:o.zip, pays:o.pays })) },
    notifs: { count: notifs.length }
  });
});

/* ========================== FALLBACKS ========================== */
if (NODE_ENV !== "production") {
  app.get("/offers", async (_req, res) => res.json({ ok: true, items: await getOffers() }));
  app.get("/cvs", async (_req, res) => res.json({ ok: true, items: await getCVs() }));
  app.get("/applications", async (_req, res) => res.json({ ok: true, items: await getApplications() }));
  app.get("/who-downloaded", async (_req, res) => res.json({ ok: true, items: await getWhoDl() }));
}
app.use((req, res, next) => { if (req.path.startsWith("/public/")) return next(); res.status(404).json({ error: "not_found" }); });
app.use((err, _req, res, _next) => {
  const status = Number(err.status || err.statusCode || 500);
  const code = err.code || err.message || "server_error";
  if (NODE_ENV !== "production") console.error("[ERR]", status, code, err.stack || err);
  res.status(status).json({ error: code });
});

/* ========================== START ========================== */
function start(port) {
  const server = app.listen(port, () => {
    console.log(`API ready on http://localhost:${port} (PORT=${port})`);
    console.log(`Serving static pages at /public (ex: /public/page-offres.html)`);
  });
  server.on("error", (err) => {
    if (err && err.code === "EADDRINUSE") {
      const next = port + 1;
      console.warn(`Port ${port} pris. Retry automatique sur ${next}...`);
      start(next);
    } else {
      console.error(err);
      process.exit(1);
    }
  });
  const stop = () => server.close(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
start(Number(process.env.PORT || 8080));
