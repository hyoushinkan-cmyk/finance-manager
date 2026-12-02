-- PostgREST upsert targets the column pair without a predicate.
-- Replace the partial unique index with a full unique index so that
-- ON CONFLICT (recurring_rule_id, occurred_on) can infer it.
-- PostgreSQL unique indexes allow multiple NULL recurring_rule_id values.
DROP INDEX IF EXISTS public.transactions_recurring_rule_date_uidx;

CREATE UNIQUE INDEX transactions_recurring_rule_date_uidx
  ON public.transactions (recurring_rule_id, occurred_on);
