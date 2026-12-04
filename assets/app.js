import {logged,login,signup,resend,logout,rpc,publicRpc,requestRecovery,exchange,changePassword} from './api.js';
import {openExam,abandon,isActive,flushBeforeLogout} from './quiz.js';
import {$,html,fmt,titles,num,show,status,modal,explain} from './ui.js';
import {dashboard} from './admin.js';
const admin=document.body.dataset.admin==='true',params=new URL(location.href).searchParams;
const uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s||'')?s:'';
const channel=s=>['telegram','whatsapp','copy','native','google','instagram','website','tiktok','social','email','campaign','referral','organic'].includes(s)?s:'direct';
const initLink={ref:uuid(params.get('ref')),share:uuid(params.get('share')),source:channel(params.get('utm_source')),channel:channel(params.get('utm_medium'))};
if(initLink.ref||params.has('utm_source'))sessionStorage.setItem('fullmark.link',JSON.stringify(initLink));
const link=JSON.parse(sessionStorage.getItem('fullmark.link')||JSON.stringify(initLink));
let home=null,retention=null,wanted=[1,2,3].includes(Number(params.get('model')))?Number(params.get('model')):0,screen='',lastUnlocked=0;
const shareText='تبي تعرف مستواك قبل الاختبار المركزي؟ جرّب اختبار فل مارك المجاني للإنجليزي ثالث متوسط، ويطلع لك مستواك والمهارات اللي تحتاج تراجعها. ادخل من الرابط وابدأ التحدي!';
const productUrl='https://mo3lem.com/ملزمة-إنجليزي-ثالث-متوسط-ف1-1448-الاختبارات-المركزية/p1649801778';
const callbacks={home:()=>start(false).catch(error),completed:()=>refreshHome().catch(()=>{}),source:link.source,product:model=>{const u=new URL(productUrl);u.search=new URLSearchParams({utm_source:'fullmark_exams',utm_medium:'diagnostic',utm_campaign:'english_grade9_term1',utm_content:'model_'+model+'_result',utm_term:link.source});return u.href}};
function error(e){status(explain(e))}
const safe=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(error);
async function refreshHome(){if(logged())home=await rpc('home');else home=null;$('account').textContent=logged()?'حسابي':'دخول ولي الأمر'}
async function start(useWanted=true){
 await abandon();
 if(!navigator.onLine&&home?.registered&&!admin){landing();status('أنت دون اتصال. ستتمكن من فتح نماذج الحساب بعد عودة الإنترنت.');return}
 await refreshHome();
 if(admin){if(!logged())return auth('login');if(!home?.admin){screen='denied';show('<section class="panel"><h1>الدخول مقيّد</h1><p>هذه اللوحة للمسؤول المفوّض. يمكنك تبديل الحساب من زر «حسابي».</p></section>');return}screen='admin';return dashboard()}
 if(logged()&&!home?.registered)return profile();
 landing();if(useWanted&&wanted){const model=wanted;wanted=0;await choose(model)}
}
function landing(){
 screen='home';const registered=home?.registered,unlocked=home?.unlocked||1;
 const models=[1,2,3].map(m=>{const completed=home?.models?.[m]==='complete',open=m<=unlocked||completed,started=home?.models?.[m]==='started';
  return '<article class="card '+(open?'free':'')+' '+(lastUnlocked&&m>lastUnlocked&&m<=unlocked?'unlock':'')+'"><small>لغة إنجليزية · نموذج '+num(m)+'</small><h3>'+titles[m]+'</h3><span class="pill">'+(completed?'مكتمل':started?'قيد الحل':open?'متاح':'مقفل')+'</span><p>'+(completed?'تقريرك وإجاباتك محفوظة للمراجعة.':m===1?'ابدأ بقياس مهاراتك الخمس مجانًا.':open?'استحققت هذا النموذج بعد توثيق دعوتك.':'يفتح بعد '+(m===2?'تسجيل صديق واحد مؤهل.':'تسجيل صديقين مؤهلين.'))+'</p><button class="'+(open?'':'subtle')+'" data-model="'+m+'">'+(completed?'مراجعة النتيجة':started?'استكمال الاختبار':open?'ابدأ النموذج':'تفاصيل الفتح')+'</button></article>'}).join('');
 const cert=[1,2,3].every(i=>home?.models?.[i]==='complete');
 show('<section class="hero"><div class="hero-copy"><span class="eyebrow">اللغة الإنجليزية · ثالث متوسط · الفصل الأول</span><h1>'+(registered?'أهلًا '+html(home.name)+'،<br>واصل تحدّي فل مارك.':'اكتشف مستواك<br>قبل الاختبار المركزي.')+'</h1><p>حلّ اختبارًا تشخيصيًا واحصل على تقرير يحدّد المهارات التي أتقنتها وما تحتاج أن تراجعه.</p><button id="primary" class="gold">'+(registered?'انتقل إلى نماذجي':'ابدأ الاختبار المجاني')+' ←</button></div><div class="cover-stage"><img src="assets/english-cover.webp" alt="غلاف ملحق الاختبارات المركزية لسلسلة فل مارك"></div></section><div class="stats"><span><strong>٣</strong>نماذج تشخيصية</span><span><strong>٥</strong>مهارات</span><span><strong>٤٠</strong>درجة لكل نموذج</span><span><strong>٤٥</strong>دقيقة مقترحة</span></div><section class="section" id="models"><h2>نماذج الاختبار</h2><div class="grid">'+models+'</div></section>'+
 (registered?'<section class="panel" id="sharebox"><h2>دعواتي</h2><p>إحالاتك الموثقة <b>'+fmt(home.count)+'</b>. '+(unlocked>=3?'جميع النماذج متاحة.':'يتبقى تسجيل مؤهل واحد لفتح '+titles[unlocked+1]+'.')+'</p><p>تُحتسب الدعوة عند إكمال ولي أمر جديد التسجيل ببريد موثّق وبيانات مؤهلة.</p><div class="row">'+[['whatsapp','واتساب'],['telegram','تليجرام'],['copy','نسخ رابط الدعوة'],['native','مشاركة من الهاتف']].map(([k,t])=>'<button class="subtle" data-channel="'+k+'">'+t+'</button>').join('')+'</div></section>':'')+
 (cert?'<section class="certificate"><span class="eyebrow">FULL MARK · معلم دوت كوم</span><h2>شهادة إتمام</h2><h2>'+html(home.name)+'</h2><p>'+html(home.school)+'</p><p>أتمّ النماذج التشخيصية الثلاثة في اللغة الإنجليزية للصف الثالث المتوسط، الفصل الأول.</p><button id="cert">طباعة الشهادة</button></section>':''));
 if(lastUnlocked&&unlocked>lastUnlocked)status('مبروك! فُتح لك نموذج جديد.');lastUnlocked=registered?unlocked:0;
 $('primary').onclick=()=>registered?$('models').scrollIntoView():choose(1).catch(error);
 document.querySelectorAll('[data-model]').forEach(b=>b.onclick=safe(()=>choose(Number(b.dataset.model))));
 document.querySelectorAll('[data-channel]').forEach(b=>b.onclick=safe(()=>share(b.dataset.channel)));
 if($('cert'))$('cert').onclick=()=>{document.body.classList.add('print-cert');window.print();document.body.classList.remove('print-cert')};
}
async function choose(m){
 if(m>(home?.unlocked||1)&&home?.models?.[m]!=='complete'){modal('<h2>'+titles[m]+' مقفل</h2><p>أكمل '+(m===2?'دعوة مؤهلة واحدة':'دعوتين مؤهلتين')+' لفتح النموذج. يمكنك البدء بالنموذج الأول مجانًا.</p>');return}
 if(!logged()){wanted=m;return auth('signup')}if(!home?.registered)return profile();
 screen='quiz';await openExam(home.student,m,callbacks);
}
async function share(ch){
 const popup=['whatsapp','telegram'].includes(ch)?window.open('about:blank','_blank'):null;
 if(popup)popup.opener=null;
 try{
  const ev=await rpc('share',{channel:ch,model:Math.min(3,(home?.unlocked||1)+1),source:link.source});
  const u=new URL('./',location.href);u.search=new URLSearchParams({ref:home.code,share:ev.id,utm_source:ch,utm_medium:'referral',utm_campaign:'english_grade9_term1',utm_content:'model_'+Math.min(3,home.unlocked+1)+'_invite'});
  const t=shareText+'\n'+u.href;
  if(ch==='whatsapp'||ch==='telegram'){
   const dest=ch==='whatsapp'?'https://wa.me/?text='+encodeURIComponent(t):'https://t.me/share/url?url='+encodeURIComponent(u.href)+'&text='+encodeURIComponent(shareText);
   if(popup)popup.location.href=dest;else location.href=dest;
  }else if(ch==='native'&&navigator.share){try{await navigator.share({title:'تحدي فل مارك',text:shareText,url:u.href})}catch(e){if(e.name!=='AbortError')copyFallback(u.href)}}
  else{try{await navigator.clipboard.writeText(u.href);status('نُسخ رابط الدعوة.')}catch{copyFallback(u.href)}}
 }catch(e){popup?.close();throw e}
}
function copyFallback(value){modal('<h2>رابط دعوتك</h2><input id="copyLink" dir="ltr" readonly aria-label="رابط الدعوة">');$('copyLink').value=value;$('copyLink').select()}
function auth(mode){
 screen='auth';const creating=mode==='signup',recover=mode==='recover';
 show('<section class="panel"><span class="eyebrow">'+(admin?'إدارة فل مارك':'حساب ولي الأمر')+'</span><h1>'+(creating?'إنشاء حساب':recover?'استعادة كلمة المرور':'تسجيل الدخول')+'</h1><p>'+(creating?'ابدأ ببريد ولي الأمر. بعد تأكيده يمكنك تسجيل الطالب.':recover?'استخدم البريد المرتبط بالحساب. افتح رابط الاستعادة في المتصفح الذي تبدأ منه الآن.':'ادخل بنفس بريدك لاستعادة النماذج والنتائج من أي جهاز.')+'</p><form id="authForm" class="form"><label>بريد ولي الأمر<input dir="ltr" id="mail" type="email" autocomplete="email" required maxlength="254"></label>'+(!recover?'<label>كلمة المرور<input id="password" dir="ltr" type="password" autocomplete="'+(creating?'new-password':'current-password')+'" '+(creating?'minlength="10"':'')+' required></label>'+(creating?'<small>١٠ أحرف على الأقل.</small>':''):'')+'<div class="row"><button id="submitAuth">'+(creating?'إرسال رسالة التحقق':recover?'إرسال رابط الاستعادة':'دخول')+'</button><button type="button" id="switch" class="subtle">'+(creating||recover?'لدي حساب':'إنشاء حساب')+'</button></div></form><div class="row">'+(mode==='login'?'<button class="textbtn" id="forgot">نسيت كلمة المرور</button><button class="textbtn" id="resend">إعادة إرسال التحقق</button>':'')+'<button class="textbtn" id="home">العودة للنماذج</button></div></section>');
 $('home').onclick=()=>admin?location.assign('./'):landing();$('switch').onclick=()=>auth(creating||recover?'login':'signup');
 if($('forgot'))$('forgot').onclick=()=>auth('recover');
 if($('resend'))$('resend').onclick=safe(async()=>{if(!$('mail').reportValidity())return;await resend($('mail').value.trim());status('راجع بريدك لإكمال التحقق.')});
 $('authForm').onsubmit=async e=>{e.preventDefault();const button=$('submitAuth');button.disabled=true;const mail=$('mail').value.trim();
 try{
  if(recover){const bytes=crypto.getRandomValues(new Uint8Array(40));const v=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');sessionStorage.setItem('fullmark.recover',v);await requestRecovery(mail,challenge);status('راجع بريدك. افتح رابط الاستعادة في هذا المتصفح.')}
  else if(creating){await signup(mail,$('password').value);auth('login');$('mail').value=mail;status('افتح رسالة التحقق، ثم ارجع إلى هذه الصفحة وسجّل الدخول.')}
  else{await login(mail,$('password').value);await start()}
 }catch(err){error(err)}finally{button.disabled=false}};
}
function profile(){
 screen='profile';show('<section class="panel"><span class="eyebrow">بريد ولي الأمر موثّق</span><h1>تسجيل الطالب</h1><form id="profile" class="form"><label>اسم الطالب الأول<input name="name" maxlength="80" autocomplete="off" required></label><label>اسم المدرسة<input name="school" minlength="2" maxlength="150" required></label><label>الصف الدراسي<select name="grade"><option value="9">الثالث المتوسط</option></select></label><label>جوال ولي الأمر<input name="phone" dir="ltr" inputmode="tel" autocomplete="tel" maxlength="18" placeholder="05xxxxxxxx" required></label><p>تستخدم معلم دوت كوم هذه البيانات لحفظ النتائج وفتح النماذج بالإحالات واستعادة التقدم. <button type="button" class="textbtn" id="policy">إشعار الخصوصية</button></p><label class="check"><input name="consent" type="checkbox" required>أقرّ بأنني وليّ الطالب الشرعي، وأوافق على تسجيل بياناته وحفظ تقدّمه للأغراض الموضحة.</label><label class="check"><input name="marketing" type="checkbox">أرغب في تلقي عروض معلم دوت كوم على بيانات تواصلي (اختياري).</label><div><button>حفظ وبدء التدريب</button></div></form></section>');
 $('policy').onclick=privacy;$('profile').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const f=new FormData(e.target);home=await rpc('register',{...Object.fromEntries(f),consent:f.has('consent'),marketing:f.has('marketing'),...link});await start()}catch(err){error(err)}finally{btn.disabled=false}};
}
function privacy(){modal('<h2>خصوصية الطالب وولي الأمر</h2><p>تدير معلم دوت كوم منصة فل مارك. نستخدم بريد ولي الأمر للتحقق واستعادة الحساب، والاسم الأول والمدرسة والصف لتخصيص التقرير، والجوال للحد من تكرار الإحالات. يُسجّل النظام الإجابات والدرجات والتقدم وموافقة ولي الأمر.</p><p>تُحفظ البيانات في خدمة Supabase، وتستضيف GitHub Pages الواجهة. نحتفظ بمؤشرات استخدام محدودة للمشاركة والزيارات والشراء، وبقيم مشتقة للحد من احتساب نفس الأسرة أكثر من مرة. لا تتضمن روابط التتبع بيانات التواصل.</p><p>تُحذف بيانات التدريب بعد '+(retention?fmt(retention)+' يومًا من عدم النشاط':'انقضاء مدة الاحتفاظ المحددة في الإدارة')+'. تبقى هوية الدخول المشتركة لدى مزوّد الحساب منفصلة عن ملف الطالب. الموافقة التسويقية اختيارية ويمكن سحبها من «حسابي».</p><p>لطلب الاطلاع أو التصحيح أو الحذف أو مراجعة الولاية، تواصل مع معلم دوت كوم من <a href="https://mo3lem.com" target="_blank" rel="noopener noreferrer">صفحة المتجر</a>. قد نطلب التحقق من صفة مقدّم الطلب.</p>')}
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
init().catch(e=>{if(!isActive()){if(admin)auth('login');else landing()}error(e)});
