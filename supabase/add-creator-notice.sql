-- A notice the team shows in red at the top of a creator's public page (website + app),
-- e.g. "their Instagram can't receive messages right now". Set or cleared from admin → creators → the creator.
alter table public.creators add column if not exists public_notice text
  check (public_notice is null or length(public_notice) <= 300);

-- justindapolo: Instagram messages are down for now
update public.creators
   set public_notice = 'تنبيه: حساب المبدع على الإنستغرام متوقف حالياً عن استلام الرسائل بسبب خلل فني. للطلبات والاستفسارات تواصل ويا TPAC مباشرة.',
       updated_at = now()
 where username = 'justindapolo';
