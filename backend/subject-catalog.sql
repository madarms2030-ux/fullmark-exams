-- Apply once, after platform.sql. Existing model identifiers and results stay valid.
-- Optional profile fields have no fabricated defaults.
alter table fullmark_exams.students alter column first_name drop not null, alter column school drop not null;
alter table fullmark_exams.leads alter column guardian_phone drop not null;
create table fullmark_exams.model_slots (
 model smallint primary key,
 exam_id text not null references fullmark_exams.exams(id),
 position smallint not null check (position between 1 and 5),
 unique(exam_id,position)
);
alter table fullmark_exams.model_slots enable row level security;
revoke all on fullmark_exams.model_slots from public,anon,authenticated;
insert into fullmark_exams.exams(id,title,max_score) values
 ('math-grade9-term1','الرياضيات',40),('science-grade9-term1','العلوم',40),('arabic-grade9-term1','لغتي',40);
insert into fullmark_exams.model_slots(model,exam_id,position)
 select (subject.base+n)::smallint,subject.exam,n from (values
 (0,'english-grade9-term1'),(10,'math-grade9-term1'),(20,'science-grade9-term1'),(30,'arabic-grade9-term1')
 ) subject(base,exam) cross join generate_series(1,5) n;
alter table fullmark_exams.banks drop constraint banks_model_check,
 add constraint banks_model_slot foreign key(model) references fullmark_exams.model_slots;
alter table fullmark_exams.referral_accounts drop constraint referral_accounts_earned_models_check,
 alter column earned_models set default 2;
update fullmark_exams.referral_accounts a set earned_models=least(5,greatest(a.earned_models+1,
 2+(select count(*) from fullmark_exams.referrals r where r.inviter_id=a.user_id and r.verified_at is not null)));
alter table fullmark_exams.referral_accounts add constraint referral_accounts_earned_models_check check(earned_models between 2 and 5);
create or replace view fullmark_exams.referral_progress with(security_invoker=true) as
 select a.user_id,a.code,count(r.invitee_id) filter(where r.verified_at is not null) as verified_count,
 greatest(a.earned_models,least(5,2+count(r.invitee_id) filter(where r.verified_at is not null))) as unlocked_models
 from fullmark_exams.referral_accounts a left join fullmark_exams.referrals r on r.inviter_id=a.user_id
 group by a.user_id,a.code;
create or replace function fullmark_exams.admin_report(d jsonb) returns jsonb language plpgsql set search_path=fullmark_exams,pg_temp as $$
declare res jsonb; query text:=left(coalesce(d->>'q',''),100); sch text:=left(coalesce(d->>'school',''),150);
 mkt bool:=coalesce((d->>'marketing')::boolean,false); offst int:=greatest(coalesce((d->>'offset')::int,0),0);
 today timestamptz:=date_trunc('day',now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
begin
 with f as (select s.*,l.guardian_phone,l.marketing_opt_in,l.source,u.email from students s join leads l on l.student_id=s.id
 join auth.users u on u.id=s.owner_id where (sch='' or s.school=sch) and (not mkt or l.marketing_opt_in)
 and (query='' or strpos(lower(concat_ws(' ',s.first_name,s.school,l.guardian_phone)),lower(query))>0)),
 rs as (select r.*,a.model,s.position,e.title subject from f join results r on r.student_id=f.id join attempts a on a.result_id=r.id join model_slots s on s.model=a.model join exams e on e.id=s.exam_id),
 ev as (select e.* from events e join f on e.student_id=f.id),
 rows as (select f.id,f.first_name,f.school,f.created_at,f.marketing_opt_in,
 case when f.marketing_opt_in then f.guardian_phone end phone,case when f.marketing_opt_in then f.email end email,
 coalesce((select jsonb_agg(jsonb_build_object('model',model,'position',position,'subject',subject,'total',score,'skills',skills) order by model) from rs where rs.student_id=f.id),'[]') results
 from f order by f.created_at desc,f.id limit 100 offset offst),
 weak as (select j.key,avg((j.value->>0)::numeric / (j.value->>1)::numeric) ratio from rs cross join lateral jsonb_each(rs.skills) j group by j.key),
 counts as (select count(*) total,count(*) filter(where created_at>=today) as "day",count(*) filter(where created_at>=today-interval '6 days') as week,
 count(*) filter(where created_at>=today-interval '29 days') as month,count(distinct school) schools,count(*) filter(where marketing_opt_in) consent from f)
 select to_jsonb(counts)||jsonb_build_object('people',coalesce((select jsonb_agg(to_jsonb(rows)) from rows),'[]'),
 'top',coalesce((select jsonb_object_agg(school,n) from (select school,count(*) n from f where school is not null group by school order by n desc,school limit 8) t),'{}'),
 'weak',coalesce((select jsonb_object_agg(key,round(ratio*100)) from weak),'{}'),
 'sources',coalesce((select jsonb_object_agg(source,n) from (select coalesce(source,'direct') source,count(*) n from f group by 1) t),'{}'),
 'visits',(select count(*) from events where kind='visit' and query='' and sch='' and not mkt),
 'visitSources',coalesce((select jsonb_object_agg(source,n) from (select source,count(*) n from events where kind='visit' and query='' and sch='' and not mkt group by source) t),'{}'),
 'avg',(select round(avg(score),2) from rs),'completed',(select count(*) from rs),
 'opened',(select count(*) from referral_accounts a join f on f.owner_id=a.user_id join model_slots ms on ms.position<=a.earned_models join banks b on b.model=ms.model),
 'started',(select count(*) from attempts a join f on f.id=a.student_id),
 'refs',(select count(*) from referrals r join f on f.owner_id=r.inviter_id where verified_at is not null),
 'shares',(select count(*) from ev where kind='share'),
 'converted',(select count(distinct c.event_id) from conversions c join ev on ev.id=c.event_id),
 'clicks',(select count(*) from events e where e.kind='purchase' and (exists(select 1 from f where f.id=e.student_id) or (e.student_id is null and query='' and sch='' and not mkt))),'retention',(select retention_days from settings)) into res from counts;
 return res;
end$$;
create or replace function fullmark_exams.platform(action text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=fullmark_exams,pg_temp as $$
declare uid uuid:=auth.uid(); sid uuid; mail text; auth_time timestamptz; parent_uid uuid; invite_code uuid;
 ph text; nm text; sch text; canon text; saltval text; matched int; share_id uuid; counter int; entitled int; modelnum int; slot model_slots%rowtype; question_count int; has_writing bool;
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
  ph:=nullif(ph,'');nm:=nullif(btrim(payload->>'name'),'');sch:=nullif(btrim(payload->>'school'),'');
  if char_length(nm) not between 1 and 80 or char_length(sch) not between 2 and 150 or
    ph !~ '^05[0-9]{8}$' or payload->>'grade' is distinct from '9' or payload->'consent' is distinct from 'true'::jsonb then return '{"error":"FM_INPUT"}';end if;
  invite_code:=nullif(payload->>'ref','')::uuid;share_id:=nullif(payload->>'share','')::uuid;
  insert into students(first_name,school,grade,owner_id) values(nm,sch,'9',uid) returning id into sid;
  insert into leads(student_id,guardian_phone,guardian_consent_at,marketing_opt_in,source,channel,consent_version)
  values(sid,ph,now(),payload->'marketing' is not distinct from 'true'::jsonb,src,ch,'2026-12-v2');
  insert into referral_accounts(user_id) values(uid) on conflict do nothing;
  select salt into saltval from identity_salt;
  canon:=lower(mail);
  if split_part(canon,'@',2) in ('gmail.com','googlemail.com') then canon:=replace(split_part(split_part(canon,'@',1),'+',1),'.','')||'@gmail.com';end if;
  insert into identity_claims(kind,value) select k,encode(sha256(convert_to(saltval||v,'UTF8')),'hex')
   from (values ('email',canon),('phone',ph)) z(k,v) where v is not null order by k on conflict do nothing;
  get diagnostics matched=row_count;
  select user_id into parent_uid from referral_accounts where code=invite_code and user_id<>uid;
  if parent_uid is not null and matched=(case when ph is null then 1 else 2 end) and not exists(
   select 1 from students s join leads l on l.student_id=s.id where s.owner_id=parent_uid and l.guardian_phone=ph) then
   insert into referrals(invitee_id,inviter_id,verified_at) values(uid,parent_uid,now()) on conflict do nothing;
   if found then
    update referral_accounts set earned_models=least(5,earned_models+1) where user_id=parent_uid;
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
  if not exists(select 1 from model_slots ms where ms.model=modelnum) or (action='purchase' and not exists(select 1 from attempts where student_id=sid and model=modelnum and result_id is not null)) then raise exception 'FM_INPUT';end if;
  insert into events(student_id,kind,channel,model,source) values(sid,action,ch,modelnum,src) returning id into eid;
  return jsonb_build_object('id',eid);
 end if;
 modelnum:=(payload->>'model')::int;
 select * into slot from model_slots ms where ms.model=modelnum;
 if slot.model is null or (slot.position>coalesce(entitled,0) and not exists(select 1 from attempts where student_id=sid and model=modelnum and result_id is not null)) then raise exception 'FM_LOCKED' using errcode='42501';end if;
 select content into bank from banks where model=modelnum;
 if bank is null then raise exception 'FM_UNPUBLISHED';end if;
 question_count:=jsonb_array_length(bank->'questions');has_writing:=coalesce(bank->>'writing','')<>'';
 if action='open' then insert into attempts(student_id,model) values(sid,modelnum) on conflict do nothing;end if;
 select * into strict a from attempts where student_id=sid and model=modelnum for update;
 if action in ('save','submit') and a.result_id is null then
  if a.revision is distinct from (payload->>'revision')::int then return jsonb_build_object('error','FM_CONFLICT','revision',a.revision);end if;
  answers:=payload->'draft'->'answers'; essay:=payload->'draft'->>'essay';rubric:=payload->'draft'->'rubric';cursor_num:=(payload->'draft'->>'cursor')::int;
  if jsonb_typeof(answers) is distinct from 'array' or jsonb_array_length(answers)<>question_count or jsonb_typeof(rubric) is distinct from 'array' or jsonb_array_length(rubric)<>(case when has_writing then 4 else 0 end) or essay is null or length(essay)>4000 or cursor_num is null or cursor_num not between 0 and question_count-1+has_writing::int then raise exception 'FM_INPUT';end if;
  for ix in 0..question_count-1 loop
    it:=bank->'questions'->ix;
    if (answers->ix)<>'null'::jsonb and ((answers->ix)::text !~ '^[0-9]{1,2}$' or (answers->>ix)::int>=jsonb_array_length(it->3)) then raise exception 'FM_INPUT';end if;
    sect:=it->>0;possible:=(it->>5)::numeric;earned:=case when (answers->>ix)::int=(it->>4)::int then possible else 0 end;
    obj:=obj+earned;skills:=jsonb_set(skills,array[sect],jsonb_build_array(coalesce((skills->sect->>0)::numeric,0)+earned,coalesce((skills->sect->>1)::numeric,0)+possible));
  end loop;
  for ix in 0..jsonb_array_length(rubric)-1 loop
   if rubric->ix <> 'null'::jsonb and (rubric->ix)::text !~ '^[0-2]$' then raise exception 'FM_INPUT';end if;
   if action='submit' and rubric->ix='null'::jsonb then raise exception 'FM_RUBRIC';end if;
   grade:=grade+coalesce((rubric->>ix)::int,0);
  end loop;
  if action='submit' then
   if btrim(essay)='' and grade>0 then raise exception 'FM_RUBRIC';end if;
   if has_writing then skills:=skills||jsonb_build_object('writing',jsonb_build_array(grade,8));end if;
   insert into results(student_id,exam_id,score,skills) values(sid,slot.exam_id,obj+grade,skills) returning id into report_id;
  end if;
  update attempts set revision=revision+1,draft=jsonb_build_object('answers',answers,'essay',essay,'rubric',rubric,'cursor',cursor_num),result_id=report_id
   where student_id=sid and model=modelnum returning * into a;
 elsif action not in ('open','save','submit') then raise exception 'FM_INPUT';end if;
 if action='save' and a.result_id is null then return jsonb_build_object('revision',a.revision);end if;
 select jsonb_agg(jsonb_build_array(i->0,i->1,i->2,i->3,i->5) order by ord) into qs from jsonb_array_elements(bank->'questions') with ordinality x(i,ord);
 latest:=jsonb_build_object('model',modelnum,'subject',slot.exam_id,'position',slot.position,'revision',a.revision,'started',a.started,'draft',a.draft,'questions',qs,'passage',bank->'passage','writing',bank->'writing');
 if a.result_id is not null then latest:=latest||jsonb_build_object('result',(select jsonb_build_object('total',score,'skills',r.skills,'date',r.created_at) from results r where r.id=a.result_id),
 'key',(select jsonb_agg(jsonb_build_array(i->4,i->6) order by ord) from jsonb_array_elements(bank->'questions') with ordinality x(i,ord)));end if;
 return latest;
end$$;
create or replace function fullmark_exams.public_action(action text, visit_id uuid, source text)
returns jsonb language plpgsql security definer set search_path=fullmark_exams,pg_temp as $$
declare practice jsonb; n integer; address text; digest_key text; begin
 if action='catalog' then
  return (select jsonb_agg(to_jsonb(subjects) order by first_model) from
   (select s.exam_id as id,case when s.exam_id='english-grade9-term1' then 'اللغة الإنجليزية' else e.title end as title,
    min(s.model) as first_model,jsonb_agg(jsonb_build_object('model',s.model,'position',s.position,'ready',b.model is not null) order by s.position) as slots
    from model_slots s join exams e on e.id=s.exam_id left join banks b on b.model=s.model group by s.exam_id,e.title) subjects);
 elsif action='practice' then
  -- This is the only public bank read. The slot position is fixed by the server.
  select jsonb_build_object('model',s.model,'subject',s.exam_id,'position',1,'passage',b.content->'passage',
   'writing',b.content->'writing','questions',(select jsonb_agg(jsonb_build_array(i->0,i->1,i->2,i->3,i->5) order by ord)
    from jsonb_array_elements(b.content->'questions') with ordinality x(i,ord)),
   'key',(select jsonb_agg(jsonb_build_array(i->4,i->6) order by ord) from jsonb_array_elements(b.content->'questions') with ordinality x(i,ord)))
   into practice from model_slots s join banks b on b.model=s.model where s.exam_id=source and s.position=1;
  if practice is null then raise exception 'FM_UNPUBLISHED';end if;return practice;
 elsif action='purchase' and visit_id is not null then
  -- Link guest clicks to an existing visit, with one counted result placement per tab.
  insert into events(id,kind,channel,model,source)
   select md5(v.id::text||'-buy-'||s.model::text)::uuid,'purchase','result',s.model,v.source
   from events v join model_slots s on s.exam_id=source and s.position=1 join banks b on b.model=s.model
   where v.id=visit_id and v.kind='visit' on conflict do nothing;
 elsif action='retention' then
  if allow_request('cleanup',1,interval '6 hours') then n:=purge_due();end if;
 elsif action='visit' and visit_id is not null then
  address:=split_part(coalesce(current_setting('request.headers',true)::jsonb->>'cf-connecting-ip',inet_client_addr()::text,'shared'),',',1);
  select encode(sha256(convert_to(salt||current_date::text||address,'UTF8')),'hex') into digest_key from identity_salt;
  if allow_request('visit-'||digest_key,240,interval '1 hour') then insert into events(id,kind,channel,source) values(visit_id,'visit','website',clean_channel(source)) on conflict do nothing;end if;
 elsif action='policy' then return jsonb_build_object('days',(select retention_days from settings));
 else raise exception 'FM_INPUT';end if;return '{"ok":true}';end$$;
notify pgrst,'reload schema';
