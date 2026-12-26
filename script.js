const hamb=document.getElementById('hamb'),nav=document.getElementById('nav');
if(hamb&&nav)hamb.addEventListener('click',()=>nav.classList.toggle('open'));
const y=document.getElementById('year');if(y)y.textContent=new Date().getFullYear();
const waNumber='212722472640';
document.querySelectorAll('.whatsapp-form').forEach(form=>form.addEventListener('submit',event=>{
  event.preventDefault();
  if(!form.reportValidity())return;
  const data=new FormData(form),kind=form.dataset.kind;
  const labels={student:'الاسم',class:'القسم',title:'عنوان الاقتراح',message:'التفاصيل',category:'نوع الشكاية',name:'الاسم'};
  let message='السلام عليكم، أريد التواصل مع مجلس التلاميذ — UDE.\\n';
  message+='نوع الرسالة: '+kind+'\\n';
  for(const [key,value] of data.entries()){
    if(String(value).trim())message+=(labels[key]||key)+': '+value+'\\n';
  }
  message+='\\nمرسل عبر موقع UDE — الثانوية التأهيلية سيدي داود.';
  const url='https://wa.me/'+waNumber+'?text='+encodeURIComponent(message);
  window.open(url,'_blank','noopener,noreferrer');
}));
