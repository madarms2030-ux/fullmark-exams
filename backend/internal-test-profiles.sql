-- Internal QA profiles are explicitly marked by the database operator.
-- The public registration interface cannot set this flag.
alter table fullmark_exams.students add column internal_test boolean not null default false;
create or replace function fullmark_exams.admin_report(d jsonb) returns jsonb language plpgsql set search_path=fullmark_exams,pg_temp as $$
declare res jsonb; query text:=left(coalesce(d->>'q',''),100); sch text:=left(coalesce(d->>'school',''),150);
 mkt bool:=coalesce((d->>'marketing')::boolean,false); offst int:=greatest(coalesce((d->>'offset')::int,0),0);
 today timestamptz:=date_trunc('day',now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
begin
 with f as (select s.*,l.guardian_phone,l.marketing_opt_in,l.source,u.email from students s join leads l on l.student_id=s.id
 join auth.users u on u.id=s.owner_id where not s.internal_test and (sch='' or s.school=sch) and (not mkt or l.marketing_opt_in)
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
