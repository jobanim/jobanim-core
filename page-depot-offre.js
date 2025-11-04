/* ===================== page-depot-offre ===================== */
document.addEventListener('DOMContentLoaded', ()=>{
  const { $, on, fetchJSON, toast, formToJSON } = window.JA;
  const form = $('#offer-form') || $('form[data-page="depot-offre"]');
  const ENDPOINT_SAVE_OFFER = '/offres/save'; // TODO: adapte à ton API

  on(form, 'submit', async (e)=>{
    e.preventDefault();
    try{
      const payload = formToJSON(form);
      await fetchJSON(ENDPOINT_SAVE_OFFER, { method:'POST', body: JSON.stringify(payload) });
      toast('Offre enregistrée');
    }catch(e){ console.error(e); toast('Erreur enregistrement offre'); }
  });
});
