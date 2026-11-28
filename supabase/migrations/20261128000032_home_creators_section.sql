-- =====================================================================
-- Homepage: the "Designed by our creators" section (creators' photos + their
-- newest designs), right after Best sellers. Admin → Homepage can move, rename
-- or hide it like any other section. Safe to run again.
-- =====================================================================
do $$
declare v_after int;
begin
  if exists (select 1 from public.homepage_sections where key = 'creators') then return; end if;
  select sort_order into v_after from public.homepage_sections where key = 'best_sellers';
  if v_after is null then select coalesce(max(sort_order), 0) into v_after from public.homepage_sections; end if;
  update public.homepage_sections set sort_order = sort_order + 1 where sort_order > v_after;
  insert into public.homepage_sections (key, title_ar, title_en, sort_order, is_visible)
  values ('creators', 'من تصميم مبدعينا', 'Designed by our creators', v_after + 1, true);
end $$;
