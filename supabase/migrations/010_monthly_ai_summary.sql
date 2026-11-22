-- Explicit expense-analysis metadata. Existing records stay unconfirmed until reviewed.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS expense_purpose text NOT NULL DEFAULT 'unconfirmed'
    CHECK (expense_purpose IN ('daily', 'temporary', 'unconfirmed')),
  ADD COLUMN IF NOT EXISTS is_family_support boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.monthly_summary(
  p_month date,
  p_jpy_per_cny numeric
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_month_start date := date_trunc('month', p_month)::date;
  v_next_month date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_previous_month date := (date_trunc('month', p_month) - interval '1 month')::date;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_month IS NULL OR p_jpy_per_cny IS NULL OR p_jpy_per_cny <= 0 THEN
    RAISE EXCEPTION 'A valid month and JPY per CNY rate are required';
  END IF;

  WITH month_rows AS (
    SELECT
      t.id,
      t.title,
      t.notes,
      t.occurred_on,
      t.type AS transaction_type,
      COALESCE(c.name, t.category, '未分类') AS category_name,
      t.currency,
      t.expense_purpose,
      t.is_family_support,
      t.transfer_received_amount,
      abs(t.amount) * CASE WHEN t.currency = 'CNY' THEN p_jpy_per_cny ELSE 1 END AS amount_jpy,
      CASE
        WHEN t.type = 'transfer' AND t.transfer_received_amount IS NOT NULL THEN t.transfer_received_amount
        ELSE abs(t.amount) * CASE WHEN t.currency = 'CNY' THEN 1 ELSE 1 / p_jpy_per_cny END
      END AS amount_cny_equivalent
    FROM public.transactions t
    LEFT JOIN public.categories c ON c.id = t.category_id
    WHERE t.user_id = v_user_id
      AND (t.type = 'expense' OR (t.type = 'transfer' AND t.is_family_support = true))
      AND t.occurred_on >= v_month_start
      AND t.occurred_on < v_next_month
  ),
  prior_daily AS (
    SELECT round(COALESCE(sum(abs(t.amount) * CASE WHEN t.currency = 'CNY' THEN p_jpy_per_cny ELSE 1 END), 0), 0) AS total_jpy
    FROM public.transactions t
    WHERE t.user_id = v_user_id
      AND t.type = 'expense'
      AND COALESCE(t.is_family_support, false) = false
      AND t.expense_purpose = 'daily'
      AND t.occurred_on >= v_previous_month
      AND t.occurred_on < v_month_start
  ),
  category_rows AS (
    SELECT
      category_name,
      round(COALESCE(sum(amount_jpy) FILTER (WHERE expense_purpose = 'daily'), 0), 0) AS daily_jpy,
      count(*) FILTER (WHERE expense_purpose = 'daily') AS daily_count,
      round(COALESCE(sum(amount_jpy) FILTER (WHERE expense_purpose = 'temporary'), 0), 0) AS oneoff_jpy,
      count(*) FILTER (WHERE expense_purpose = 'temporary') AS oneoff_count,
      round(COALESCE(sum(amount_jpy) FILTER (WHERE expense_purpose = 'unconfirmed'), 0), 0) AS unconfirmed_jpy,
      count(*) FILTER (WHERE expense_purpose = 'unconfirmed') AS unconfirmed_count
    FROM month_rows
    WHERE is_family_support = false
    GROUP BY category_name
  ),
  aggregates AS (
    SELECT
      COALESCE(sum(amount_jpy) FILTER (WHERE is_family_support = false AND expense_purpose = 'daily'), 0) AS daily_total,
      count(*) FILTER (WHERE is_family_support = false AND expense_purpose = 'daily') AS daily_count,
      COALESCE(sum(amount_jpy) FILTER (WHERE is_family_support = false AND expense_purpose = 'temporary'), 0) AS oneoff_total,
      count(*) FILTER (WHERE is_family_support = false AND expense_purpose = 'temporary') AS oneoff_count,
      COALESCE(sum(amount_jpy) FILTER (WHERE is_family_support = false AND expense_purpose = 'unconfirmed'), 0) AS unconfirmed_total,
      count(*) FILTER (WHERE is_family_support = false AND expense_purpose = 'unconfirmed') AS unconfirmed_count,
      COALESCE(sum(amount_jpy) FILTER (WHERE is_family_support = true), 0) AS family_total_jpy,
      COALESCE(sum(amount_cny_equivalent) FILTER (WHERE is_family_support = true), 0) AS family_total_cny,
      count(*) FILTER (WHERE is_family_support = true) AS family_count,
      count(*) AS transaction_count
    FROM month_rows
  ),
  biggest AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'date', occurred_on,
      'title', title,
      'notes', notes,
      'amount_jpy', round(amount_jpy, 0),
      'category', category_name,
      'transaction_type', transaction_type,
      'expense_purpose', expense_purpose,
      'is_family_support', is_family_support
    ) ORDER BY amount_jpy DESC, occurred_on ASC), '[]'::jsonb) AS rows
    FROM (SELECT * FROM month_rows ORDER BY amount_jpy DESC, occurred_on ASC LIMIT 10) top_rows
  ),
  category_json AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'category', category_name,
      'daily_total', daily_jpy,
      'daily_count', daily_count,
      'oneoff_total', oneoff_jpy,
      'oneoff_count', oneoff_count,
      'unconfirmed_total', unconfirmed_jpy,
      'unconfirmed_count', unconfirmed_count
    ) ORDER BY category_name), '[]'::jsonb) AS rows
    FROM category_rows
  )
  SELECT jsonb_build_object(
    'month', to_char(v_month_start, 'YYYY-MM'),
    'daily_total', round(a.daily_total, 0),
    'daily_count', a.daily_count,
    'oneoff_total', round(a.oneoff_total, 0),
    'oneoff_count', a.oneoff_count,
    'unconfirmed', jsonb_build_object(
      'total', round(a.unconfirmed_total, 0),
      'count', a.unconfirmed_count,
      'percent', CASE WHEN a.daily_total + a.oneoff_total + a.unconfirmed_total = 0 THEN 0
        ELSE round(a.unconfirmed_total * 100 / (a.daily_total + a.oneoff_total + a.unconfirmed_total), 1) END
    ),
    'family', jsonb_build_object(
      'total_jpy', round(a.family_total_jpy, 0),
      'total_cny', round(a.family_total_cny, 2),
      'count', a.family_count,
      'budget_status', CASE WHEN round(a.family_total_cny, 2) > 2000 THEN 'over' ELSE 'within' END,
      'budget_difference_cny', abs(round(a.family_total_cny - 2000, 2))
    ),
    'by_category', cj.rows,
    'top_entries', b.rows,
    'prev_month_daily', p.total_jpy,
    'daily_mom_status', CASE
      WHEN round(a.daily_total, 0) > p.total_jpy THEN 'up'
      WHEN round(a.daily_total, 0) < p.total_jpy THEN 'down'
      ELSE 'unchanged'
    END,
    'daily_mom_difference', abs(round(a.daily_total, 0) - p.total_jpy),
    'daily_budget_status', CASE WHEN round(a.daily_total, 0) > 150000 THEN 'over' ELSE 'within' END,
    'daily_budget_difference', abs(round(a.daily_total, 0) - 150000),
    'budget', jsonb_build_object(
      'monthly_total', 150000,
      'family_cny', 2000
    ),
    'transaction_count', a.transaction_count
  ) INTO v_result
  FROM aggregates a
  CROSS JOIN prior_daily p
  CROSS JOIN biggest b
  CROSS JOIN category_json cj;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.monthly_summary(date, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.monthly_summary(date, numeric) TO authenticated;
