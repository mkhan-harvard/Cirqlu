-- Enum values for promoted listings (the next migration uses them).
--
-- Postgres can't use a new enum value in the transaction that adds it, so they come in a
-- migration of their own.

-- A seller's promotion ran its 7 days. The notification says how it did.
alter type public.notification_kind add value 'promotion_ended';
