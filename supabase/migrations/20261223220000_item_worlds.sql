-- Items in several worlds (HEIS, 23 Dec 2026): `worlds` is every world an
-- item shows in, `world` stays its main one and always comes first.

alter table public.items
  add column worlds text[] not null default '{}';

-- keeps the two in step, also when only `world` is saved
create function public.tidy_item_worlds()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.worlds := array(
    select w from unnest(array[new.world] || new.worlds) with ordinality as t(w, n)
    where w <> ''
    group by w order by min(n)
  );
  return new;
end;
$$;
revoke execute on function public.tidy_item_worlds() from public, anon, authenticated;

create trigger items_worlds before insert or update of world, worlds on public.items
  for each row execute function public.tidy_item_worlds();

-- everything there now starts with its main world
update public.items set worlds = array[world];
alter table public.items
  add constraint items_worlds_check check (cardinality(worlds) between 1 and 20);

-- the 34 published items. Their main world stays what it is.
update public.items i set worlds = v.worlds
from (values
  ('5447488c-6d2d-445b-af60-f731a070c026'::uuid, '{sneakers,footwear,streetwear}'::text[]), -- Yeezy Boost 350 V2 Onyx
  ('cb1b621d-c687-4ba6-b2ed-9d50e2901e28'::uuid, '{sneakers,footwear,streetwear}'::text[]), -- Yeezy Boost 350 V2 Sesame
  ('1c01f99b-739f-4db2-91cf-ccabf9386eec'::uuid, '{sneakers,footwear,streetwear}'::text[]), -- Yeezy 500 Blush
  ('07ec4379-0d99-4bfe-830b-f184352cbda9'::uuid, '{sneakers,footwear,streetwear,sports,collectibles}'::text[]), -- Air Jordan 4 White Cement
  ('61868025-b94c-462d-941d-151cd408ded6'::uuid, '{sneakers,footwear,streetwear,sports}'::text[]), -- Nike SB Dunk Low Pro
  ('17eac7cd-27e9-4a68-841b-10261bd42153'::uuid, '{streetwear,sneakers,footwear,collectibles}'::text[]), -- Stüssy Chuck 70 Hi 8-Ball
  ('63e70b9f-e362-4bbf-ad19-c57029e42abb'::uuid, '{streetwear,sneakers,footwear,y2k,archive}'::text[]), -- Bape Roadsta
  ('5afb6151-608d-4373-8a11-cdd2f67a5e95'::uuid, '{streetwear,luxury,collectibles}'::text[]), -- Rimowa x Supreme cabin case
  ('75560c06-947d-403b-a7ec-0680631f9541'::uuid, '{luxury,vintage,collectibles}'::text[]), -- Hermès Birkin
  ('83099020-da1d-42af-bcfe-1e6aaa58f2be'::uuid, '{luxury,vintage,y2k}'::text[]), -- Louis Vuitton Bucket GM
  ('7ea8821f-af04-4509-b906-2aba7bd96776'::uuid, '{archive,sneakers,footwear,luxury,goth}'::text[]), -- Rick Owens Dunk
  ('e5dda6e1-3198-4024-a35c-d193035e7ffd'::uuid, '{archive,luxury,art,goth}'::text[]), -- Comme des Garçons Look 14
  ('1f9d9755-5501-4661-b436-8963d266e09e'::uuid, '{watches,luxury,vintage,collectibles}'::text[]), -- Omega Speedmaster
  ('9f80d60b-b797-41ec-a9ec-2d13f524eceb'::uuid, '{watches,vintage,streetwear,y2k}'::text[]), -- Casio F-91W
  ('756390df-5abe-4f6c-be7d-334f58203ebe'::uuid, '{jewellery,y2k}'::text[]), -- Pandora Charm Bracelet
  ('f1d53edf-95f9-404d-a1d9-0ea4fc9dcdc9'::uuid, '{jewellery,vintage,goth}'::text[]), -- Silver Claddagh Ring
  ('049fdd17-4d73-46fa-85be-41d1c6051557'::uuid, '{vintage,streetwear,y2k}'::text[]), -- Levi's 501
  ('f3b4fef7-83cb-4462-a6a6-458d2d7a8625'::uuid, '{vintage,collectibles,luxury}'::text[]), -- Leica M3
  ('57a9a489-5248-4e89-92f4-b3063a383bfc'::uuid, '{collectibles,vintage}'::text[]), -- Game Boy DMG-01
  ('994b0589-d961-4020-b88c-ee340dce1a59'::uuid, '{collectibles,vintage}'::text[]), -- Walkman TPS-L2
  ('3344be05-4478-4b3e-b06d-ea69cc50edd5'::uuid, '{y2k,vintage,collectibles}'::text[]), -- RAZR V3 Pink
  ('0ebd2714-2185-42ba-8562-c3e152a3539a'::uuid, '{y2k,vintage,collectibles}'::text[]), -- iPod mini Blue
  ('c788809e-6b8b-48df-906d-b958a9ddccfa'::uuid, '{sports,vintage,collectibles}'::text[]), -- Telstar 1970
  ('0cdd5dc8-ecdc-4030-ad01-b7c7b910acc5'::uuid, '{sports,collectibles}'::text[]), -- Jo'bulani 2010
  ('f292cb29-10cb-49d4-8677-cbed43604109'::uuid, '{techwear,streetwear,sports}'::text[]), -- Arc'teryx Alpha SV
  ('2ae8f16a-adb2-41a5-be76-9fbf316394bf'::uuid, '{techwear,watches,sports}'::text[]), -- G-Shock Rangeman
  ('d65756f8-efba-4325-8b97-2c0da66031eb'::uuid, '{goth,footwear,streetwear,vintage}'::text[]), -- Dr. Martens 1460
  ('b8dc0806-4771-4c9d-8d75-8bee7b83e066'::uuid, '{goth,footwear,y2k,cosplay}'::text[]), -- New Rock Platform Boots
  ('d97985dc-fe9f-4370-a4dd-75dc57c02291'::uuid, '{art,vintage,collectibles}'::text[]), -- The Great Wave
  ('c560931a-67af-4042-8db0-06ef645b9999'::uuid, '{art,vintage,collectibles}'::text[]), -- Sudden Shower
  ('ca2bf79b-0dee-46ac-9727-f82151117cf7'::uuid, '{anime,art,vintage,collectibles}'::text[]), -- Hokusai Manga
  ('d9e25ec6-dcda-4c81-95f0-33e263dc9223'::uuid, '{anime,collectibles,y2k}'::text[]), -- Pikachu Virtual Pet
  ('5886c625-d93f-4fef-a071-f89927907217'::uuid, '{cosplay,anime}'::text[]), -- Leaf Village Headband
  ('462b4d00-47ae-4215-8fa9-297b20bc72a9'::uuid, '{cosplay,art,collectibles,goth}'::text[]) -- Hannya Noh Mask
) as v(id, worlds)
where i.id = v.id;
