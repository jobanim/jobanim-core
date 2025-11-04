/* ===================== Jobanim — ja-core.js ===================== */
/* Helpers DOM */
const $ = (sel, root=document) => root.querySelector(sel);
const $$ = (sel, root=document) => Array.from(root.querySelectorAll(sel));
const on = (el, ev, fn, opts) => el && el.addEventListener(ev, fn, opts);

/* Debounce */
const debounce = (fn, wait=300) => {
  let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
};

/* Toast */
function toast(msg, ms=2000){
  let t = $('#ja-toast');
  if(!t){
    t = document.createElement('div');
    t.id = 'ja-toast';
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.style.display = 'block';
  setTimeout(()=>{ t.style.display='none'; }, ms);
}

/* Fetch JSON simple (GET/POST) */
async function fetchJSON(url, opts={}) {
  const headers = Object.assign({'Content-Type':'application/json'}, opts.headers||{});
  const res = await fetch(url, Object.assign({}, opts, {headers}));
  if(!res.ok){
    const txt = await res.text().catch(()=> '');
    throw new Error(`HTTP ${res.status} – ${txt||res.statusText}`);
  }
  // essaie JSON, sinon texte
  const ct = res.headers.get('content-type')||'';
  return ct.includes('application/json') ? res.json() : res.text();
}

/* Form -> JSON */
function formToJSON(form){
  const data = new FormData(form);
  const obj = {};
  for (const [k,v] of data.entries()){
    if (obj[k] !== undefined){
      if (!Array.isArray(obj[k])) obj[k] = [obj[k]];
      obj[k].push(v);
    } else obj[k] = v;
  }
  return obj;
}

/* Nav fixe : scroll padding dynamique */
function applyScrollPadding(){
  const nav = $('#site-nav');
  if(!nav) return;
  const h = nav.getBoundingClientRect().height;
  document.body.style.scrollPaddingTop = `${Math.round(h)}px`;
}

/* Active link (best effort) */
function setActiveNav(){
  const here = location.pathname.replace(/\/+$/,'') || '/';
  $$('#site-nav a').forEach(a=>{
    const href = a.getAttribute('href')||'';
    const clean = href.replace(/\/+$/,'') || '/';
    a.setAttribute('aria-current', (clean===here)?'page':'false');
  });
}

/* Auto-init global */
document.addEventListener('DOMContentLoaded', ()=>{
  applyScrollPadding();
  setActiveNav();
  // Recalcule si la nav change de taille
  let ro;
  const nav = $('#site-nav');
  if('ResizeObserver' in window && nav){
    ro = new ResizeObserver(debounce(applyScrollPadding, 50));
    ro.observe(nav);
  }
});

/* Expose minimal global */
window.JA = { $, $$, on, debounce, toast, fetchJSON, formToJSON, applyScrollPadding };
/* ===== Overrides page-cvs : barre fixe "Télécharger la sélection / Vider" ===== */
.sticky{
  position:fixed; left:0; right:0; bottom:0;
  background:#0c1222; border-top:1px solid var(--line);
  display:none;               /* JS passe en block quand sélection > 0 */
  z-index:9998;               /* au-dessus du contenu, sous d’éventuelles modales */
  padding-bottom:env(safe-area-inset-bottom); /* iOS notch friendly */
  box-shadow:0 -8px 24px rgba(0,0,0,.25);
}
.sticky-inner{
  max-width:1200px; margin:0 auto;
  padding:10px 12px;
  display:flex; gap:10px; align-items:center; justify-content:space-between; flex-wrap:wrap;
}
.sticky .btn{
  padding:10px 14px; border-radius:10px; border:1px solid var(--line);
  background:#1f2a44; color:#e5e7eb; font-weight:800; cursor:pointer;
}
.sticky .btn.primary{ background:#2563eb; border-color:#1d4ed8 }
.sticky .btn.success{ background:#22c55e; border-color:#16a34a; color:#0b0f19 }

/* Réserve de place pour éviter que la barre masque le contenu quand elle apparaît */
body.has-sticky-pad{ padding-bottom:72px } /* ajuste si ta barre est plus haute */
