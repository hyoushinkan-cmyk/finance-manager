-- Preserve both sides of a cross-currency transfer.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS transfer_received_amount numeric,
  ADD COLUMN IF NOT EXISTS transfer_exchange_rate numeric;
