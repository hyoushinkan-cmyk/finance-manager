-- A monthly recurring rule can create at most one transaction for a date.
-- This protects against simultaneous app loads in multiple tabs/devices.
CREATE UNIQUE INDEX IF NOT EXISTS transactions_recurring_rule_date_uidx
  ON public.transactions (recurring_rule_id, occurred_on)
  WHERE recurring_rule_id IS NOT NULL;
