-- Card disputes (chargebacks): staff record the bank's decision.
--
-- When a buyer disputes the card payment with their bank, Stripe's charge.dispute.created
-- webhook calls record_chargeback. If the seller hasn't been paid yet, that holds the order
-- as 'disputed'. Nothing could end that hold: the console's decisions need a Buyer
-- Protection dispute, and Stripe can't refund a payment the bank is disputing. Staff answer
-- the chargeback in Stripe's Dashboard, and when Stripe reports the bank's decision, an
-- admin records it here:
--   'won'   the bank sided with Cirqlu, or an inquiry closed without a chargeback: the
--           payment stands, and the order goes back to where it was (paid, handed off or
--           released), or waits for its Buyer Protection dispute if the buyer opened one.
--   'lost'  the bank gave the buyer their money back from Cirqlu's Stripe balance: the order
--           ends refunded without a Stripe refund, and the seller isn't paid.

alter table public.orders
  drop constraint orders_cancel_reason_check,
  add constraint orders_cancel_reason_check check (cancel_reason in (
    'buyer_cancelled', 'seller_cancelled', 'payment_timeout', 'no_handoff',
    'paid_after_cancel', 'dispute_refund', 'admin_refund', 'listing_removed', 'account_closed',
    'chargeback_lost'));

alter table public.moderation_actions
  drop constraint moderation_actions_action_check,
  add constraint moderation_actions_action_check check (action in (
    'close_report', 'remove_listing', 'restore_listing', 'clear_flag', 'remove_message',
    'suspend_user', 'ban_user', 'reactivate_user', 'unlock_handoff', 'resolve_dispute',
    'refund_order', 'update_fees', 'update_campus', 'close_chargeback'));

-- The Stripe dispute id of the order's card dispute that the bank hasn't decided yet (as
-- far as Cirqlu knows), or null. A 'chargeback_closed' event with the same dispute id
-- closes it.
create function private.open_chargeback(p_order_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(e.data ->> 'dispute_id', '')
    from public.order_events as e
   where e.order_id = p_order_id
     and e.event = 'chargeback'
     and not exists (
       select 1 from public.order_events as c
        where c.order_id = p_order_id
          and c.event = 'chargeback_closed'
          and c.data ->> 'dispute_id' is not distinct from e.data ->> 'dispute_id')
   order by e.id desc
   limit 1;
$$;

-- Records the bank's decision on an order's open card dispute. Admins only: it decides who
-- keeps the money. Returns the order's status afterwards.
create function public.admin_close_chargeback(
  p_order_id uuid, p_outcome text, p_note text default null
)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_note text := nullif(trim(p_note), '');
  v_order public.orders;
  v_dispute_id text;
  v_amount integer;
  v_status public.order_status;
begin
  perform private.staff_role(true);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  v_dispute_id := private.open_chargeback(p_order_id);
  if v_dispute_id is null then
    raise exception 'This order has no open card dispute.' using errcode = '22023';
  end if;
  if p_outcome is null or p_outcome not in ('won', 'lost') then
    raise exception 'Choose who the bank sided with.' using errcode = '22023';
  end if;
  if v_note is null then
    raise exception 'Write a note on the decision.' using errcode = '22023';
  end if;

  -- What the bank took back, as Stripe reported it.
  select least(coalesce((e.data ->> 'amount_cents')::integer, v_order.total_cents),
               v_order.total_cents)
    into v_amount
    from public.order_events as e
   where e.order_id = p_order_id and e.event = 'chargeback'
     and coalesce(e.data ->> 'dispute_id', '') = v_dispute_id
   order by e.id desc
   limit 1;

  perform private.log_order_event(p_order_id, v_me, 'chargeback_closed',
    jsonb_build_object('dispute_id', nullif(v_dispute_id, ''), 'outcome', p_outcome,
                       'amount_cents', v_amount));

  if p_outcome = 'lost' then
    -- The money left Cirqlu's Stripe balance, whatever the order's state.
    insert into public.ledger_entries (order_id, user_id, kind, amount_cents, stripe_object_id)
    values (p_order_id, v_order.buyer_id, 'refund', -v_amount,
            coalesce(nullif(v_dispute_id, ''), 'chargeback-' || p_order_id))
    on conflict do nothing;

    -- An order the chargeback held ends here. One that had already paid the seller or ended
    -- stays as it is: Cirqlu bears that loss.
    if v_order.status = 'disputed' then
      update public.orders
         set status = 'refunded', cancel_reason = 'chargeback_lost', refund_cents = v_amount,
             refunded_at = now(), refund_issued_at = now(), updated_at = now()
       where id = p_order_id
      returning * into v_order;
      if v_order.handed_off_at is null then
        -- The seller still has the item, so it goes back on sale, as after a refund before
        -- the handoff. A suspended or banned seller's listing stays down.
        perform private.restock(v_order);
        update public.listings
           set status_before_removal = status, status = 'removed', removed_at = now(),
               removed_reason = 'The seller''s account isn''t active.', removal_kind = 'account'
         where id = v_order.listing_id and status = 'active'
           and exists (select 1 from public.profiles
                        where id = v_order.seller_id and status <> 'active');
      else
        perform private.settle_listing(v_order);
      end if;
      update public.disputes
         set status = 'resolved', resolution = 'refund', resolved_by = v_me, resolved_at = now(),
             resolution_note = left(v_note, 1000)
       where order_id = p_order_id and status = 'open';
      perform private.notify_order(v_order, v_order.buyer_id, 'order_refunded', 'Order closed',
        format('Your bank returned %s for %s, so this order is closed.',
               public.format_usd(v_amount), v_order.title));
      perform private.notify_order(v_order, v_order.seller_id, 'order_refunded', 'Payment reversed',
        format('The buyer''s bank reversed the payment for %s, so it won''t be paid out.',
               v_order.title));
      perform private.order_notice(v_order, 'order_refunded',
        'The buyer''s bank reversed the card payment, so this order is closed.');
    end if;

  elsif v_order.status = 'disputed'
        and not exists (select 1 from public.disputes where order_id = p_order_id and status = 'open') then
    -- The payment stands. The order picks up where the chargeback stopped it: a transfer
    -- that was due goes out, and deadlines that passed meanwhile apply at the next run of
    -- the advance-orders job.
    v_status := case
      when v_order.released_at is not null then 'released'::public.order_status
      when v_order.handed_off_at is not null then 'handed_off'::public.order_status
      else 'paid'::public.order_status
    end;
    update public.orders set status = v_status, updated_at = now() where id = p_order_id
    returning * into v_order;
  end if;

  perform private.log_moderation('close_chargeback', v_note, null, v_order.listing_id, null, null,
    p_order_id, v_order.campus_id,
    jsonb_build_object('outcome', p_outcome, 'dispute_id', nullif(v_dispute_id, ''),
                       'amount_cents', v_amount));
  return v_order.status;
end;
$$;

create or replace function public.admin_resolve_dispute(
  p_order_id uuid, p_resolution text, p_refund_cents integer default null, p_note text default null
)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_note text := nullif(trim(p_note), '');
  v_order public.orders;
  v_dispute public.disputes;
begin
  perform private.staff_role(true);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  select * into v_dispute from public.disputes where order_id = p_order_id for update;
  if v_order.status <> 'disputed' or v_dispute.id is null or v_dispute.status <> 'open' then
    raise exception 'This order has no open dispute.' using errcode = '22023';
  end if;
  -- Stripe can't refund a payment the bank is disputing, and paying the seller now could
  -- send out money the bank takes back.
  if private.open_chargeback(p_order_id) is not null then
    raise exception 'The buyer''s bank is deciding a card dispute on this payment. Record the bank''s decision first.'
      using errcode = '22023';
  end if;
  if v_note is null then
    raise exception 'Write a note on the decision.' using errcode = '22023';
  end if;

  if p_resolution = 'refund' then
    update public.orders
       set status = 'refunded', cancel_reason = 'dispute_refund', refund_cents = total_cents,
           refunded_at = now(), updated_at = now()
     where id = p_order_id
    returning * into v_order;
    perform private.settle_listing(v_order);
    perform private.log_order_event(p_order_id, v_me, 'refunded',
      jsonb_build_object('reason', 'dispute_refund', 'amount_cents', v_order.total_cents));
    perform private.notify_order(v_order, v_order.buyer_id, 'dispute_resolved', 'Refund approved',
      format('Cirqlu refunded your %s for %s. It reaches your card in 5 to 10 days.',
             public.format_usd(v_order.total_cents), v_order.title));
    perform private.notify_order(v_order, v_order.seller_id, 'dispute_resolved', 'Problem report decided',
      format('Cirqlu looked into the problem with %s and refunded the buyer.', v_order.title));
    perform private.order_notice(v_order, 'dispute_resolved',
      'Cirqlu looked into the problem and refunded the buyer.');

  elsif p_resolution = 'partial_refund' then
    if p_refund_cents is null or p_refund_cents < 1 or p_refund_cents >= v_order.seller_payout_cents then
      raise exception 'A partial refund is from $0.01 to %.',
        public.format_usd(v_order.seller_payout_cents - 1) using errcode = '22023';
    end if;
    update public.orders
       set seller_refund_cents = p_refund_cents, refund_cents = p_refund_cents, updated_at = now()
     where id = p_order_id;
    perform private.log_order_event(p_order_id, v_me, 'partial_refund',
      jsonb_build_object('amount_cents', p_refund_cents));
    -- Pays the seller what's left and tells them.
    perform private.release_order(p_order_id, v_me);
    select * into v_order from public.orders where id = p_order_id;
    perform private.notify_order(v_order, v_order.buyer_id, 'dispute_resolved', 'Partial refund approved',
      format('Cirqlu refunded %s of what you paid for %s. It reaches your card in 5 to 10 days.',
             public.format_usd(p_refund_cents), v_order.title));
    perform private.order_notice(v_order, 'dispute_resolved',
      format('Cirqlu looked into the problem: the buyer gets %s back.', public.format_usd(p_refund_cents)));

  elsif p_resolution = 'release' then
    perform private.release_order(p_order_id, v_me);
    select * into v_order from public.orders where id = p_order_id;
    perform private.notify_order(v_order, v_order.buyer_id, 'dispute_resolved', 'Problem report decided',
      format('Cirqlu looked into the problem with %s and released the payment to the seller.',
             v_order.title));

  else
    raise exception 'Choose refund, partial refund or release.' using errcode = '22023';
  end if;

  update public.disputes
     set status = 'resolved', resolution = p_resolution, resolved_by = v_me, resolved_at = now(),
         resolution_note = left(v_note, 1000)
   where id = v_dispute.id;
  perform private.log_moderation('resolve_dispute', v_note, null, v_order.listing_id, null, null,
    p_order_id, v_order.campus_id,
    jsonb_build_object('resolution', p_resolution, 'refund_cents', v_order.refund_cents));
  return v_order.status;
end;
$$;

-- Staff also read the chat of an order with a card dispute: it's the evidence the bank asks
-- for, even after the seller was paid.
create or replace function private.staff_can_read_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_staff() and exists (
    select 1 from public.conversations as c
     where c.id = p_conversation_id
       and (
         exists (
           select 1 from public.reports as r
            where r.conversation_id = c.id
               or (r.reporter_id in (c.buyer_id, c.seller_id)
                   and r.reported_user_id in (c.buyer_id, c.seller_id)))
         or exists (
           select 1 from public.orders as o
            where o.conversation_id = c.id
              and (o.status = 'disputed' or o.handoff_locked
                   or exists (select 1 from public.disputes as d where d.order_id = o.id)
                   or exists (select 1 from public.order_events as e
                               where e.order_id = o.id and e.event = 'chargeback')))
       )
  );
$$;

revoke execute on function private.open_chargeback(uuid) from public, anon, authenticated;
revoke execute on function public.admin_close_chargeback(uuid, text, text) from public, anon;
-- It checks the caller is an admin.
grant execute on function public.admin_close_chargeback(uuid, text, text) to authenticated;
