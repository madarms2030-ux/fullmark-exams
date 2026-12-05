import {logged,login,signup,resend,logout,rpc,publicRpc,requestRecovery,exchange,changePassword} from './api.js?v=grade9-1';
import {openExam,abandon,isActive,flushBeforeLogout,guestState,importGuest} from './quiz.js?v=grade9-1';
import {$,html,fmt,titles,num,show,status,modal,explain} from './ui.js?v=grade9-1';
import {dashboard} from './admin.js?v=grade9-1';
const admin=document.body.dataset.admin==='true',params=new URL(location.href).searchParams;
const uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s||'')?s:'';
const channel=s=>['telegram','whatsapp','copy','native','google','instagram','website','tiktok','social','email','campaign','referral','organic'].includes(s)?s:'direct';
const initLink={ref:uuid(params.get('ref')),share:uuid(params.get('share')),source:channel(params.get('utm_source')),channel:channel(params.get('utm_medium'))};
if(initLink.ref||params.has('utm_source'))sessionStorage.setItem('fullmark.link',JSON.stringify(initLink));
const link=JSON.parse(sessionStorage.getItem('fullmark.link')||JSON.stringify(initLink));
let home=null,retention=null,wanted=Number(params.get('model'))||0,screen='',lastUnlocked=0;
let enrollment=null;
let catalog=[],selected=params.get('subject')||'english-grade9-term1';
const subject=()=>catalog.find(s=>s.id===selected)||catalog[0];
const isEnglish=id=>id==='english-grade9-term1';
const shareText='تبي تعرف مستواك قبل الاختبار المركزي؟ جرّب اختبار فل مارك المجاني للإنجليزي ثالث متوسط، ويطلع لك مستواك والمهارات اللي تحتاج تراجعها. ادخل من الرابط وابدأ التحدي!';
const productUrl='https://mo3lem.com/ملزمة-إنجليزي-ثالث-متوسط-ف1-1448-الاختبارات-المركزية/p1649801778';
const callbacks={next:()=>choose(subject().slots[1].model).catch(error),home:()=>start(false).catch(error),completed:()=>refreshHome().catch(()=>{}),source:link.source,product:model=>{if(!isEnglish(subject()?.id))return null;const u=new URL(productUrl);u.search=new URLSearchParams({utm_source:'fullmark_exams',utm_medium:'diagnostic',utm_campaign:'english_grade9_term1',utm_content:'model_'+model+'_result',utm_term:link.source});return u.href}};
function error(e){status(explain(e))}
const safe=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(error);
async function refreshHome(){if(logged())home=await rpc('home');else home=null;$('account').textContent=logged()?'حسابي':'دخول'}
async function start(useWanted=true){
 await abandon();
 if(!navigator.onLine&&home?.registered&&!admin){landing();status('أنت دون اتصال. ستتمكن من فتح نماذج الحساب بعد عودة الإنترنت.');return}
 await Promise.all([refreshHome(),admin||catalog.length?null:publicRpc('catalog').then(items=>{catalog=items;const direct=items.find(s=>s.slots.some(x=>x.model===wanted));selected=(direct||subject()).id})]);
 if(admin){if(!logged())return auth('login');if(!home?.admin){screen='denied';show('<section class="panel"><h1>الدخول مقيّد</h1><p>هذه اللوحة للمسؤول المفوّض. يمكنك تبديل الحساب من زر «حسابي».</p></section>');return}screen='admin';return dashboard()}
 if(logged()&&!home?.registered){
  if(enrollment){
   home=await rpc('register',{grade:'9',consent:true,...enrollment.profile,...link});
   enrollment=null;
  }else return profile();
 }
 landing();if(useWanted&&wanted){const model=wanted;wanted=0;await choose(model)}
}
function landing(){
 screen='home';
 const sub=subject(),registered=Boolean(home?.registered),level=home?.unlocked||1;
 const conditions=['','مجاني من أول زيارة','يفتح عند التسجيل','يفتح بعد تسجيل صديق من دعوتك','يفتح بعد تسجيل صديقين من دعوتك','يفتح بعد تسجيل ثلاثة أصدقاء من دعوتك'];
 const cards=sub.slots.map(({model,position,ready})=>{
  const state=home?.models?.[model]||(!registered&&position===1?guestState(model):null);
  const complete=state==='complete',started=state==='started',open=ready&&(position<=level||complete);
  const badge=!ready?'قريبًا':complete?'مكتمل':started?'قيد الحل':open?'متاح':'مقفل';
  const action=complete?'مراجعة النتيجة':started?'استكمال الاختبار':open?'ابدأ النموذج':position===2?'سجّل لفتح النموذج':'كيف أفتحه؟';
  return '<article class="card '+(open?'free ':'')+(lastUnlocked&&position>lastUnlocked&&position<=level&&ready?'unlock':'')+'"><span class="pill">'+badge+'</span><h3>'+titles[position]+'</h3><p>'+conditions[position]+'</p>'+(ready?'<button class="'+(open?'':'subtle')+'" data-model="'+model+'">'+action+'</button>':'')+'</article>';
 }).join('');
 const available=sub.slots.filter(s=>s.ready),first=sub.slots[0],cert=available.length>0&&available.every(s=>home?.models?.[s.model]==='complete');
 const buttons=catalog.map(s=>'<button class="subject-choice" data-subject="'+html(s.id)+'" aria-pressed="'+(selected===s.id)+'">'+html(s.title)+'</button>').join('');
 const cover=isEnglish(selected)?'<div class="cover-stage"><img src="assets/english-cover.webp" alt="غلاف ملحق الاختبارات المركزية للإنجليزي"></div>':'';
 show('<section class="hero '+(cover?'':'no-cover')+'"><div class="hero-copy"><span class="eyebrow">ثالث متوسط · الفصل الدراسي الأول</span><h1>'+(registered&&home.name?'أهلًا '+html(home.name)+'،<br>':'')+'اختبارات فل مارك</h1><p>ابدأ بالنموذج المجاني واعرف أيّ المهارات تحتاج تراجعها قبل الاختبار المركزي.</p>'+(first.ready?'<button id="primary" class="gold">'+(registered?'انتقل إلى نماذجي':guestState(first.model)==='complete'?'عرض نتيجتي المجانية':guestState(first.model)==='started'?'واصل الاختبار المجاني':'ابدأ الاختبار المجاني')+' ←</button>':'')+'</div>'+cover+'</section><section class="section" id="models"><h2>اختر المادة</h2><div class="row subjects">'+buttons+'</div><h2>نماذج '+html(sub.title)+'</h2><div class="grid">'+cards+'</div></section>'+
 (registered?'<section class="panel" id="sharebox"><h2>دعواتي</h2><p>الأصدقاء المسجّلون من دعوتك <b>'+fmt(home.count)+'</b>. '+(level>=5?'استحققت النماذج الخمسة في كل مادة عند نشرها.':'تسجيل صديق جديد يفتح '+titles[level+1]+' في كل مادة عند نشره.')+'</p><div class="row">'+[['whatsapp','واتساب'],['telegram','تليجرام'],['copy','نسخ رابط الدعوة'],['native','مشاركة من الهاتف']].map(([k,t])=>'<button class="subtle" data-channel="'+k+'">'+t+'</button>').join('')+'</div></section>':'')+
 (cert?'<section class="certificate"><span class="eyebrow">FULL MARK · معلم دوت كوم</span><h2>شهادة إتمام</h2><h2>'+html(home.name||'طالب فل مارك')+'</h2><p>'+html(home.school)+'</p><p>أتمّ '+fmt(available.length)+' نماذج تشخيصية في '+html(sub.title)+' للثالث المتوسط.</p><button id="cert">طباعة الشهادة</button></section>':''));
 if(registered&&guestState(first.model)==='complete'&&!home.models?.[first.model]){
  const card=document.querySelector('[data-model="'+first.model+'"]')?.parentElement;
  if(card){const button=document.createElement('button');button.className='subtle';button.textContent='حفظ نتيجتي المجانية في حسابي';card.append(button);
   button.onclick=safe(async()=>{button.disabled=true;try{await importGuest(first.model);await start(false)}finally{button.disabled=false}})}
 }
 if(lastUnlocked&&level>lastUnlocked)status('مبروك! استحققت نموذجًا جديدًا في كل مادة.');lastUnlocked=registered?level:0;
 if($('primary'))$('primary').onclick=safe(()=>registered?$('models').scrollIntoView():choose(first.model));
 document.querySelectorAll('[data-subject]').forEach(b=>b.onclick=()=>{selected=b.dataset.subject;const url=new URL(location.href);url.searchParams.set('subject',selected);url.searchParams.delete('model');history.replaceState({},'',url);landing();$('models').scrollIntoView()});
 document.querySelectorAll('[data-model]').forEach(b=>b.onclick=safe(()=>choose(Number(b.dataset.model))));
 document.querySelectorAll('[data-channel]').forEach(b=>b.onclick=safe(()=>share(b.dataset.channel)));
 if($('cert'))$('cert').onclick=()=>{document.body.classList.add('print-cert');window.print();document.body.classList.remove('print-cert')};
}
async function choose(model){
 const sub=subject(),slot=sub.slots.find(s=>s.model===model);
 if(!slot?.ready){status('هذا النموذج قيد الإعداد.');return}
 if(slot.position===2&&!logged()){wanted=model;return auth('signup')}
 if(slot.position>(home?.unlocked||1)&&home?.models?.[model]!=='complete'){
  modal('<h2>'+titles[slot.position]+'</h2><p>يفتح هذا النموذج بعد تسجيل '+fmt(slot.position-2)+' من الأصدقاء الجدد من رابط دعوتك. الدعوة تُحتسب في كل المواد.</p>');return;
 }
 if(logged()&&!home?.registered)return profile();
 screen='quiz';await openExam(home?.student,model,callbacks,sub.id);
}
async function share(ch){
 const popup=['whatsapp','telegram'].includes(ch)?window.open('about:blank','_blank'):null;
 if(popup)popup.opener=null;
 try{
  const target=subject().slots[Math.min(5,home.unlocked+1)-1];
  const ev=await rpc('share',{channel:ch,model:target.model,source:link.source});
  const u=new URL('./',location.href);u.search=new URLSearchParams({subject:selected,ref:home.code,share:ev.id,utm_source:ch,utm_medium:'referral',utm_campaign:selected.replaceAll('-','_'),utm_content:'model_'+target.position+'_invite'});
  const message=isEnglish(selected)?shareText:shareText.replace('للإنجليزي','لمادة '+subject().title);
  const t=message+'\n'+u.href;
  if(ch==='whatsapp'||ch==='telegram'){
   const dest=ch==='whatsapp'?'https://wa.me/?text='+encodeURIComponent(t):'https://t.me/share/url?url='+encodeURIComponent(u.href)+'&text='+encodeURIComponent(message);
   if(popup)popup.location.href=dest;else location.href=dest;
  }else if(ch==='native'&&navigator.share){try{await navigator.share({title:'تحدي فل مارك',text:message,url:u.href})}catch(e){if(e.name!=='AbortError')copyFallback(u.href)}}
  else{try{await navigator.clipboard.writeText(u.href);status('نُسخ رابط الدعوة.')}catch{copyFallback(u.href)}}
 }catch(e){popup?.close();throw e}
}
function copyFallback(value){modal('<h2>رابط دعوتك</h2><input id="copyLink" dir="ltr" readonly aria-label="رابط الدعوة">');$('copyLink').value=value;$('copyLink').select()}
function auth(mode){
 screen='auth';const creating=mode==='signup',recover=mode==='recover';
 show('<section class="panel"><span class="eyebrow">'+(admin?'إدارة فل مارك':'حساب ولي الأمر')+'</span><h1>'+(creating?'إنشاء حساب':recover?'استعادة كلمة المرور':'تسجيل الدخول')+'</h1><p>'+(creating?'استخدم بريد ولي الأمر لفتح النموذج الثاني وحفظ التقدم.':recover?'استخدم البريد المرتبط بالحساب. افتح رابط الاستعادة في المتصفح الذي تبدأ منه الآن.':'ادخل بنفس بريدك لاستعادة النماذج والنتائج من أي جهاز.')+'</p><form id="authForm" class="form"><label>بريد ولي الأمر<input dir="ltr" id="mail" type="email" autocomplete="email" required maxlength="254"></label>'+(!recover?'<label>كلمة المرور<input id="password" dir="ltr" type="password" autocomplete="'+(creating?'new-password':'current-password')+'" '+(creating?'minlength="10"':'')+' required></label>'+(creating?'<small>١٠ أحرف على الأقل.</small>':''):'')+''+(creating?'<label class="check"><input id="signupConsent" type="checkbox" required>أنا ولي الأمر وأوافق على إنشاء الحساب وحفظ تقدّم الطالب. <button type="button" class="textbtn" id="signupPolicy">الخصوصية</button></label>':'')+'<div class="row"><button id="submitAuth">'+(creating?'إرسال رسالة التحقق':recover?'إرسال رابط الاستعادة':'دخول')+'</button><button type="button" id="switch" class="subtle">'+(creating||recover?'لدي حساب':'إنشاء حساب')+'</button></div></form><div class="row">'+(mode==='login'?'<button class="textbtn" id="forgot">نسيت كلمة المرور</button><button class="textbtn" id="resend">إعادة إرسال التحقق</button>':'')+'<button class="textbtn" id="home">العودة للنماذج</button></div></section>');
 if(creating){
  const notice=document.createElement('p');
  notice.className='notice';
  notice.textContent='التسجيل العام ينتظر تفعيل بريد التحقق. إذا كان لديك حساب موثّق فاختر «لدي حساب». الاختبار الأول وتقريره متاحان للجميع.';
  $('authForm').before(notice);
 }
 if($('signupPolicy')){
  $('signupPolicy').onclick=privacy;
  $('signupConsent').closest('label').insertAdjacentHTML('beforebegin','<details><summary>تخصيص التقرير والتواصل (اختياري)</summary><label>اسم الطالب الأول<input id="firstName" maxlength="80"></label><label>المدرسة<input id="schoolName" minlength="2" maxlength="150"></label><label>جوال ولي الأمر<input id="guardianPhone" type="tel" maxlength="18" dir="ltr"></label><label class="check"><input type="checkbox" id="offers">أرغب في تلقي عروض معلم دوت كوم</label></details>');
 }
 $('home').onclick=()=>admin?location.assign('./'):landing();$('switch').onclick=()=>auth(creating||recover?'login':'signup');
 if($('forgot'))$('forgot').onclick=()=>auth('recover');
 if($('resend'))$('resend').onclick=safe(async()=>{if(!$('mail').reportValidity())return;await resend($('mail').value.trim());status('راجع بريدك لإكمال التحقق.')});
 $('authForm').onsubmit=async e=>{e.preventDefault();const button=$('submitAuth');button.disabled=true;const mail=$('mail').value.trim();
 try{
  if(recover){const bytes=crypto.getRandomValues(new Uint8Array(40));const v=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');sessionStorage.setItem('fullmark.recover',v);await requestRecovery(mail,challenge);status('راجع بريدك. افتح رابط الاستعادة في هذا المتصفح.')}
  else if(creating){
   const pass=$('password').value;
   const profile={name:$('firstName').value.trim(),school:$('schoolName').value.trim(),phone:$('guardianPhone').value.trim(),marketing:$('offers').checked};
   await signup(mail,pass);enrollment={mail:mail.toLowerCase(),profile};
   if(logged()){await start();return}
   show('<section class="panel"><h1>أكّد بريدك لفتح النموذج الثاني</h1><p>افتح رسالة التحقق ثم ارجع إلى هذا التبويب. سنكمل تسجيلك بنفس البيانات.</p><button id="verified">أكّدت بريدي، متابعة</button> <button id="another" class="subtle">استخدام حساب آخر</button></section>');
   $('verified').onclick=safe(async()=>{const b=$('verified');b.disabled=true;try{await login(mail,pass);await start()}finally{b.disabled=false}});
   $('another').onclick=()=>{enrollment=null;auth('login')};
  }
  else{if(enrollment?.mail!==mail.toLowerCase())enrollment=null;await login(mail,$('password').value);await start()}
 }catch(err){error(err)}finally{button.disabled=false}};
}
function profile(){
 screen='profile';show('<section class="panel"><h1>تفعيل التدريب</h1><form id="profile" class="form"><p>سيفتح النموذج الثاني في كل مادة، وتُحفظ النتائج على حسابك.</p><label class="check"><input name="consent" type="checkbox" required>أنا ولي الأمر وأوافق على حفظ تقدّم الطالب ونتائجه وفق إشعار الخصوصية.</label><button type="button" class="textbtn" id="policy">إشعار الخصوصية</button><details><summary>تخصيص التقرير (اختياري)</summary><label>اسم الطالب الأول<input name="name" maxlength="80" autocomplete="off"></label><label>المدرسة<input name="school" minlength="2" maxlength="150"></label><label>جوال ولي الأمر<input name="phone" dir="ltr" inputmode="tel" autocomplete="tel" maxlength="18" placeholder="05xxxxxxxx"></label></details><label class="check"><input name="marketing" type="checkbox">أرغب في تلقي عروض معلم دوت كوم (اختياري).</label><button>تفعيل وبدء التدريب</button></form></section>');
 $('policy').onclick=privacy;$('profile').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const f=new FormData(e.target);home=await rpc('register',{...Object.fromEntries(f),grade:'9',consent:f.has('consent'),marketing:f.has('marketing'),...link});await start()}catch(err){error(err)}finally{btn.disabled=false}};
}
function privacy(){modal('<h2>خصوصية الطالب وولي الأمر</h2><p>تدير معلم دوت كوم منصة فل مارك. نستخدم بريد ولي الأمر للتحقق واستعادة الحساب، ويمكنك إضافة الاسم والمدرسة لتخصيص التقرير والجوال للمساعدة في الحد من تكرار الدعوات. بيانات التخصيص اختيارية. عند حل الاختبار المجاني كضيف تبقى الإجابات والنتيجة داخل هذا التبويب. يُسجّل النظام الإجابات والدرجات والتقدم وموافقة ولي الأمر.</p><p>تُحفظ البيانات في خدمة Supabase، وتستضيف GitHub Pages الواجهة. نحتفظ بمؤشرات استخدام محدودة للمشاركة والزيارات والشراء، وبقيم مشتقة للحد من احتساب نفس الأسرة أكثر من مرة. لا تتضمن روابط التتبع بيانات التواصل.</p><p>تُحذف بيانات التدريب بعد '+(retention?fmt(retention)+' يومًا من عدم النشاط':'انقضاء مدة الاحتفاظ المحددة في الإدارة')+'. تبقى هوية الدخول المشتركة لدى مزوّد الحساب منفصلة عن ملف الطالب. الموافقة التسويقية اختيارية ويمكن سحبها من «حسابي».</p><p>لطلب الاطلاع أو التصحيح أو الحذف أو مراجعة الولاية، تواصل مع معلم دوت كوم من <a href="https://mo3lem.com" target="_blank" rel="noopener noreferrer">صفحة المتجر</a>. قد نطلب التحقق من صفة مقدّم الطلب.</p>')}
$('privacy').onclick=privacy;$('close').onclick=()=>$('modal').close();
$('account').onclick=()=>{if(!logged()){auth('login');return}
 modal('<h2>حساب ولي الأمر</h2>'+(home?.registered?'<label class="check"><input id="mkt" type="checkbox" '+(home.marketing?'checked':'')+'>استقبال العروض التسويقية</label>':'')+'<button id="out" class="subtle">تسجيل الخروج من هذا الجهاز</button>');
 if($('mkt'))$('mkt').onchange=async e=>{try{await rpc('consent',{marketing:e.target.checked});home.marketing=e.target.checked}catch(err){e.target.checked=!e.target.checked;error(err)}};
 $('out').onclick=safe(async()=>{try{await flushBeforeLogout()}catch{$('modal').close();status('احتفظ بهذا التبويب حتى تعود الشبكة ويُحفظ آخر تعديل قبل تسجيل الخروج.');return}await abandon();await logout();home=null;lastUnlocked=0;$('modal').close();await start(false)});
};
document.querySelector('nav a')?.addEventListener('click',e=>{if(admin)return;e.preventDefault();start(false).then(()=>$('models')?.scrollIntoView()).catch(error)});
async function init(){
 if(params.has('code')&&sessionStorage.getItem('fullmark.recover')){
  const code=params.get('code');history.replaceState({},'',location.pathname);
  await exchange(code,sessionStorage.getItem('fullmark.recover'));sessionStorage.removeItem('fullmark.recover');
  show('<section class="panel"><h1>كلمة مرور جديدة</h1><form id="reset" class="form"><label>كلمة المرور<input name="pass" type="password" minlength="10" required autocomplete="new-password"></label><button>حفظ</button></form></section>');
  $('reset').onsubmit=async e=>{e.preventDefault();try{await changePassword(new FormData(e.target).get('pass'));await start()}catch(err){error(err)}};return;
 }
 if(!admin&&!sessionStorage.getItem('fullmark.visit')){const id=crypto.randomUUID();sessionStorage.setItem('fullmark.visit',id);publicRpc('visit',id,link.source).catch(()=>{})}
 if(!admin)publicRpc('retention').catch(()=>{});
 publicRpc('policy').then(p=>retention=p.days).catch(()=>{});
 await start();
}
async function poll(){if(screen!=='home'||!logged()||document.hidden)return;try{const next=await rpc('home');if(screen==='home'&&(next.unlocked!==home?.unlocked||next.count!==home?.count||JSON.stringify(next.models)!==JSON.stringify(home?.models))){home=next;landing()}}catch{}}
setInterval(poll,20000);window.addEventListener('focus',poll);
init().catch(e=>{if(!isActive()){if(admin)auth('login');else if(catalog.length)landing();else show('<section class="panel"><h1>تعذّر تحميل المواد</h1><p>تحقّق من الاتصال وأعد تحميل الصفحة.</p><button id="retry">إعادة المحاولة</button></section>')}if($('retry'))$('retry').onclick=()=>location.reload();error(e)});
