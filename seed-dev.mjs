// scripts/seed-dev.mjs
// Rich dev seeding for Jobanim API (works with api.js structure)
// Run: node seed-dev.mjs
// ENV: PUBLIC_BASE_URL (default http://localhost:8080)

import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// Detect project root: assume seed is dropped at repo root or scripts/
const ROOT = process.cwd();
const DATA_DIR  = path.join(ROOT, "data");
const PUBLIC_DIR= path.join(ROOT, "public");
const FILES_DIR = path.join(PUBLIC_DIR, "files");
const FILES_CV_DIR   = path.join(FILES_DIR, "cv");
const FILES_LOGO_DIR = path.join(FILES_DIR, "logos");

const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || "http://localhost:8080").replace(/\/$/,"");

function ensureDir(p){ if(!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true }); }
[DATA_DIR, PUBLIC_DIR, FILES_DIR, FILES_CV_DIR, FILES_LOGO_DIR].forEach(ensureDir);

const OFFERS_JSON        = path.join(DATA_DIR, "offers.json");
const CVS_JSON           = path.join(DATA_DIR, "cvs.json");
const APPLICATIONS_JSON  = path.join(DATA_DIR, "applications.json");
const CV_DOWNLOADS_JSON  = path.join(DATA_DIR, "cv_downloads.json");
const CVS_INDEX_JSON     = path.join(DATA_DIR, "cvs_index.json");
const PURCHASES_JSON     = path.join(DATA_DIR, "purchases.json");
const WHO_DL_JSON        = path.join(DATA_DIR, "who_downloaded.json"); // legacy

const nowISO = () => new Date().toISOString();

async function readJson(file, fallback){ try{ return JSON.parse(await fsp.readFile(file,"utf8")); } catch{ return fallback; } }
async function writeJson(file, data){ await fsp.writeFile(file, JSON.stringify(data, null, 2), "utf8"); }

// ---- Tiny dummy assets (PNG + PDF)
function writeDummyPng(target){
  // 1x1 PNG
  const b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=";
  fs.writeFileSync(target, Buffer.from(b64, "base64"));
}
function writeDummyPdf(target, title="CV"){
  const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<<>> >>endobj
4 0 obj<</Length 55>>stream
BT /F1 12 Tf 10 180 Td (${title}) Tj ET
endstream endobj
xref 0 5
0000000000 65535 f 
0000000010 00000 n 
0000000060 00000 n 
0000000113 00000 n 
0000000234 00000 n 
trailer<</Size 5/Root 1 0 R>>
startxref
350
%%EOF`;
  fs.writeFileSync(target, pdf);
}

// ---- Generators
let offerIdSeq = 1;
const idOffer = () => `ofr_seed_${offerIdSeq++}`;
let cvIdSeq = 1;
const idCV = () => `cv_seed_${cvIdSeq++}`;
let appIdSeq = 1;
const idApp = () => `app_seed_${appIdSeq++}`;
let dlIdSeq = 1;
const idDl = () => `dl_seed_${dlIdSeq++}`;

function logoUrl(file){ return `${PUBLIC_BASE_URL}/public/files/logos/${path.basename(file)}`; }
function cvUrl(file){ return `${PUBLIC_BASE_URL}/public/files/cv/${path.basename(file)}`; }

async function main(){
  // Clean slate minimal (keep if already exists but extend)
  const offers = [];
  const cvs = [];
  const apps = [];
  const downloads = [];
  const purchases = await readJson(PURCHASES_JSON, []);
  const legacy = await readJson(WHO_DL_JSON, []);

  // --- Create 6 offers (2 with premiums on, different regions/dates)
  const orgs = [
    {email:"hr@mairie-luminor.test", title:"Animateur·rice périscolaire", city:"Lyon", cp:"69000", region:"Auvergne-Rhône-Alpes", theme:"Périsco", type:"Accueil périscolaire"},
    {email:"rh@aloha-camps.test", title:"Anim' Nature — Colonie été", city:"Albi", cp:"81000", region:"Occitanie", theme:"Nature", type:"Séjour(s)"},
    {email:"jobs@club-meridian.test", title:"Responsable animation Club", city:"Nice", cp:"06000", region:"Provence-Alpes-Côte d’Azur", theme:"Club hôtel", type:"Hôtel/Club"},
    {email:"contact@asso-scout.test", title:"Encadrant camp scout", city:"Tours", cp:"37000", region:"Centre-Val de Loire", theme:"Scoutisme", type:"Camp Scoutisme"},
    {email:"recrut@base-loisirs.test", title:"Moniteur Base de loisirs", city:"Bordeaux", cp:"33000", region:"Nouvelle-Aquitaine", theme:"Multisports", type:"Base de loisirs"},
    {email:"hr@event-fun.test", title:"Animateur événementiel (week-end)", city:"Paris", cp:"75000", region:"Île-de-France", theme:"Évènementiel", type:"Evènementiel"},
  ];

  for (const [i, o] of orgs.entries()){
    const id = idOffer();
    const logoPath = path.join(FILES_LOGO_DIR, `${id}.png`);
    writeDummyPng(logoPath);

    const start = new Date(); start.setDate(start.getDate() + i*7);
    const end = new Date(start); end.setDate(start.getDate() + 14);

    offers.push({
      id,
      email: o.email,
      title: o.title,
      body: `Description ${o.title}\n- Mission ${i+1}\n- Public: enfants\n- Encadrement BAFA`,
      theme: o.theme,
      contract_type: "CDD",
      type_accueil: o.type,
      city: o.city, ville: o.city, region: o.region,
      country: "France", pays: "France",
      postal_code: o.cp, code_postal: o.cp,
      start_date: start.toISOString().slice(0,10),
      end_date: (i%2===0) ? end.toISOString().slice(0,10) : null,
      qty: (i%3)+1,
      salaire_net: 75 + i*5,
      salaire_unit: "jour",
      apply_txt: `Envoyer CV à ${o.email} ou postuler via le site.`,
      premium_logo: i%2===0,
      premium_apply: i%3===0,
      premium_top_until: null,
      premium_until: null,
      bumped_at: (i===0) ? new Date().toISOString() : null,
      logo_url: logoUrl(logoPath),
      active: true,
      created_at: nowISO(),
      updated_at: nowISO()
    });
  }

  // --- Create 5 CVs with files + photos
  const candData = [
    { email:"alice.candidate@test", prenom:"Alice", ville:"Toulouse", cp:"31000", phone:"06 11 22 33 44", whatsapp:true, diplomas:[{name:"BAFA",status:"complet"}], acts:["Grands jeux","Sciences"], who:false },
    { email:"bruno.candidate@test", prenom:"Bruno", ville:"Lille", cp:"59000", phone:"06 22 33 44 55", whatsapp:true, diplomas:[{name:"BPJEPS",status:"en_cours"}], acts:["Sport"], who:true },
    { email:"cora.candidate@test", prenom:"Cora", ville:"Nantes", cp:"44000", phone:"06 33 44 55 66", whatsapp:false, diplomas:[{name:"CPJEPS",status:"complet"}], acts:["Petite enfance"], who:false },
    { email:"dany.candidate@test", prenom:"Dany", ville:"Montpellier", cp:"34000", phone:"06 44 55 66 77", whatsapp:true, diplomas:[{name:"BAFD",status:"complet"}], acts:["Direction"], who:false },
    { email:"eva.candidate@test", prenom:"Eva", ville:"Rennes", cp:"35000", phone:"06 55 66 77 88", whatsapp:true, diplomas:[{name:"DESJEPS",status:"equivalence"}], acts:["Inclusion"], who:true },
  ];

  const cvIndex = {};
  for (const c of candData){
    const id = idCV();
    const pdfPath  = path.join(FILES_CV_DIR, `${id}.pdf`);
    const photoPath= path.join(FILES_LOGO_DIR, `${id}.png`);
    writeDummyPdf(pdfPath, `CV ${c.prenom}`);
    writeDummyPng(photoPath);

    const file_url = cvUrl(pdfPath);
    const photo_url= logoUrl(photoPath);
    cvIndex[c.email] = { email:c.email, last_pdf_url:file_url, updated_at: nowISO() };

    cvs.push({
      id,
      email: c.email,
      prenom: c.prenom,
      ville: c.ville,
      pays: "France",
      code_postal: c.cp,
      phone: c.phone,
      whatsapp_opt_in: !!c.whatsapp,
      diplomas: c.diplomas,
      activites: c.acts,
      permis_b: true,
      birth_year: 2000,
      photo_url,
      file_url,
      availability_text: "Disponible cet été",
      availability_start: "2026-07-01",
      availability_end: "2026-08-31",
      availability_mode: "vacances",
      who_until: c.who ? new Date(Date.now()+1000*60*60*24*180).toISOString() : null,
      created_at: nowISO(),
      updated_at: nowISO()
    });
  }

  // --- Applications (each to first 3 offers)
  const offerIds = offers.slice(0,3).map(o => o.id);
  const pairs = [
    { offer: offerIds[0], email:"alice.candidate@test" },
    { offer: offerIds[0], email:"bruno.candidate@test" },
    { offer: offerIds[1], email:"cora.candidate@test" },
    { offer: offerIds[2], email:"dany.candidate@test" }
  ];
  for (const p of pairs){
    apps.push({
      id: idApp(),
      offer_id: p.offer,
      email: p.email,
      cv_url: cvIndex[p.email]?.last_pdf_url || null,
      status: "new",
      created_at: nowISO()
    });
  }

  // --- Downloads logs (simulate recruiter downloaded a zip)
  const byId = new Map(offers.map(o => [o.id, o]));
  for (const p of pairs){
    const o = byId.get(p.offer);
    downloads.push({
      id: idDl(),
      email: p.email,
      recruiter_email: o?.email || "hr@example.test",
      offer_id: o?.id || "",
      offer_title: o?.title || "",
      logo_url: o?.logo_url || null,
      apply_txt: o?.apply_txt || "",
      downloaded_at: nowISO(),
      zip_url: `${PUBLIC_BASE_URL}/public/files/seed.zip`
    });
  }

  // Legacy who logs (few lines)
  legacy.push(
    { email:"bruno.candidate@test", employer_name:"Centre Aloha", offer_title:"Anim' Nature — Colonie été", downloaded_at: nowISO() }
  );

  // --- Write all
  await writeJson(OFFERS_JSON, offers);
  await writeJson(CVS_JSON, cvs);
  await writeJson(APPLICATIONS_JSON, apps);
  await writeJson(CV_DOWNLOADS_JSON, downloads);
  await writeJson(CVS_INDEX_JSON, cvIndex);
  await writeJson(WHO_DL_JSON, legacy);
  await writeJson(PURCHASES_JSON, purchases);

  console.log(`Seed OK:
  - offers: ${offers.length}
  - cvs: ${cvs.length}
  - applications: ${apps.length}
  - downloads logs: ${downloads.length}
  - cv index: ${Object.keys(cvIndex).length}
  Files at: ${DATA_DIR}
  Dummy assets at: ${FILES_DIR}`);
}

main().catch(e=>{ console.error(e); process.exit(1); });
