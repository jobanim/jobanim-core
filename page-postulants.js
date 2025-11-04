/* ===================== page-postulants ===================== */
document.addEventListener('DOMContentLoaded', ()=>{
  const { $, fetchJSON, toast } = window.JA;
  const tbody = $('#postulants-body') || $('tbody[data-role="postulants"]');
  const ENDPOINT = '/offres/postulants'; // TODO: adapte

  async function load(){
    if(!tbody) return;
    try{
      const data = await fetchJSON(ENDPOINT);
      const rows = (data.items||[]).map(it=>`
        <tr>
          <td>${it.name||'—'}</td>
          <td>${it.email||'—'}</td>
          <td>${it.offer_title||'—'}</td>
          <td class="nowrap">${new Date(it.applied_at||Date.now()).toLocaleString()}</td>
        </tr>
      `).join('');
      tbody.innerHTML = rows || `<tr><td colspan="4">Aucun postulant</td></tr>`;
    }catch(e){ console.error(e); toast('Chargement impossible'); }
  }

  load();
});
