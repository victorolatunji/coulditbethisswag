-- An easier item check (HEIS, 25 Dec 2026): a "Top Gun jacket" is a jacket, so
-- it goes straight to shoppers. Clothes, art and merch no longer wait for our
-- team because of a word like "gun", and everyday sentences ("worried it's
-- fake") don't count either. Real weapons, drugs and asking for a copy work as
-- before, and shoppers can still tell us about a request.

insert into public.item_words (level, phrase)
select 'stop', unnest(array['bag of weed', 'gram of weed', 'ounce of weed', 'weed edible'])
union all
select 'fine', unnest(array[
  -- names
  'top gun', 'machine gun kelly', 'sex pistols', 'cigarettes after sex', 'stolen girlfriends club', 'pokemon sword', 'bullet train',
  -- perfumes and colours
  'flower bomb', 'spice bomb', 'cherry bomb', 'tobacco vanille', 'tobacco oud', 'tobacco leather', 'tobacco brown', 'tobacco suede',
  -- everyday things
  'nerf gun', 'water gun', 'massage gun', 'kitchen knife', 'chef knife', 'chefs knife', 'butter knife', 'knife block',
  'whiskey glass', 'whisky glass', 'whiskey decanter', 'whisky decanter', 'cigarette case', 'cigar case', 'cigarette lighter',
  'bullet journal', 'bootleg jeans', 'bootleg pants', 'bootleg trousers', 'bootleg denim',
  -- a shop's own name for the fan version of a team's kit
  'replica jersey', 'replica kit', 'replica helmet', 'replica championship belt', 'replica title belt'
])
on conflict (phrase) do nothing;

-- What a request asks for: {"result": "ok" | "check" | "stop", "words": [...]}
create or replace function public.check_words(p_title text, p_brand text, p_notes text, p_links text[], p_kind text, p_world text, p_product text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_brand text := public.plain_words(p_brand);
  -- the brand on both sides, so "Replica" by "Maison Margiela" reads as its name
  v_name text := ' ' || v_brand || ' ' || public.plain_words(p_title) || ' ' || v_brand || ' ';
  v_notes text := ' ' || public.plain_words(p_notes) || ' ';
  v_links text := ' ' || public.plain_words(array_to_string(p_links, ' ')) || ' ';
  v_margiela boolean := v_name ~ ' margiela '; -- "Replica" is one of its lines
  v_soft_name boolean; -- the name itself says it's a print, a jersey, a toy...
  v_soft boolean;      -- so it may only sound like something we can't source
  v_wear boolean;      -- the name says it's clothes, art or merch
  v_easy boolean;      -- or something close: a ring, a toy, any shoe
  v_no text;
  w record;
  v_pat text;
  v_real boolean;
  v_words text[] := '{}';
  v_result text := 'ok';
  v_hit text;
begin
  v_soft_name := v_name ~ ' (t shirt|tshirt|tee|shirt|hoodie|sweater|sweatshirt|crewneck|jacket|coat|jersey|kit|pants|jeans|shorts|cap|hat|beanie|socks|dress|skirt|scarf|helmet|belt|trophy|prop|costume|cosplay|figure|figurine|toy|lego|bearbrick|print|poster|painting|sculpture|artwork|art|canvas|photo|book|magazine|manga|comic|album|vinyl|cd|sticker|pin|patch|keychain|keyring|necklace|pendant|chain|charm|ring|earring|merch|skateboard|deck|rug|mug|pillow|case|holder|candle|card)s? ';
  v_soft := v_soft_name
    or p_kind in ('shoes', 'clothing', 'bag', 'watch', 'jewellery')
    or p_world in ('art', 'anime', 'cosplay', 'collectibles');
  -- "case", "card", "kit" or "patch" aren't here: a case of vodka, a nicotine patch
  v_wear := v_name ~ ' (t shirt|tshirt|tee|shirt|longsleeve|long sleeve|tank top|polo|hoodie|hoody|sweater|sweatshirt|sweatpants|crewneck|jumper|knitwear|cardigan|fleece|jacket|coat|parka|windbreaker|vest|blazer|suit|tracksuit|jersey|pants|trousers|jeans|shorts|hat|beanie|snapback|sock|dress|skirt|scarf|bandana|glove|sunglasses|shoe|sneaker|boot|loafer|slides|heels|backpack|tote|wallet|helmet|costume|cosplay|figure|figurine|lego|bearbrick|(?<! 3d )print|poster|painting|sculpture|artwork|art|canvas|magazine|manga|comic|album|vinyl|cd|dvd|sticker|merch|skateboard|rug|mug|pillow)s? ';
  v_easy := v_wear
    or v_name ~ ' (keychain|keyring|necklace|pendant|chain|charm|ring|earring|bracelet|cufflink|belt|pin|toy|prop|cap)s? '
    or p_kind in ('shoes', 'clothing', 'bag', 'watch', 'jewellery')
    or p_world in ('art', 'anime', 'cosplay');

  -- a piece from our app, as it is there
  if exists (
    select 1 from public.items i
    where i.id::text = p_product and i.state = 'published'
      and public.plain_words(i.name) = public.plain_words(p_title)
      and v_brand in ('', public.plain_words(i.brand))
  ) then
    v_name := ' ';
  end if;

  -- everyday sentences in the notes, unless they say a copy is okay
  if v_notes !~ ' (ok|okay|fine|cool|mind|care|matter|problem|alright|happy|even|prefer|same|another one|want another) ' then
    v_notes := regexp_replace(v_notes, '(?<= )(if|incase|in case|unless|worried|scared|afraid|nervous|careful|wary|beware|cautious|tired|sick|hate)( (about|of|that|this|the|a|an|any|it|its|is|be|being|getting|buying|receiving|might|could|turns|out|to|with|all|so|many|there|are|they|theyre))* (not authentic|non authentic|(fake|replica|rep|knockoff|counterfeit|dupe|bootleg)s?)(?= )', '', 'g');
    v_notes := regexp_replace(v_notes, '(?<= )(i|ive|we|weve|already)( (was|got|had|have|been|bought|received|sold|sent|given))+( (a|an|some|one))? (fake|replica|rep|knockoff|counterfeit)s?( one)?(?= )', '', 'g');
    v_notes := regexp_replace(v_notes, '(?<= )(too many|so many|lots of|a lot of)( (the|these|bad))* (fake|replica|rep|knockoff|counterfeit|dupe)s?(?= )', '', 'g');
    v_notes := regexp_replace(v_notes, '(?<= )(dont|not|no|never|nothing|anything|avoid)( (want|accept|send|buy|me|a|an|any|anything|thats|that|is|its))* (not|non) authentic(?= )', '', 'g');
  end if;
  -- "nothing stolen", "smoke free home, no cigarettes"
  v_notes := regexp_replace(v_notes, '(?<= )(no|not|non|never|nothing|without|isnt|wasnt)( (a|any|been|be|smell|of|like|or|and|smoke|smoking|cigarettes?|vapes?|weed|tobacco))* (stolen|cigarette|vape|weed|tobacco|nicotine)s?(?= )', '', 'g');

  -- take out what's fine, but never out of "a good replica jersey"
  for w in select i.phrase from public.item_words i where i.level = 'fine' order by char_length(i.phrase) desc loop
    v_pat := public.word_pattern(w.phrase);
    if w.phrase ~ '^replica ' and v_name || v_notes ~ ' (1 1|1 to 1|good|best|cheap|quality|grade|perfect|exact|budget) replica ' then
      continue;
    end if;
    v_name := regexp_replace(v_name, v_pat, '', 'g');
    v_notes := regexp_replace(v_notes, v_pat, '', 'g');
    v_links := regexp_replace(v_links, v_pat, '', 'g');
  end loop;
  -- and "no fakes", "I don't want a replica"
  v_no := '(?<= )(no|not|non|never|without|avoid|dont|doesnt|isnt|wont|zero)( (a|an|any|the|want|wanting|accept|accepting|interested|in|into|looking|for|be|buy|buying|send|sell|me|you|or|and|copy|copies|knockoffs?|counterfeits?|bootlegs?|dupes?|reps?|fakes?|replicas?))* (knockoff|counterfeit|bootleg|dupe|rep|fake|replica)s?(?= )(?! (is|are|ok|okay|fine|id|passport|money))';
  v_name := regexp_replace(v_name, v_no, '', 'g');
  v_notes := regexp_replace(v_notes, v_no, '', 'g');

  for w in select i.phrase, i.level from public.item_words i where i.level <> 'fine' loop
    v_pat := public.word_pattern(w.phrase);
    v_hit := null;
    if w.phrase = 'replica' and v_margiela then
      continue;
    end if;
    -- these mean the same on a jacket: real ivory, a stolen piece, a fake ID,
    -- a gift card, a shop that sells copies
    v_real := w.phrase ~ '^(real|live|fake|counterfeit|stolen|rhino|elephant|gift|prepaid|sex|vibrator|reps|dupe|bootleg|dhgate|pandabuy|weidian|yupoo)( |$)';
    if v_name ~ v_pat then
      v_hit := case
        -- a few words that ask for a copy are clear; one word can be a name
        when w.level = 'copy' and w.phrase ~ ' ' then 'stop'
        when w.level = 'copy' then case when v_soft_name or p_world in ('art', 'anime', 'cosplay', 'collectibles') then 'check' else 'stop' end
        when not v_real and (v_wear or (v_easy and w.level = 'check')) then null
        when w.level = 'check' or v_soft then 'check'
        else 'stop' end;
    elsif v_notes ~ v_pat then
      v_hit := case
        when w.level = 'copy' and w.phrase ~ ' ' then 'stop'
        when w.level = 'check' and v_easy and not v_real then null
        else 'check' end;
    elsif v_links ~ v_pat then
      -- a link's words are the shop's, not the client's
      v_hit := case when w.level <> 'copy' and v_easy and not v_real then null else 'check' end;
    end if;
    if v_hit is not null then
      v_words := v_words || w.phrase;
      v_result := case when 'stop' in (v_hit, v_result) then 'stop' else 'check' end;
    end if;
  end loop;
  return jsonb_build_object('result', v_result, 'words', to_jsonb((select coalesce(array_agg(x order by x), '{}') from unnest(v_words) x)));
end;
$$;
