-- Enum values for trust and safety (the next migration uses them).
--
-- Postgres can't use a new enum value in the transaction that adds it, outside function
-- bodies that run later. Constraints and policies in the next migration name these
-- values, so they're added here, in a migration of their own.

-- A moderator took the listing down, or its seller's account was suspended or banned.
-- Only staff and the seller can see it.
alter type public.listing_status add value 'removed';

alter type public.notification_kind add value 'listing_removed';
alter type public.notification_kind add value 'listing_restored';
alter type public.notification_kind add value 'report_resolved';
alter type public.notification_kind add value 'account_status';
alter type public.notification_kind add value 'dispute_resolved';
alter type public.notification_kind add value 'handoff_unlocked';
