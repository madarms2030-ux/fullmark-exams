export const $=id=>document.getElementById(id);
export const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt=n=>new Intl.NumberFormat('ar-SA',{maximumFractionDigits:2}).format(n);
export const names={reading:'فهم المقروء',grammar:'القواعد',vocab:'المفردات',spell:'الإملاء',writing:'التعبير الكتابي'};
export const tips={reading:'اقرأ الفقرة مرة للفكرة العامة، ثم ضع خطًا تحت الدليل لكل إجابة.',grammar:'اكتب مثالين من عندك لكل قاعدة أخطأت فيها، ثم حوّلهما إلى سؤال.',vocab:'اكتب الكلمات الصعبة في بطاقات، واستعمل كل كلمة في جملة.',spell:'غطِّ الكلمة، اكتبها من الذاكرة، ثم قارن الحروف.',writing:'راجع ترتيب أفكارك واربط الجمل، ثم اعرض الفقرة على معلمك.'};
export const titles=['','النموذج الأول','النموذج الثاني','النموذج الثالث','النموذج الرابع','النموذج الخامس'];
export const labels=['تغطية الأفكار','ترتيب الجمل وترابطها','القواعد والمفردات','الإملاء والترقيم'];
export const num=n=>fmt(n);
export function status(s){$('status').hidden=!s;$('status').textContent=s}
export function show(s){$('app').innerHTML=s;status('');window.scrollTo(0,0)}
export function modal(s){$('dialogBody').innerHTML=s;if(!$('modal').open)$('modal').showModal()}
export const messages={FM_UNPUBLISHED:'هذا النموذج قيد الإعداد.',FM_LOCKED:'هذا النموذج مقفل. راجع عدد الدعوات الموثقة من صفحة النماذج.',FM_DENIED:'هذا الحساب لا يملك صلاحية الإدارة.',FM_REGISTER:'أكمل تسجيل الطالب أولًا.',FM_VERIFY:'تحقّق من البريد قبل المتابعة.',FM_SESSION:'انتهت الجلسة. ادخل مرة أخرى لاستعادة تقدمك.',email_not_confirmed:'افتح رسالة التحقق في بريد ولي الأمر ثم سجّل الدخول.',invalid_credentials:'تعذّر الدخول. تحقق من البريد وكلمة المرور.',email_address_not_authorized:'خدمة البريد لم تُفعّل بعد لاستقبال أولياء الأمور.',over_email_send_rate_limit:'وصل إرسال البريد إلى الحد المؤقت. حاول لاحقًا.',over_request_rate_limit:'محاولات كثيرة. انتظر قليلًا ثم أعد المحاولة.',FM_RATE:'بلغت الحد المؤقت للمحاولات. حاول لاحقًا.',FM_RUBRIC:'أكمل معايير التعبير الأربعة. عند ترك التعبير فارغًا اختر صفرًا لكل معيار.',FM_INPUT:'راجع الحقول المدخلة ثم حاول مجددًا.',user_already_exists:'استخدم تسجيل الدخول أو استعادة كلمة المرور.'};
export function explain(e){return Object.entries(messages).find(([k])=>String(e.message).includes(k))?.[1]||'تعذّر إكمال الطلب. تحقق من الاتصال ثم أعد المحاولة.'}
export function bars(obj,percent=false){const entries=Object.entries(obj||{}),max=percent?100:Math.max(1,...entries.map(x=>x[1]));return entries.length?'<div class="bars">'+entries.map(([k,v])=>'<label><span>'+html(names[k]||k)+'</span><progress value="'+Number(v)+'" max="'+max+'"></progress><b>'+fmt(v)+(percent?'٪':'')+'</b></label>').join('')+'</div>':'<p class="muted">لم تُسجّل بيانات بعد.</p>'}
