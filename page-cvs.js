/* ===================== page-cvs ===================== */
document.addEventListener('DOMContentLoaded', ()=>{
  const { $, on, debounce, fetchJSON, toast } = window.JA;
  const form = $('#cv-search-form') || $('#search-cvs-form') || $('form[data-page="cvs"]');
  const input = $('#cv-q') || $('#search-cvs') || $('input[type="search"]');
  const grid = $('#cv-results') || $('#results-grid');

  const ENDPOINT_SEARCH_CV = '/public/cvs/search'; // TODO: remplace par ton endpoint réel

  async function runSearch(){
    if(!grid || !input) return;
    grid.setAttribute('aria-busy','true');
    try{
      const q = (input.value||'').trim();
      // adapte les paramètres envoyés selon ton API
      const data = await fetchJSON(`${ENDPOINT_SEARCH_CV}?q=${encodeURIComponent(q)}`);
      renderList(data);
    }catch(e){ console.error(e); toast('Recherche impossible'); }
    finally{ grid.removeAttribute('aria-busy'); }
  }

  function renderList(data){
    if(!grid) return;
    const items = Array.isArray(data?.items) ? data.items : [];
    if(!items.length){
      grid.innerHTML = `<div class="panel">Aucun CV pour cette recherche.</div>`;
      return;
    }
    grid.innerHTML = items.map(renderCard).join('');
  }

  function renderCard(cv){
    // Ajuste les propriétés selon ta réponse API
    const name = cv.name||cv.fullname||'Candidat·e';
    const age = cv.age ? ` — ${cv.age} ans` : '';
    const ville = cv.city ? `<div class="dim2">${cv.city}</div>` : '';
    const photo = cv.photo_url ? `<img src="${cv.photo_url}" alt="" loading="lazy">` : '';
    return `
      <div class="card">
        <div class="photo">${photo}</div>
        <div class="pad">
          <div class="title">${name}${age}</div>
          ${ville}
          <div class="line"></div>
          <button class="btn small" data-action="check">Voir le CV</button>
        </div>
      </div>
    `;
  }

  if(form){
    on(form, 'submit', (e)=>{ e.preventDefault(); runSearch(); });
  }
  if(input){
    on(input, 'input', debounce(runSearch, 350));
  }

  // recherche initiale
  runSearch();
});
