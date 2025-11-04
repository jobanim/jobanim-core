/* ===================== page-telechargements ===================== */
document.addEventListener('DOMContentLoaded', ()=>{
  const { $, on, fetchJSON, toast } = window.JA;
  const form = $('#dl-form') || $('form[data-page="telechargements"]');
  const emailInput = $('#dl-email') || $('input[type="email"]');
  const tbody = $('#dl-body') || $('tbody[data-role="downloads"]');

  async function load(email){
    if(!tbody || !email) return;
    try{
      const data = await fetchJSON(`/public/cv/who-downloaded?email=${encodeURIComponent(email)}`);
      const rows = (data.items||[]).map(it=>`
        <tr>
          <td>${it.employer_name||'—'}</td>
          <td>${it.offer_title||'—'}</td>
          <td class="nowrap">${new Date(it.downloaded_at||Date.now()).toLocaleString()}</td>
        </tr>
      `).join('');
      tbody.innerHTML = rows || `<tr><td colspan="3">Aucun téléchargement</td></tr>`;
    }catch(e){ console.error(e); toast('Lecture impossible'); }
  }

  on(form, 'submit', (e)=>{
    e.preventDefault();
    const email = (emailInput?.value||'').trim();
    if(!email) return toast('Entre ton email');
    load(email);
  });
});
