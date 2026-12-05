export const endpoint='https://pyylanzhgwiykgvudorg.supabase.co';
export const publicKey='sb_publishable_4ivSNPIwfVunrbOHgFeP_g_9ybg_Uii';
const storageKey='fullmark.session.v1';
let session=JSON.parse(sessionStorage.getItem(storageKey)||'null'), refreshTask;
export function logged(){return Boolean(session?.access_token)}
function remember(data){
 if(!data?.access_token||!data?.refresh_token)return;
 session={access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Date.now()+(data.expires_in||3600)*1000};
 sessionStorage.setItem(storageKey,JSON.stringify(session));
}
export function forget(){session=null;for(const k of Object.keys(sessionStorage))if(k.startsWith('fullmark.')&&!k.startsWith('fullmark.link'))sessionStorage.removeItem(k)}
async function call(path,data,token){
 const response=await fetch(endpoint+path,{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',headers:{apikey:publicKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
 const text=await response.text();let body;try{body=JSON.parse(text)}catch{body={}}
 if(!response.ok||body?.error)throw Error(body.error_code||body.message||body.error_description||body.error||('HTTP '+response.status));
 return body;
}
export async function login(email,password){
 const a=await call('/auth/v1/token?grant_type=password',{email,password});remember(a);
}
export async function signup(email,password){
 const data=await call('/auth/v1/signup',{email,password});remember(data);return data;
}
export async function resend(email){return call('/auth/v1/resend',{type:'signup',email})}
export async function requestRecovery(email,challenge){
 return call('/auth/v1/recover?redirect_to='+encodeURIComponent(new URL('./',location.href).href),{email,code_challenge:challenge,code_challenge_method:'s256'});
}
export async function exchange(code,verifier){
 const data=await call('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:verifier});remember(data);
}
export async function changePassword(password){
 const r=await fetch(endpoint+'/auth/v1/user',{method:'PUT',headers:{apikey:publicKey,Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify({password})});
 if(!r.ok)throw Error('FM_PASSWORD');
}
async function token(){
 if(!session)throw Error('FM_SESSION');
 if(session.expires_at>Date.now()+30000)return session.access_token;
 if(!refreshTask)refreshTask=call('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token}).then(remember).catch(e=>{if(/refresh_token|invalid_grant/.test(e.message))forget();throw e}).finally(()=>refreshTask=null);
 await refreshTask;return session.access_token;
}
export async function logout(){try{if(session)await call('/auth/v1/logout?scope=local',{},await token())}finally{forget()}}
export async function rpc(action,payload={}){return call('/rest/v1/rpc/fullmark_platform',{action,payload},await token())}
export async function publicRpc(action,visit_id=null,source='direct'){return call('/rest/v1/rpc/fullmark_public',{action,visit_id,source})}
