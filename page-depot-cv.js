/* ===================== page-depot-cv ===================== */
document.addEventListener('DOMContentLoaded', ()=>{
  const { $, on, fetchJSON, toast } = window.JA;

  const inputPhoto = $('#cv-photo-file') || $('#photo-file');
  const inputPDF   = $('#cv-pdf-file')   || $('#pdf-file');
  const previewBox = $('.previewBox');
  const previewImg = $('.preview');
  const form       = $('#cv-save-form') || $('form[data-page="depot-cv"]');

  /* Preview photo locale */
  function showPreview(file){
    if(!file || !previewImg || !previewBox) return;
    const r = new FileReader();
    r.onload = () => {
      previewImg.src = r.result;
      previewImg.classList.add('visible');
      previewBox.classList.remove('empty');
    };
    r.readAsDataURL(file);
  }

  on(inputPhoto, 'change', ()=>{
    const f = inputPhoto.files?.[0];
    if(f) showPreview(f);
  });

  /* Upload photo */
  async function uploadPhoto(){
    if(!inputPhoto?.files?.length) return null;
    const fd = new FormData();
    fd.append('photo', inputPhoto.files[0]);
    const res = await fetch('/cv/upload-photo', { method:'POST', body: fd });
    if(!res.ok) throw new Error('Upload photo fail');
    return res.json();
  }

  /* Upload PDF */
  async function uploadPDF(){
    if(!inputPDF?.files?.length) return null;
    const fd = new FormData();
    fd.append('pdf', inputPDF.files[0]);
    const res = await fetch('/cv/upload-pdf', { method:'POST', body: fd });
    if(!res.ok) throw new Error('Upload PDF fail');
    return res.json();
  }

  /* Save meta CV */
  async function saveCV(meta){
    return fetchJSON('/cv/save', { method:'POST', body: JSON.stringify(meta) });
  }

  on(form, 'submit', async (e)=>{
    e.preventDefault();
    try{
      const meta = window.JA.formToJSON(form);
      const [ph, pdf] = await Promise.all([ uploadPhoto(), uploadPDF() ]);
      if(ph?.url)  meta.photo_url = ph.url;
      if(pdf?.url) meta.pdf_url   = pdf.url;
      await saveCV(meta);
      toast('CV enregistré');
    }catch(err){
      console.error(err);
      toast('Erreur lors de l’enregistrement');
    }
  });
});
