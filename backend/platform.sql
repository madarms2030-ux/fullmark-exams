-- Install within the existing Full Mark schema. Each call to the API is a transaction.
begin;
alter table fullmark_exams.students add column if not exists owner_id uuid unique references auth.users(id) on delete cascade,
 add column if not exists grade text, add column if not exists active_at timestamptz not null default now();
alter table fullmark_exams.referral_accounts add column if not exists earned_models integer not null default 1 check(earned_models between 1 and 3);
alter table fullmark_exams.leads add column if not exists consent_version text, add column if not exists channel text;
create table if not exists fullmark_exams.banks (
 model smallint primary key check(model between 1 and 3), content jsonb not null);
create table if not exists fullmark_exams.attempts (
 student_id uuid references fullmark_exams.students on delete cascade, model smallint references fullmark_exams.banks,
 started timestamptz not null default now(), revision integer not null default 0,
 draft jsonb not null default '{}', result_id uuid references fullmark_exams.results on delete cascade,
 primary key(student_id,model));
create table if not exists fullmark_exams.admins(user_id uuid primary key references auth.users on delete cascade);
create table if not exists fullmark_exams.admin_invites(email text primary key);
create table if not exists fullmark_exams.settings(singleton bool primary key default true check(singleton),
 retention_days int not null default 180 check(retention_days between 30 and 365));
insert into fullmark_exams.settings(singleton) values(true) on conflict do nothing;
create table if not exists fullmark_exams.events(
 id uuid primary key default gen_random_uuid(), student_id uuid references fullmark_exams.students on delete cascade,
 kind text not null, channel text not null, model int, source text not null default 'direct', at timestamptz not null default now());
create index if not exists fullmark_events_time on fullmark_exams.events(at);
create index if not exists fullmark_events_student on fullmark_exams.events(student_id,at);
create table if not exists fullmark_exams.conversions(
 invitee uuid primary key references fullmark_exams.referrals(invitee_id) on delete cascade,
 event_id uuid references fullmark_exams.events on delete set null);
create table if not exists fullmark_exams.identity_claims(
 kind text, value text, claimed_at timestamptz not null default now(), primary key(kind,value));
create table if not exists fullmark_exams.identity_salt (singleton bool primary key check(singleton), salt text not null);
insert into fullmark_exams.identity_salt values(true,gen_random_uuid()::text||gen_random_uuid()::text) on conflict do nothing;
create table if not exists fullmark_exams.throttle(
 bucket text primary key, since timestamptz not null, hits int not null);
do $$declare t text;begin foreach t in array array['banks','attempts','admins','admin_invites','settings','events','conversions','identity_claims','identity_salt','throttle'] loop
 execute format('alter table fullmark_exams.%I enable row level security',t);
 execute format('revoke all on fullmark_exams.%I from public,anon,authenticated',t);
end loop;end$$;
grant usage on schema fullmark_exams to authenticated;
create or replace function fullmark_exams.allow_request(k text, quota integer, period interval)
returns boolean language sql set search_path='' as $$
 insert into fullmark_exams.throttle as t values(k,now(),1)
 on conflict(bucket) do update set hits=case when t.since+period<=now() then 1 else least(t.hits+1,quota+1) end,
 since=case when t.since+period<=now() then now() else t.since end returning hits<=quota
$$;
create or replace function fullmark_exams.clean_channel(v text) returns text language sql immutable set search_path='' as $$
select case when v in ('whatsapp','telegram','native','copy','direct','website','instagram','tiktok','google','referral','social','campaign','email','result','organic') then v else 'direct' end
$$;
create or replace function fullmark_exams.purge_due() returns integer language plpgsql set search_path=fullmark_exams,pg_temp as $$
declare days int; deleted int;begin
 select retention_days into days from settings;
 with old as (select id,owner_id from students where active_at<now()-make_interval(days=>days) order by active_at limit 500 for update skip locked),
 refs as (delete from referral_accounts r using old where r.user_id=old.owner_id)
 delete from students s using old where s.id=old.id;
 get diagnostics deleted=row_count;
 delete from events where at<now()-make_interval(days=>days);
 delete from throttle where since<now()-interval '2 days';
 delete from identity_claims where claimed_at<now()-make_interval(days=>days);
 return deleted;
end$$;
create or replace function fullmark_exams.admin_report(d jsonb) returns jsonb language plpgsql set search_path=fullmark_exams,pg_temp as $$
declare res jsonb; query text:=left(coalesce(d->>'q',''),100); sch text:=left(coalesce(d->>'school',''),150);
 mkt bool:=coalesce((d->>'marketing')::boolean,false); offst int:=greatest(coalesce((d->>'offset')::int,0),0);
 today timestamptz:=date_trunc('day',now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
begin
 with f as (select s.*,l.guardian_phone,l.marketing_opt_in,l.source,u.email from students s join leads l on l.student_id=s.id
 join auth.users u on u.id=s.owner_id where (sch='' or s.school=sch) and (not mkt or l.marketing_opt_in)
 and (query='' or strpos(lower(s.first_name||' '||s.school||' '||l.guardian_phone),lower(query))>0)),
 rs as (select r.*,a.model from f join results r on r.student_id=f.id join attempts a on a.result_id=r.id),
 ev as (select e.* from events e join f on e.student_id=f.id),
 rows as (select f.id,f.first_name,f.school,f.created_at,f.marketing_opt_in,
 case when f.marketing_opt_in then f.guardian_phone end phone,case when f.marketing_opt_in then f.email end email,
 coalesce((select jsonb_agg(jsonb_build_object('model',model,'total',score,'skills',skills) order by model) from rs where rs.student_id=f.id),'[]') results
 from f order by f.created_at desc,f.id limit 100 offset offst),
 weak as (select j.key,avg((j.value->>0)::numeric / (j.value->>1)::numeric) ratio from rs cross join lateral jsonb_each(rs.skills) j group by j.key),
 counts as (select count(*) total,count(*) filter(where created_at>=today) as "day",count(*) filter(where created_at>=today-interval '6 days') as week,
 count(*) filter(where created_at>=today-interval '29 days') as month,count(distinct school) schools,count(*) filter(where marketing_opt_in) consent from f)
 select to_jsonb(counts)||jsonb_build_object('people',coalesce((select jsonb_agg(to_jsonb(rows)) from rows),'[]'),
 'top',coalesce((select jsonb_object_agg(school,n) from (select school,count(*) n from f group by school order by n desc,school limit 8) t),'{}'),
 'weak',coalesce((select jsonb_object_agg(key,round(ratio*100)) from weak),'{}'),
 'sources',coalesce((select jsonb_object_agg(source,n) from (select coalesce(source,'direct') source,count(*) n from f group by 1) t),'{}'),
 'visits',(select count(*) from events where kind='visit' and query='' and sch='' and not mkt),
 'visitSources',coalesce((select jsonb_object_agg(source,n) from (select source,count(*) n from events where kind='visit' and query='' and sch='' and not mkt group by source) t),'{}'),
 'avg',(select round(avg(score),2) from rs),'completed',(select count(*) from rs),
 'opened',(select coalesce(sum(earned_models),0) from referral_accounts a join f on f.owner_id=a.user_id),
 'started',(select count(*) from attempts a join f on f.id=a.student_id),
 'refs',(select count(*) from referrals r join f on f.owner_id=r.inviter_id where verified_at is not null),
 'shares',(select count(*) from ev where kind='share'),
 'converted',(select count(distinct c.event_id) from conversions c join ev on ev.id=c.event_id),
 'clicks',(select count(*) from ev where kind='purchase'),'retention',(select retention_days from settings)) into res from counts;
 return res;
end$$;
create or replace function fullmark_exams.platform(action text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=fullmark_exams,pg_temp as $$
declare uid uuid:=auth.uid(); sid uuid; mail text; auth_time timestamptz; parent_uid uuid; invite_code uuid;
 ph text; nm text; sch text; canon text; saltval text; matched int; share_id uuid; counter int; entitled int; modelnum int;
 a attempts%rowtype; bank jsonb; qs jsonb; answers jsonb; essay text; rubric jsonb; cursor_num int; it jsonb;
 grade numeric:=0; obj numeric:=0; skills jsonb:='{}'; sect text; earned numeric; possible numeric; ix int;
 report_id uuid; latest jsonb; eid uuid; ch text:=clean_channel(payload->>'channel');
 src text:=clean_channel(payload->>'source'); user_admin bool; days int;
begin
 if uid is null or not exists(select 1 from auth.sessions sess where sess.user_id=uid and sess.id=nullif(auth.jwt()->>'session_id','')::uuid) then raise exception 'FM_SESSION' using errcode='42501';end if;
 select email,created_at into mail,auth_time from auth.users where id=uid and email_confirmed_at is not null and coalesce(is_anonymous,false)=false and (banned_until is null or banned_until<now());
 if mail is null then raise exception 'FM_VERIFY' using errcode='42501';end if;
 if jsonb_typeof(payload)<>'object' or octet_length(payload::text)>18000 then raise exception 'FM_INPUT';end if;
 with invited as (delete from admin_invites where email=lower(mail) returning email)
 insert into admins(user_id) select uid from invited on conflict do nothing;
 select exists(select 1 from admins where user_id=uid) into user_admin;
 if action like 'admin_%' then
  if not user_admin then raise exception 'FM_DENIED' using errcode='42501';end if;
  if action='admin_report' then return admin_report(payload);
  elsif action='admin_delete' then
   select owner_id into parent_uid from students where id=(payload->>'id')::uuid for update;
   if parent_uid is null or payload->>'confirm' is distinct from payload->>'id' then raise exception 'FM_INPUT';end if;
   delete from referral_accounts where user_id=parent_uid;delete from students where owner_id=parent_uid;
   return '{"deleted":true}';
  elsif action='admin_retention' then days:=(payload->>'days')::int;if days is null or days not between 30 and 365 then raise exception 'FM_INPUT';end if;
   update settings set retention_days=days;return jsonb_build_object('days',days);end if;
  raise exception 'FM_INPUT';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select id into sid from students where owner_id=uid;
 if action='register' and sid is null then
  if not allow_request('reg-'||uid,8,interval '1 hour') then return '{"error":"FM_RATE"}';end if;
  ph:=translate(coalesce(payload->>'phone',''),'٠١٢٣٤٥٦٧٨٩','0123456789');
  ph:=regexp_replace(ph,'[[:space:]()-]','','g');ph:=regexp_replace(ph,'^(\+966|00966|966)5','05');
  nm:=btrim(payload->>'name');sch:=btrim(payload->>'school');
  if nm is null or sch is null or char_length(nm) not between 1 and 80 or char_length(sch) not between 2 and 150 or
    ph !~ '^05[0-9]{8}$' or payload->>'grade' is distinct from '9' or payload->'consent' is distinct from 'true'::jsonb then return '{"error":"FM_INPUT"}';end if;
  invite_code:=nullif(payload->>'ref','')::uuid;share_id:=nullif(payload->>'share','')::uuid;
  insert into students(first_name,school,grade,owner_id) values(nm,sch,'9',uid) returning id into sid;
  insert into leads(student_id,guardian_phone,guardian_consent_at,marketing_opt_in,source,channel,consent_version)
  values(sid,ph,now(),payload->'marketing' is not distinct from 'true'::jsonb,src,ch,'2026-12-v1');
  insert into referral_accounts(user_id) values(uid) on conflict do nothing;
  select salt into saltval from identity_salt;
  canon:=lower(mail);
  if split_part(canon,'@',2) in ('gmail.com','googlemail.com') then canon:=replace(split_part(split_part(canon,'@',1),'+',1),'.','')||'@gmail.com';end if;
  insert into identity_claims(kind,value) select k,encode(sha256(convert_to(saltval||v,'UTF8')),'hex')
   from (values ('email',canon),('phone',ph)) z(k,v) order by k on conflict do nothing;
  get diagnostics matched=row_count;
  select user_id into parent_uid from referral_accounts where code=invite_code and user_id<>uid;
  if parent_uid is not null and matched=2 and not exists(
   select 1 from students s join leads l on l.student_id=s.id where s.owner_id=parent_uid and l.guardian_phone=ph) then
   insert into referrals(invitee_id,inviter_id,verified_at) values(uid,parent_uid,now()) on conflict do nothing;
   if found then
    update referral_accounts set earned_models=least(3,earned_models+1) where user_id=parent_uid;
    insert into conversions(invitee,event_id) select uid,e.id from events e join students s on s.id=e.student_id
     where e.id=share_id and e.kind='share' and s.owner_id=parent_uid;
   end if;
  end if;
 end if;
 if sid is null then if action='home' then return jsonb_build_object('registered',false,'admin',user_admin,'retention',(select retention_days from settings));end if;
 raise exception 'FM_REGISTER' using errcode='42501';end if;
 update students set active_at=now() where id=sid and active_at<now()-interval '12 hours';
 select greatest(r.unlocked_models,ac.earned_models),r.verified_count,r.code into entitled,counter,invite_code
 from referral_progress r join referral_accounts ac on ac.user_id=r.user_id where r.user_id=uid;
 if action in ('register','home') then
 return (select jsonb_build_object('registered',true,'admin',user_admin,'student',sid,'name',s.first_name,'school',s.school,'code',invite_code,
 'count',counter,'unlocked',entitled,'marketing',(select marketing_opt_in from leads where student_id=sid),
 'models',coalesce((select jsonb_object_agg(model,case when result_id is null then 'started' else 'complete' end) from attempts where student_id=sid),'{}')) from students s where s.id=sid);
 elsif action='consent' then update leads set marketing_opt_in=(payload->'marketing' is not distinct from 'true'::jsonb) where student_id=sid;return '{"ok":true}';
 elsif action in ('share','purchase') then
  if not allow_request(action||uid,60,interval '1 hour') then return '{"error":"FM_RATE"}';end if;
  modelnum:=coalesce((payload->>'model')::int,1);
  if modelnum not between 1 and 3 or (action='purchase' and not exists(select 1 from attempts where student_id=sid and model=modelnum and result_id is not null)) then raise exception 'FM_INPUT';end if;
  insert into events(student_id,kind,channel,model,source) values(sid,action,ch,modelnum,src) returning id into eid;
  return jsonb_build_object('id',eid);
 end if;
 modelnum:=(payload->>'model')::int;
 if modelnum is null or modelnum not between 1 and 3 or (modelnum>coalesce(entitled,0) and not exists(select 1 from attempts where student_id=sid and model=modelnum and result_id is not null)) then raise exception 'FM_LOCKED' using errcode='42501';end if;
 select content into strict bank from banks where model=modelnum;
 if action='open' then insert into attempts(student_id,model) values(sid,modelnum) on conflict do nothing;end if;
 select * into strict a from attempts where student_id=sid and model=modelnum for update;
 if action in ('save','submit') and a.result_id is null then
  if a.revision is distinct from (payload->>'revision')::int then return jsonb_build_object('error','FM_CONFLICT','revision',a.revision);end if;
  answers:=payload->'draft'->'answers'; essay:=payload->'draft'->>'essay';rubric:=payload->'draft'->'rubric';cursor_num:=(payload->'draft'->>'cursor')::int;
  if jsonb_typeof(answers) is distinct from 'array' or jsonb_array_length(answers)<>43 or jsonb_typeof(rubric) is distinct from 'array' or jsonb_array_length(rubric)<>4 or essay is null or length(essay)>4000 or cursor_num is null or cursor_num not between 0 and 43 then raise exception 'FM_INPUT';end if;
  for ix in 0..42 loop
    it:=bank->'questions'->ix;
    if (answers->ix)<>'null'::jsonb and ((answers->ix)::text !~ '^[0-3]$' or (answers->>ix)::int>=jsonb_array_length(it->3)) then raise exception 'FM_INPUT';end if;
    sect:=it->>0;possible:=(it->>5)::numeric;earned:=case when (answers->>ix)::int=(it->>4)::int then possible else 0 end;
    obj:=obj+earned;skills:=jsonb_set(skills,array[sect],jsonb_build_array(coalesce((skills->sect->>0)::numeric,0)+earned,coalesce((skills->sect->>1)::numeric,0)+possible));
  end loop;
  for ix in 0..3 loop
   if rubric->ix <> 'null'::jsonb and (rubric->ix)::text !~ '^[0-2]$' then raise exception 'FM_INPUT';end if;
   if action='submit' and rubric->ix='null'::jsonb then raise exception 'FM_RUBRIC';end if;
   grade:=grade+coalesce((rubric->>ix)::int,0);
  end loop;
  if action='submit' then
   if btrim(essay)='' and grade>0 then raise exception 'FM_RUBRIC';end if;
   skills:=skills||jsonb_build_object('writing',jsonb_build_array(grade,8));
   insert into results(student_id,exam_id,score,skills) values(sid,'english-grade9-term1',obj+grade,skills) returning id into report_id;
  end if;
  update attempts set revision=revision+1,draft=jsonb_build_object('answers',answers,'essay',essay,'rubric',rubric,'cursor',cursor_num),result_id=report_id
   where student_id=sid and model=modelnum returning * into a;
 elsif action not in ('open','save','submit') then raise exception 'FM_INPUT';end if;
 if action='save' and a.result_id is null then return jsonb_build_object('revision',a.revision);end if;
 select jsonb_agg(jsonb_build_array(i->0,i->1,i->2,i->3,i->5) order by ord) into qs from jsonb_array_elements(bank->'questions') with ordinality x(i,ord);
 latest:=jsonb_build_object('model',modelnum,'revision',a.revision,'started',a.started,'draft',a.draft,'questions',qs,'passage',bank->'passage','writing',bank->'writing');
 if a.result_id is not null then latest:=latest||jsonb_build_object('result',(select jsonb_build_object('total',score,'skills',r.skills,'date',r.created_at) from results r where r.id=a.result_id),
 'key',(select jsonb_agg(jsonb_build_array(i->4,i->6) order by ord) from jsonb_array_elements(bank->'questions') with ordinality x(i,ord)));end if;
 return latest;
end$$;
create or replace function public.fullmark_platform(action text,payload jsonb default '{}') returns jsonb
 language sql security invoker set search_path='' as $$select fullmark_exams.platform(action,payload)$$;
revoke all on all functions in schema fullmark_exams from public,anon,authenticated;
grant execute on function fullmark_exams.platform(text,jsonb) to authenticated;
revoke all on function public.fullmark_platform(text,jsonb) from public,anon,authenticated;
grant execute on function public.fullmark_platform(text,jsonb) to authenticated;
-- Anonymous metrics and maintenance use isolated entry points with bounded inputs and no row reads.
create or replace function fullmark_exams.public_action(action text, visit_id uuid, source text)
returns jsonb language plpgsql security definer set search_path=fullmark_exams,pg_temp as $$
declare n integer; address text; digest_key text; begin
 if action='retention' then
  if allow_request('cleanup',1,interval '6 hours') then n:=purge_due();end if;
 elsif action='visit' and visit_id is not null then
  address:=split_part(coalesce(current_setting('request.headers',true)::jsonb->>'cf-connecting-ip',inet_client_addr()::text,'shared'),',',1);
  select encode(sha256(convert_to(salt||current_date::text||address,'UTF8')),'hex') into digest_key from identity_salt;
  if allow_request('visit-'||digest_key,240,interval '1 hour') then insert into events(id,kind,channel,source) values(visit_id,'visit','website',clean_channel(source)) on conflict do nothing;end if;
 elsif action='policy' then return jsonb_build_object('days',(select retention_days from settings));
 else raise exception 'FM_INPUT';end if;return '{"ok":true}';end$$;
revoke all on function fullmark_exams.public_action(text,uuid,text) from public,anon,authenticated;
grant usage on schema fullmark_exams to anon;
grant execute on function fullmark_exams.public_action(text,uuid,text) to anon,authenticated;
create or replace function public.fullmark_public(action text, visit_id uuid default null, source text default 'direct')
returns jsonb language sql security invoker set search_path='' as $$select fullmark_exams.public_action(action,visit_id,source)$$;
revoke all on function public.fullmark_public(text,uuid,text) from public;
grant execute on function public.fullmark_public(text,uuid,text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
