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

/* Consistent luminous icon system for every page */
(()=>{
 const icons=[
  ['من نحن','◎'],['أعضاء','♙'],['الأخبار','▤'],['المشاريع','✧'],
  ['الاقتراحات','✎'],['الشكايات','◇'],['غياب','◷'],['المواعيد','▦'],
  ['الإحصائيات','▥'],['اتصل','⌁'],['تنبيه','!'],['رسالتنا','◎'],
  ['رؤيتنا','◉'],['أهدافنا','✦']
 ];
 document.querySelectorAll('.card').forEach(card=>{
  let mini=card.querySelector('.mini');
  if(!mini){mini=document.createElement('span');mini.className='mini';card.prepend(mini);}
  const heading=card.querySelector('h3');
  const label=heading?heading.textContent.trim():'';
  const match=icons.find(([key])=>label.includes(key));
  mini.textContent=match?match[1]:'✧';
  mini.setAttribute('aria-hidden','true');
 });
})();

/* UDE Web Push — permission is requested only after the pupil clicks. */
(()=>{
 const API='https://5ude-notifications.ude2027.workers.dev';
 const VAPID='BLzWx95bpoEdiXpvbpos2eCBZKi2zl63PPHLaXo8scWeQrtorZ839AdBpLb1u56Kq-8n6ldYtkRGjqIgrAvrf9s';
 const firebaseConfig={
  apiKey:'AIzaSyBbcwU3rqd-1aNa488q5C1FU0vRlse4MNk',
  authDomain:'ude-notifications.firebaseapp.com',
  projectId:'ude-notifications',
  storageBucket:'ude-notifications.firebasestorage.app',
  messagingSenderId:'1046929009298',
  appId:'1:1046929009298:web:10a9f023fae07e7615544',
  measurementId:'G-TB5863H07T'
 };

 const button=document.createElement('button');
 button.type='button';
 button.textContent='🔔 تفعيل الإشعارات';
 button.setAttribute('aria-label','تفعيل إشعارات UDE');
 Object.assign(button.style,{
  position:'fixed',bottom:'18px',left:'18px',zIndex:'9999',
  border:'1px solid #00d9ff',borderRadius:'999px',
  padding:'12px 17px',background:'#0b2440',color:'#fff',
  font:'bold 13px Cairo,Arial,sans-serif',cursor:'pointer',
  boxShadow:'0 5px 22px #00d9ff35'
 });
 document.body.appendChild(button);

 const loadScript=(src)=>new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;
  document.head.appendChild(s);
 });

 button.addEventListener('click',async()=>{
  button.disabled=true;
  const original=button.textContent;
  button.textContent='جارٍ التفعيل...';
  try{
   if(!('serviceWorker' in navigator)||!('Notification' in window)){
    throw new Error('المتصفح لا يدعم الإشعارات.');
   }
   const permission=await Notification.requestPermission();
   if(permission!=='granted')throw new Error('لم يتم السماح بالإشعارات. فعّلها من إعدادات المتصفح.');

   await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
   await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

   if(!firebase.apps.length)firebase.initializeApp(firebaseConfig);
   const registration=await navigator.serviceWorker.register('/sd/firebase-messaging-sw.js',{scope:'/sd/'});
   const messaging=firebase.messaging();
   const token=await messaging.getToken({vapidKey:VAPID,serviceWorkerRegistration:registration});
   if(!token)throw new Error('لم يتم إنشاء رمز الاشتراك.');

   const result=await fetch(API+'/subscribe',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({token})
   });
   const data=await result.json();
   if(!result.ok||!data.success)throw new Error(data.error||'تعذر حفظ الاشتراك.');

   button.textContent='✓ الإشعارات مفعّلة';
   button.style.background='#145c45';
   messaging.onMessage(payload=>{
    const title=payload.notification?.title||'UDE — إشعار جديد';
    const body=payload.notification?.body||'لديك إعلان جديد.';
    if(document.visibilityState==='visible')alert(title+'\\n'+body);
   });
  }catch(error){
   alert(error.message||'وقع خطأ أثناء تفعيل الإشعارات.');
   button.textContent=original;
   button.disabled=false;
  }
 });
})();


/* Add the student voting page to every shared navigation bar. */
(()=>{
 const nav=document.getElementById('nav');
 if(!nav||nav.querySelector('a[href="polls.html"]'))return;
 const link=document.createElement('a');
 link.href='polls.html';
 link.textContent='التصويت';
 if(location.pathname.endsWith('/polls.html'))link.className='active';
 nav.appendChild(link);
})();


/* Count site visitors with a pseudonymous browser ID. */
(()=> {
  const API = 'https://5ude-notifications.ude2027.workers.dev';
  try {
    let visitorId = localStorage.getItem('ude_visitor_id');
    if (!visitorId) {
      visitorId = (crypto.randomUUID ? crypto.randomUUID() : 'ude-' + Date.now() + '-' + Math.random().toString(36).slice(2));
      localStorage.setItem('ude_visitor_id', visitorId);
    }
    fetch(API + '/visit', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({visitorId}),
      keepalive: true
    }).catch(()=>{});
  } catch (_) {}
})();
