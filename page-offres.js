/* ===================== page-offres ===================== */
document.addEventListener('DOMContentLoaded', ()=>{
  const { $, on, debounce, fetchJSON, toast } = window.JA;
  const form = $('#offers-search-form') || $('#search-offres-form') || $('form[data-page="offres"]');
  const input = $('#offers-q') || $('#search-offres') || $('input[type="search"]');
  const grid = $('#offers-results') || $('#results-grid');

  const ENDPOINT_SEARCH_OFFRE = '/public/offres/search'; // TODO: remplace par ton endpoint

  async function runSearch(){
    if(!grid || !input) return;
    grid.setAttribute('aria-busy','true');
    try{
      const q = (input.value||'').trim();
      const data = await fetchJSON(`${ENDPOINT_SEARCH_OFFRE}?q=${encodeURIComponent(q)}`);
      renderList(data);
    }catch(e){ console.error(e); toast('Recherche offres impossible'); }
    finally{ grid.removeAttribute('aria-busy'); }
  }

  function renderList(data){
    const items = Array.isArray(data?.items) ? data.items : [];
    if(!items.length){
      grid.innerHTML = `<div class="panel">Aucune offre trouvée.</div>`;
      return;
    }
    grid.innerHTML = items.map(renderCard).join('');
  }

  function renderCard(of){
    const titre = of.title||'Offre';
    const org = of.employer_name||of.organisme||'Structure';
    const ville = of.city? `<div class="dim2">${of.city}</div>` : '';
    const logo = of.logo_url? `<img src="${of.logo_url}" alt="" loading="lazy">` : '';
    return `
      <div class="card">
        <div class="logo-box">${logo}</div>
        <div class="pad">
          <div class="title">${titre}</div>
          <div class="muted">${org}</div>
          ${ville}
          <div class="line"></div>
          <button class="btn small" data-action="open-offer">Voir l'offre</button>
        </div>
      </div>
    `;
  }

  if(form){ on(form, 'submit', e=>{ e.preventDefault(); runSearch(); }); }
  if(input){ on(input, 'input', debounce(runSearch, 350)); }

  runSearch();
});
