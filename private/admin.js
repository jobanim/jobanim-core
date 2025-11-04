/* ===================== admin ===================== */
document.addEventListener('DOMContentLoaded', ()=>{
  const { $, on, fetchJSON, toast } = window.JA;
  const pingBtn = $('#admin-ping');
  const statsBtn = $('#admin-stats');
  const out = $('#admin-out');

  async function ping(){
    try{
      const res = await fetchJSON('/admin/ping'); // TODO: crée cet endpoint si besoin
      out.textContent = typeof res === 'string' ? res : JSON.stringify(res,null,2);
      toast('Ping OK');
    }catch(e){ console.error(e); toast('Ping KO'); }
  }

  async function stats(){
    try{
      const res = await fetchJSON('/admin/stats'); // TODO: adapte
      out.textContent = JSON.stringify(res,null,2);
      toast('Stats OK');
    }catch(e){ console.error(e); toast('Stats KO'); }
  }

  on(pingBtn, 'click', ping);
  on(statsBtn, 'click', stats);
});
