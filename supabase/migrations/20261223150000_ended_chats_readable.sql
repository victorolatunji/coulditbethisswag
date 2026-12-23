-- Ended deals: the whole chat stays readable, as view only, for both the
-- client and the shopper (this replaces the 17 Dec rule that hid typed
-- messages once a deal ended). Sending still needs an active deal (the
-- "members send" policy), and chat guard hiding is unchanged: messages
-- are saved with the hidden parts already masked.
drop policy "messages: members read" on public.messages;
create policy "messages: members read" on public.messages
  for select to authenticated
  using (public.is_admin() or public.is_deal_member(deal_id));

-- the app's name is CouldItBeThis
create or replace function public.close_deal(p_deal uuid, p_outcome public.deal_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal is already closed';
  end if;
  if p_outcome <> 'completed' then
    raise exception 'To cancel, use Cancel. Refunds after shipping go through Report a problem.';
  end if;
  if v_deal.payout_hold then
    raise exception 'A problem report is open on this deal. Our team will decide first.';
  end if;
  if not public.is_admin() and not (v_deal.client_id = (select auth.uid()) and v_deal.stage = 'delivered') then
    raise exception 'Not allowed';
  end if;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Deal finished. Thanks for using CouldItBeThis.');
  update public.deals set status = 'completed', end_reason = 'completed', closed_at = now() where id = p_deal;
end;
$$;

update public.messages
set body = replace(body, 'CouldItBeThisSWAG', 'CouldItBeThis')
where kind = 'system' and body like '%CouldItBeThisSWAG%';
