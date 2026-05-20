-- ============================================
-- Comprehensive Financial Tracking System
-- ============================================

-- 1. Add type column to existing payment_methods table if not exists
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'payment_methods' AND column_name = 'type') THEN
        ALTER TABLE payment_methods ADD COLUMN type VARCHAR(20) DEFAULT 'cash_like' CHECK (type IN ('cash_like', 'bank'));
    END IF;
END $$;

-- Insert default payment methods if not exist
INSERT INTO payment_methods (name, type, is_active) VALUES
    ('Cash', 'cash_like', true),
    ('Card', 'cash_like', true),
    ('Bank Transfer', 'bank', true),
    ('Mobile Wallet', 'bank', true)
ON CONFLICT DO NOTHING;

-- 2. Create financial summary view (aggregates all data)
CREATE OR REPLACE VIEW financial_summary_view AS
SELECT 
    s.id as store_id,
    s.name_en as store_name,
    s.created_at as store_created
FROM stores s
WHERE s.is_active = true;

-- 3. Function to get comprehensive financial data for date range
CREATE OR REPLACE FUNCTION get_financial_summary(
    p_store_id UUID,
    p_date_from DATE,
    p_date_to DATE,
    p_employee_id UUID DEFAULT NULL
)
RETURNS TABLE (
    total_cash_sales NUMERIC(15,2),
    total_transfer_sales NUMERIC(15,2),
    total_card_sales NUMERIC(15,2),
    total_installdown_payments NUMERIC(15,2),
    total_collections NUMERIC(15,2),
    total_expenses NUMERIC(15,2),
    total_returns NUMERIC(15,2),
    total_handed_over NUMERIC(15,2),
    expected_cash NUMERIC(15,2),
    actual_cash NUMERIC(15,2),
    missing_amount NUMERIC(15,2),
    more_amount NUMERIC(15,2),
    opening_balance NUMERIC(15,2),
    closing_balance NUMERIC(15,2)
) AS $$
DECLARE
    v_cash_sales NUMERIC(15,2) := 0;
    v_transfer_sales NUMERIC(15,2) := 0;
    v_card_sales NUMERIC(15,2) := 0;
    v_inst_down NUMERIC(15,2) := 0;
    v_collections NUMERIC(15,2) := 0;
    v_expenses NUMERIC(15,2) := 0;
    v_returns NUMERIC(15,2) := 0;
    v_handed_over NUMERIC(15,2) := 0;
    v_opening_bal NUMERIC(15,2) := 0;
    v_hist_cash_sales NUMERIC(15,2) := 0;
    v_hist_inst_down NUMERIC(15,2) := 0;
    v_hist_collections NUMERIC(15,2) := 0;
    v_hist_expenses NUMERIC(15,2) := 0;
    v_hist_returns NUMERIC(15,2) := 0;
    v_hist_handovers NUMERIC(15,2) := 0;
BEGIN
    -- ===== GET OPENING BALANCE FROM PREVIOUS DAY =====
    -- Get historical cash sales before date_from
    SELECT COALESCE(SUM(total_amount), 0) INTO v_hist_cash_sales
    FROM sales
    WHERE store_id = p_store_id
    AND status = 'completed'
    AND sale_type = 'cash'
    AND created_at < p_date_from
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Get historical installment down payments
    SELECT COALESCE(SUM(down_payment), 0) INTO v_hist_inst_down
    FROM sales
    WHERE store_id = p_store_id
    AND sale_type = 'installment'
    AND created_at < p_date_from
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Get historical collections
    SELECT COALESCE(SUM(ip.amount), 0) INTO v_hist_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    WHERE s.store_id = p_store_id
    AND ip.payment_date < p_date_from
    AND (p_employee_id IS NULL OR ip.received_by = p_employee_id);

    -- Get historical expenses
    SELECT COALESCE(SUM(amount), 0) INTO v_hist_expenses
    FROM expenses
    WHERE store_id = p_store_id
    AND expense_date < p_date_from
    AND status = 'approved'
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Get historical returns
    SELECT COALESCE(SUM(total_amount), 0) INTO v_hist_returns
    FROM sales_returns
    WHERE store_id = p_store_id
    AND created_at < p_date_from
    AND (p_employee_id IS NULL OR returned_by = p_employee_id);

    -- Get historical handovers
    SELECT COALESCE(SUM(amount), 0) INTO v_hist_handovers
    FROM cash_handovers
    WHERE store_id = p_store_id
    AND handover_date < p_date_from
    AND status = 'accepted'
    AND (p_employee_id IS NULL OR employee_id = p_employee_id);

    v_opening_bal := v_hist_cash_sales + v_hist_inst_down + v_hist_collections - v_hist_expenses - v_hist_returns - v_hist_handovers;

    -- ===== GET CURRENT PERIOD DATA =====

    -- Cash Sales (non-installment, cash-like payments)
    SELECT COALESCE(SUM(total_amount), 0) INTO v_cash_sales
    FROM sales
    WHERE store_id = p_store_id
    AND status = 'completed'
    AND sale_type = 'cash'
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id)
    AND LOWER(COALESCE(payment_method, 'cash')) IN ('cash', 'card');

    -- Transfer Sales
    SELECT COALESCE(SUM(total_amount), 0) INTO v_transfer_sales
    FROM sales
    WHERE store_id = p_store_id
    AND status = 'completed'
    AND sale_type = 'cash'
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id)
    AND LOWER(COALESCE(payment_method, 'transfer')) = 'transfer';

    -- Card Sales (non-installment, card payments - technically cash-like)
    SELECT COALESCE(SUM(total_amount), 0) INTO v_card_sales
    FROM sales
    WHERE store_id = p_store_id
    AND status = 'completed'
    AND sale_type = 'cash'
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id)
    AND LOWER(COALESCE(payment_method, 'card')) = 'card';

    -- Installment Down Payments
    SELECT COALESCE(SUM(down_payment), 0) INTO v_inst_down
    FROM sales
    WHERE store_id = p_store_id
    AND sale_type = 'installment'
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Collections (installment payments)
    SELECT COALESCE(SUM(ip.amount), 0) INTO v_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    WHERE s.store_id = p_store_id
    AND ip.payment_date >= p_date_from
    AND ip.payment_date <= p_date_to
    AND (p_employee_id IS NULL OR ip.received_by = p_employee_id);

    -- Expenses
    SELECT COALESCE(SUM(amount), 0) INTO v_expenses
    FROM expenses
    WHERE store_id = p_store_id
    AND expense_date >= p_date_from
    AND expense_date <= p_date_to
    AND status = 'approved'
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Returns
    SELECT COALESCE(SUM(total_amount), 0) INTO v_returns
    FROM sales_returns
    WHERE store_id = p_store_id
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR returned_by = p_employee_id);

    -- Handed Over
    SELECT COALESCE(SUM(amount), 0) INTO v_handed_over
    FROM cash_handovers
    WHERE store_id = p_store_id
    AND handover_date >= p_date_from
    AND handover_date <= p_date_to
    AND status = 'accepted'
    AND (p_employee_id IS NULL OR employee_id = p_employee_id);

    -- Calculate expected and actual
    RETURN QUERY
    SELECT 
        v_cash_sales,
        v_transfer_sales,
        v_card_sales,
        v_inst_down,
        v_collections,
        v_expenses,
        v_returns,
        v_handed_over,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns AS expected_cash,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns - v_handed_over AS actual_cash,
        GREATEST(0, v_handed_over - (v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns)) AS missing_amount,
        GREATEST(0, (v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns) - v_handed_over) AS more_amount,
        v_opening_bal,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns - v_handed_over AS closing_balance;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Function to get daily breakdown by payment method
CREATE OR REPLACE FUNCTION get_daily_collections(
    p_store_id UUID,
    p_date DATE,
    p_employee_id UUID DEFAULT NULL
)
RETURNS TABLE (
    collection_date DATE,
    cash_sales NUMERIC(15,2),
    transfer_sales NUMERIC(15,2),
    card_sales NUMERIC(15,2),
    installment_down_payments NUMERIC(15,2),
    collections NUMERIC(15,2),
    total_collected NUMERIC(15,2)
) AS $$
BEGIN
    RETURN QUERY
    WITH daily_sales AS (
        SELECT 
            DATE(created_at) as d,
            SUM(CASE WHEN LOWER(COALESCE(payment_method, 'cash')) = 'cash' THEN total_amount ELSE 0 END) as cash_amt,
            SUM(CASE WHEN LOWER(COALESCE(payment_method, 'transfer')) = 'transfer' THEN total_amount ELSE 0 END) as transfer_amt,
            SUM(CASE WHEN LOWER(COALESCE(payment_method, 'card')) = 'card' THEN total_amount ELSE 0 END) as card_amt,
            SUM(CASE WHEN sale_type = 'installment' THEN down_payment ELSE 0 END) as inst_down
        FROM sales
        WHERE store_id = p_store_id
        AND status = 'completed'
        AND DATE(created_at) = p_date
        AND (p_employee_id IS NULL OR created_by = p_employee_id)
        GROUP BY DATE(created_at)
    ),
    daily_collections AS (
        SELECT 
            ip.payment_date as d,
            SUM(ip.amount) as coll_amt
        FROM installment_payments ip
        JOIN installments i ON i.id = ip.installment_id
        JOIN sales s ON s.id = i.sale_id
        WHERE s.store_id = p_store_id
        AND ip.payment_date = p_date
        AND (p_employee_id IS NULL OR ip.received_by = p_employee_id)
        GROUP BY ip.payment_date
    )
    SELECT 
        p_date,
        COALESCE(ds.cash_amt, 0),
        COALESCE(ds.transfer_amt, 0),
        COALESCE(ds.card_amt, 0),
        COALESCE(ds.inst_down, 0),
        COALESCE(dc.coll_amt, 0),
        COALESCE(ds.cash_amt, 0) + COALESCE(ds.transfer_amt, 0) + COALESCE(ds.card_amt, 0) + COALESCE(ds.inst_down, 0) + COALESCE(dc.coll_amt, 0)
    FROM daily_sales ds
    FULL JOIN daily_collections dc ON dc.d = ds.d
    WHERE COALESCE(ds.d, dc.d) = p_date;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Create daily financial summary table for reporting
CREATE TABLE IF NOT EXISTS daily_financial_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id),
    summary_date DATE NOT NULL,
    employee_id UUID REFERENCES user_profiles(id),
    opening_balance NUMERIC(15,2) DEFAULT 0,
    cash_sales NUMERIC(15,2) DEFAULT 0,
    transfer_sales NUMERIC(15,2) DEFAULT 0,
    card_sales NUMERIC(15,2) DEFAULT 0,
    installment_down_payments NUMERIC(15,2) DEFAULT 0,
    collections NUMERIC(15,2) DEFAULT 0,
    total_collected NUMERIC(15,2) DEFAULT 0,
    expenses NUMERIC(15,2) DEFAULT 0,
    returns NUMERIC(15,2) DEFAULT 0,
    handed_over NUMERIC(15,2) DEFAULT 0,
    expected_cash NUMERIC(15,2) DEFAULT 0,
    actual_cash NUMERIC(15,2) DEFAULT 0,
    missing_amount NUMERIC(15,2) DEFAULT 0,
    more_amount NUMERIC(15,2) DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(store_id, summary_date, employee_id)
);

-- 6. Function to refresh daily financial summary
CREATE OR REPLACE FUNCTION refresh_daily_financial_summary(
    p_store_id UUID,
    p_summary_date DATE
)
RETURNS VOID AS $$
DECLARE
    v_summary RECORD;
    v_prev_date DATE := p_summary_date - 1;
    v_opening_bal NUMERIC(15,2) := 0;
BEGIN
    -- Get opening balance from previous day
    SELECT actual_cash INTO v_opening_bal
    FROM daily_financial_summary
    WHERE store_id = p_store_id AND summary_date = v_prev_date
    LIMIT 1;

    IF v_opening_bal IS NULL THEN
        v_opening_bal := 0;
    END IF;

    -- Get all financial data for the day
    SELECT * INTO v_summary
    FROM get_financial_summary(p_store_id, p_summary_date, p_summary_date, NULL);

    -- Upsert daily summary
    INSERT INTO daily_financial_summary (
        store_id, summary_date,
        opening_balance,
        cash_sales, transfer_sales, card_sales,
        installment_down_payments, collections,
        total_collected,
        expenses, returns,
        handed_over,
        expected_cash, actual_cash,
        missing_amount, more_amount
    ) VALUES (
        p_store_id, p_summary_date,
        v_opening_bal,
        v_summary.total_cash_sales,
        v_summary.total_transfer_sales,
        v_summary.total_card_sales,
        v_summary.total_installdown_payments,
        v_summary.total_collections,
        v_summary.total_cash_sales + v_summary.total_transfer_sales + v_summary.total_card_sales + v_summary.total_installdown_payments + v_summary.total_collections,
        v_summary.total_expenses,
        v_summary.total_returns,
        v_summary.total_handed_over,
        v_summary.expected_cash,
        v_summary.actual_cash,
        v_summary.missing_amount,
        v_summary.more_amount
    )
    ON CONFLICT (store_id, summary_date)
    DO UPDATE SET
        opening_balance = v_opening_bal,
        cash_sales = v_summary.total_cash_sales,
        transfer_sales = v_summary.total_transfer_sales,
        card_sales = v_summary.total_card_sales,
        installment_down_payments = v_summary.total_installdown_payments,
        collections = v_summary.total_collections,
        total_collected = v_summary.total_cash_sales + v_summary.total_transfer_sales + v_summary.total_card_sales + v_summary.total_installdown_payments + v_summary.total_collections,
        expenses = v_summary.total_expenses,
        returns = v_summary.total_returns,
        handed_over = v_summary.total_handed_over,
        expected_cash = v_summary.expected_cash,
        actual_cash = v_summary.actual_cash,
        missing_amount = v_summary.missing_amount,
        more_amount = v_summary.more_amount;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Create view for all financial data by date and store
CREATE OR REPLACE VIEW daily_financial_report AS
SELECT 
    dfs.store_id,
    s.name_en as store_name,
    dfs.summary_date,
    dfs.opening_balance,
    dfs.cash_sales,
    dfs.transfer_sales,
    dfs.card_sales,
    dfs.installment_down_payments,
    dfs.collections,
    dfs.total_collected,
    dfs.expenses,
    dfs.returns,
    dfs.handed_over,
    dfs.expected_cash,
    dfs.actual_cash,
    dfs.missing_amount,
    dfs.more_amount
FROM daily_financial_summary dfs
JOIN stores s ON s.id = dfs.store_id;

-- 8. Create view for employee daily financial report
CREATE OR REPLACE VIEW employee_daily_report AS
SELECT 
    dfs.store_id,
    s.name_en as store_name,
    dfs.employee_id,
    up.full_name as employee_name,
    dfs.summary_date,
    dfs.opening_balance,
    dfs.cash_sales,
    dfs.transfer_sales,
    dfs.card_sales,
    dfs.installment_down_payments,
    dfs.collections,
    dfs.total_collected,
    dfs.expenses,
    dfs.returns,
    dfs.handed_over,
    dfs.expected_cash,
    dfs.actual_cash,
    dfs.missing_amount,
    dfs.more_amount
FROM daily_financial_summary dfs
JOIN stores s ON s.id = dfs.store_id
LEFT JOIN user_profiles up ON up.id = dfs.employee_id;

-- 9. Create simplified transaction view for quick reporting
CREATE OR REPLACE VIEW transaction_summary_view AS
SELECT 
    'sale' as transaction_type,
    s.id,
    s.invoice_number as reference,
    s.created_at as transaction_date,
    s.total_amount as amount,
    s.payment_method,
    s.sale_type,
    s.store_id,
    s.created_by as employee_id
FROM sales s
WHERE s.status = 'completed'

UNION ALL

SELECT 
    'installment_payment' as transaction_type,
    ip.id,
    s.invoice_number || ' - Inst ' || ip.id::text as reference,
    ip.payment_date as transaction_date,
    ip.amount,
    ip.payment_method,
    'collection' as sale_type,
    s.store_id,
    ip.received_by as employee_id
FROM installment_payments ip
JOIN installments i ON i.id = ip.installment_id
JOIN sales s ON s.id = i.sale_id

UNION ALL

SELECT 
    'expense' as transaction_type,
    e.id,
    e.description as reference,
    e.expense_date as transaction_date,
    e.amount,
    e.payment_method,
    'expense' as sale_type,
    e.store_id,
    e.created_by as employee_id
FROM expenses e
WHERE e.status = 'approved'

UNION ALL

SELECT 
    'return' as transaction_type,
    sr.id,
    'Return-' || sr.id::text as reference,
    sr.created_at as transaction_date,
    sr.total_amount,
    'cash' as payment_method,
    'return' as sale_type,
    sr.store_id,
    sr.returned_by as employee_id
FROM sales_returns sr

UNION ALL

SELECT 
    'handover' as transaction_type,
    ch.id,
    ch.handover_type as reference,
    ch.handover_date as transaction_date,
    ch.amount,
    ch.handover_type as payment_method,
    'handover' as sale_type,
    ch.store_id,
    ch.employee_id
FROM cash_handovers ch
WHERE ch.status = 'accepted';

-- 10. Setup RLS policies
ALTER TABLE daily_financial_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "daily_financial_summary_select" ON daily_financial_summary;
DROP POLICY IF EXISTS "daily_financial_summary_insert" ON daily_financial_summary;
DROP POLICY IF EXISTS "daily_financial_summary_update" ON daily_financial_summary;

CREATE POLICY "daily_financial_summary_select" ON daily_financial_summary FOR SELECT TO authenticated USING (true);
CREATE POLICY "daily_financial_summary_insert" ON daily_financial_summary FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "daily_financial_summary_update" ON daily_financial_summary FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DO $$ BEGIN
    DROP POLICY IF EXISTS "payment_methods_select" ON payment_methods;
    DROP POLICY IF EXISTS "payment_methods_insert" ON payment_methods;
    DROP POLICY IF EXISTS "payment_methods_update" ON payment_methods;
EXCEPTION WHEN OTHERS THEN END $$;

CREATE POLICY "payment_methods_select" ON payment_methods FOR SELECT TO authenticated USING (true);
CREATE POLICY "payment_methods_insert" ON payment_methods FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "payment_methods_update" ON payment_methods FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Grant permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

SELECT 'Financial tracking system created successfully!' as status;