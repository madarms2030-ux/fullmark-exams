import {rpc} from './api.js';
import {$,html,fmt,names,tips,titles,labels,show,status,explain,modal} from './ui.js';
let active=null,timer,debounce,pending,change=0,dirty=false,collision=false,navOpen=false;
export function isActive(){return !!active}
const cacheKey=()=> 'fullmark.draft.'+active.student+'.'+active.model;
function snapshot(){
 if(!active)return;
 try{sessionStorage.setItem(cacheKey(),JSON.stringify({revision:active.revision,draft:active.draft}))}catch{status('تعذّر الحفظ في المتصفح. أبقِ الصفحة مفتوحة حتى يعود الاتصال.')}
}
function mark(){change++;dirty=true;snapshot();clearTimeout(debounce);debounce=setTimeout(()=>save().catch(()=>{}),650);syncText()}
function syncText(){if($('sync'))$('sync').textContent=collision?'تعارض مع جهاز آخر':!navigator.onLine?'دون اتصال · محفوظ في هذه الجلسة':dirty?'بانتظار الحفظ على الحساب':'محفوظ على حسابك'}
function blank(){return {answers:Array(43).fill(null),essay:'',rubric:Array(4).fill(null),cursor:0}}
export async function flushBeforeLogout(){if(dirty)await save()}
export async function abandon(){clearTimeout(debounce);if(dirty)await save().catch(()=>{});clearInterval(timer);active=null;collision=false;dirty=false;change++}
export async function openExam(student,model,callbacks){
 await abandon();const data=await rpc('open',{model});
 if(data.result){report(data,callbacks);return}
 active={...data,student,cb:callbacks,draft:data.draft.answers?data.draft:blank()};dirty=false;collision=false;
 let cached;try{cached=JSON.parse(sessionStorage.getItem(cacheKey()))}catch{}
 if(cached){
  if(cached.revision===active.revision){active.draft=cached.draft;dirty=true}
  else if(JSON.stringify(cached.draft)!==JSON.stringify(active.draft)){collision=true;dirty=true}
  else sessionStorage.removeItem(cacheKey());
 }
 navOpen=false;draw();clearInterval(timer);timer=setInterval(clock,1000);
 if(collision)conflict();else if(dirty)save().catch(()=>{});
}
function conflict(){
 modal('<h2>يوجد حفظ أحدث على الحساب</h2><p>احتفظنا بنسخة هذا الجهاز مؤقتًا. يمكنك تنزيل إجاباتها قبل استئناف النسخة المحفوظة على الحساب.</p><button id="draftCopy">تنزيل إجاباتي من هذا الجهاز</button> <button id="serverCopy" class="subtle">استئناف نسخة الحساب</button>');
 $('draftCopy').onclick=()=>{const blob=new Blob([sessionStorage.getItem(cacheKey())||'{}'],{type:'application/json'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='fullmark-answers.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
 $('serverCopy').onclick=async()=>{const {student,model,cb}=active;sessionStorage.removeItem(cacheKey());dirty=false;collision=false;$('modal').close();try{await openExam(student,model,cb)}catch(e){status(explain(e))}};
}
async function save(){
 if(pending){await pending;return save()}
 if(!active||!dirty)return;
 if(collision){conflict();throw Error('FM_CONFLICT')}
 if(!navigator.onLine){syncText();throw Error('offline')}
 const current=active,at=change,body={model:current.model,revision:current.revision,draft:structuredClone(current.draft)};
 pending=rpc('save',body).then(r=>{
  if(current!==active)return;
  if(r.result){dirty=false;sessionStorage.removeItem(cacheKey());const cb=current.cb;clearInterval(timer);active=null;report(r,cb);return}
  current.revision=r.revision;dirty=at!==change;
  if(dirty)snapshot();else sessionStorage.removeItem(cacheKey());syncText();
 }).catch(e=>{if(current===active){if(String(e.message).includes('FM_CONFLICT')){collision=true;conflict()}else if($('sync'))$('sync').textContent='محفوظ في هذا التبويب · تعذّر الاتصال بالحساب'}throw e}).finally(()=>{pending=null});
 await pending;if(dirty&&active&&!collision)await save();
}
window.addEventListener('online',()=>{syncText();save().catch(()=>{})});window.addEventListener('offline',syncText);
window.addEventListener('beforeunload',e=>{if(dirty){snapshot();e.preventDefault();e.returnValue=''}});
function clock(){if(!$('clock')||!active)return;let elapsed=Math.max(0,Math.floor((Date.now()-Date.parse(active.started))/1000)),left=2700-elapsed;
 $('clock').textContent=left>=0?'الوقت المقترح المتبقي '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'انتهت المدة المقترحة · يمكنك إكمال التدريب'}
function draw(){
 const {model,draft:d,questions:q}=active,i=d.cursor,writing=i===43,filled=d.answers.filter(x=>x!==null).length+(d.essay.trim()?1:0);
 const item=q[i],choices=writing?'':item[3].map((o,j)=>'<label class="option"><input type="radio" name="answer" value="'+j+'" '+(d.answers[i]===j?'checked':'')+'>'+html(o)+'</label>').join('');
 show('<section class="panel"><div class="row between"><h2>'+titles[model]+'</h2><button id="leave" class="subtle">العودة للنماذج</button></div><div class="row between"><span id="clock"></span><small id="sync" aria-live="polite"></small></div><progress max="44" value="'+filled+'"></progress><div class="row between"><span>'+fmt(filled)+' من ٤٤ إجابة</span><button id="map" class="textbtn">دليل الأسئلة</button></div><div id="qnav" class="questionnav" '+(navOpen?'':'hidden')+'>'+Array.from({length:44},(_,j)=>'<button data-j="'+j+'" aria-label="السؤال '+(j+1)+'" class="'+(i===j?'current ':'')+((j===43?d.essay:d.answers[j]!==null)?'done':'')+'">'+fmt(j+1)+'</button>').join('')+'</div></section><section class="panel"><span class="eyebrow">'+(writing?'التعبير الكتابي · ٨ درجات':names[item[0]]+' · السؤال '+fmt(i+1)+' · '+fmt(item[4])+' درجة')+'</span>'+
 (writing?'<p class="en" lang="en">'+html(active.writing)+'</p><textarea id="essay" class="en" lang="en" dir="ltr" maxlength="4000" aria-label="إجابتك الكتابية">'+html(d.essay)+'</textarea><p id="words"></p><h3>تقييمي الذاتي الاسترشادي</h3><p>لكل معيار درجتان عند إتقانه، ودرجة عند تحققه جزئيًا، وصفر عند غيابه. يمكنك تقييمه مع معلمك.</p><div class="grid">'+labels.map((l,k)=>'<label>'+l+' <select data-r="'+k+'"><option value="">اختر</option>'+[0,1,2].map(n=>'<option '+(d.rubric[k]===n?'selected':'')+' value="'+n+'">'+fmt(n)+'</option>').join('')+'</select></label>').join('')+'</div>':
 (item[0]==='reading'?'<p class="passage en" lang="en">'+html(active.passage)+'</p>':'')+'<div class="en" lang="en" dir="ltr"><h2>'+html(item[2])+'</h2><div class="options">'+choices+'</div></div>')+
 '<div class="row between section"><button id="prev" class="subtle" '+(i===0?'disabled':'')+'>السابق</button>'+(writing?'<button id="finish" class="gold">مراجعة وتسليم</button>':'<button id="next">التالي</button>')+'</div></section>');
 clock();syncText();$('leave').onclick=()=>active.cb.home();$('map').onclick=()=>{navOpen=!navOpen;$('qnav').hidden=!navOpen};
 const go=j=>{d.cursor=j;mark();draw()};$('prev').onclick=()=>go(i-1);if($('next'))$('next').onclick=()=>go(i+1);
 document.querySelectorAll('[data-j]').forEach(b=>b.onclick=()=>go(Number(b.dataset.j)));
 document.querySelectorAll('input[name=answer]').forEach(r=>r.onchange=()=>{d.answers[i]=Number(r.value);mark();draw()});
 if(writing){
  const words=()=>{$('words').textContent=fmt((d.essay.trim().match(/\S+/g)||[]).length)+' كلمة'};
  words();$('essay').oninput=e=>{d.essay=e.target.value;words();mark()};
  document.querySelectorAll('[data-r]').forEach(el=>el.onchange=()=>{d.rubric[Number(el.dataset.r)]=el.value===''?null:Number(el.value);mark()});
  $('finish').onclick=()=>{if(d.rubric.some(v=>v===null)||(!d.essay.trim()&&d.rubric.some(x=>x>0))){status(explain(Error('FM_RUBRIC')));return}
   modal('<h2>تسليم '+titles[model]+'؟</h2><p>أجبت عن '+fmt(d.answers.filter(x=>x!==null).length)+' من ٤٣ فقرة موضوعية. يحصل السؤال المتروك على صفر، وتُحفظ النتيجة للمراجعة.</p><button id="confirmSubmit">تأكيد التسليم</button>');
   $('confirmSubmit').onclick=async e=>{const btn=e.currentTarget;btn.disabled=true;try{await save();if(!active)return;const r=await rpc('submit',{model,revision:active.revision,draft:d});const cb=active.cb;sessionStorage.removeItem(cacheKey());dirty=false;clearInterval(timer);active=null;$('modal').close();report(r,cb);cb.completed()}catch(err){if(!collision)$('modal').close();status(explain(err))}finally{btn.disabled=false}};
  };
 }
}
function report(r,cb){
 const scores=r.result.skills,wrong=new Set();r.questions.forEach((q,i)=>{if(r.draft.answers[i]!==r.key[i][0])wrong.add(q[1])});
 const weakest=Object.keys(scores).sort((a,b)=>scores[a][0]/scores[a][1]-scores[b][0]/scores[b][1])[0];
 show('<section class="panel"><span class="eyebrow">'+titles[r.model]+' · تقرير تشخيصي</span><h1>نتيجتك وخطة مراجعتك</h1><p class="score">'+fmt(r.result.total)+' / ٤٠</p><p>موضوعي '+fmt(r.result.total-scores.writing[0])+' من ٣٢، وتقييم ذاتي استرشادي للتعبير '+fmt(scores.writing[0])+' من ٨.</p></section><div class="grid">'+Object.entries(scores).map(([k,[v,m]])=>'<article class="card"><h3>'+names[k]+'</h3><b>'+fmt(v)+' / '+fmt(m)+'</b><progress max="'+m+'" value="'+v+'"></progress><p>'+(v===m?'أتقنت الفقرات المقاسة هنا.':tips[k])+'</p></article>').join('')+'</div><section class="panel"><h2>ماذا أراجع أولًا؟</h2><p>'+(wrong.size?'ابدأ بهذه المهارات: '+html([...wrong].join('، ')):scores.writing[0]<8?tips.writing:'أتقنت المهارات المقاسة. جرّب النموذج التالي لتختبر ثبات مستواك.')+'</p><details><summary>إجاباتي والتفسير لكل سؤال</summary>'+r.questions.map((q,i)=>{const [correct,why]=r.key[i],given=r.draft.answers[i];return '<article class="panel en" lang="en"><b>'+(i+1)+'. '+html(q[2])+'</b><p>Your answer: '+html(q[3][given]??'No answer')+'</p><p>Correct answer: '+html(q[3][correct])+'</p><p>'+html(why)+'</p></article>'}).join('')+'<h3>تعبيري الكتابي</h3><p class="en">'+html(r.draft.essay)+'</p></details><div class="row noprint"><button id="print">طباعة التقرير</button><button class="subtle" id="back">نماذجي وشهادتي</button></div></section><section class="panel noprint"><span class="eyebrow">ملزمة فل مارك · اللغة الإنجليزية لثالث متوسط</span><h2>واصل التدريب على '+names[weakest]+'</h2><p>شرح مبسط لكل درس، ونسخة محلولة تراجع بها إجاباتك، ونسخة غير محلولة للتدريب. تشمل اختبارات إضافية للوحدات وملحق الاختبارات المركزية السابقة واختبارات محاكية.</p><a id="buy" class="button gold" target="_blank" rel="noopener noreferrer">اطلب ملزمة الإنجليزي</a></section>');
 $('print').onclick=()=>window.print();$('back').onclick=cb.home;$('buy').href=cb.product(r.model);$('buy').onclick=()=>rpc('purchase',{model:r.model,channel:'result',source:cb.source}).catch(()=>{});
}
