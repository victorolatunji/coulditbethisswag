-- Our team's replies say which deal they're about, like the person's own
-- messages do, so the chat can be shown in sections.

-- The old one goes: two versions would make a call without p_deal unclear.
-- Pages opened before this still work: without p_deal it's a General reply.
drop function public.team_reply(uuid, text, text[]);

create function public.team_reply(p_chat uuid, p_body text, p_photos text[] default '{}', p_deal uuid default null)
returns public.support_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.support_chats;
  v_body text := btrim(coalesce(p_body, ''));
  v_photos text[];
  v_out public.support_messages;
  v_more boolean;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into c from public.support_chats where id = p_chat for update;
  if not found then
    raise exception 'This chat is gone.';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'That message is too long.';
  end if;
  v_photos := public.check_support_photos(c.user_id, p_photos);
  if v_body = '' and cardinality(v_photos) = 0 then
    raise exception 'Write a message first.';
  end if;
  if p_deal is not null and not exists (
    select 1 from public.deals d
    where d.id = p_deal and c.user_id = case when c.side = 'client' then d.client_id else d.shopper_id end
  ) then
    raise exception 'That deal isn''t theirs.';
  end if;

  -- something new about another deal, not seen yet: the chat still waits
  v_more := exists (
    select 1 from public.support_messages m
    where m.chat_id = c.id and not m.from_team and m.kind = 'user' and m.id > c.team_read_id and m.deal_id is distinct from p_deal
  );
  insert into public.support_messages (chat_id, from_team, deal_id, body, photos) values (c.id, true, p_deal, v_body, v_photos) returning * into v_out;
  update public.support_chats
  set last_at = now(),
      waiting_since = case when v_more then waiting_since end,
      team_read_id = case when v_more then team_read_id else v_out.id end
  where id = c.id;
  perform public.queue_push(c.user_id, c.side, 'CouldItBeThis replied', 'Open your chat with our team',
    case when c.side = 'shopper' then '/shopper/profile?team' else '/me?team' end, 'team-' || c.side, null, 'team');
  return v_out;
end;
$$;

revoke execute on function public.team_reply(uuid, text, text[], uuid) from public, anon, authenticated;
grant execute on function public.team_reply(uuid, text, text[], uuid) to authenticated;

-- Once: earlier replies get the deal of the message they came after. Only
-- replies with no deal, only that tag. No text changes, nothing is removed.
update public.support_messages m
set deal_id = q.deal_id
from (
  select r.id, (
    select p.deal_id from public.support_messages p
    where p.chat_id = r.chat_id and p.id < r.id and not p.from_team
    order by p.id desc limit 1
  ) as deal_id
  from public.support_messages r
  where r.from_team and r.deal_id is null
) q
where q.id = m.id and q.deal_id is not null;
