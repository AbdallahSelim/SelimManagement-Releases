-- ============================================
-- Financial System Database Setup
-- Run this to ensure all tables are properly created
-- ============================================

-- 1. Add type column to existing payment_methods table if not exists
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'payment_methods' AND column_name = 'type') THEN
        ALTER TABLE payment_methods ADD COLUMN type VARCHAR(20) DEFAULT 'cash_like' CHECK (type IN ('cash_like', 'bank'));
    END IF;
END $$;

-- Insert default payment methods if not exist (handle potential conflicts)
INSERT INTO payment_methods (name, type, is_active) VALUES
    ('Cash', 'cash_like', true),
    ('Card', 'cash_like', true),
    ('Bank Transfer', 'bank', true),
    ('Mobile Wallet', 'bank', true)
ON CONFLICT DO NOTHING;

-- 2. Ensure sales table has required columns
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales' AND column_name = 'payment_method') THEN
        ALTER TABLE sales ADD COLUMN payment_method VARCHAR(50) DEFAULT 'cash';
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales' AND column_name = 'sale_type') THEN
        ALTER TABLE sales ADD COLUMN sale_type VARCHAR(20) DEFAULT 'cash' CHECK (sale_type IN ('cash', 'installment'));
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales' AND column_name = 'down_payment') THEN
        ALTER TABLE sales ADD COLUMN down_payment DECIMAL(15,2) DEFAULT 0;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales' AND column_name = 'status') THEN
        ALTER TABLE sales ADD COLUMN status VARCHAR(20) DEFAULT 'completed' CHECK (status IN ('draft', 'pending', 'completed', 'cancelled'));
    END IF;
END $$;

-- 3. Ensure expenses table has required columns
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'payment_method') THEN
        ALTER TABLE expenses ADD COLUMN payment_method VARCHAR(50) DEFAULT 'cash';
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'status') THEN
        ALTER TABLE expenses ADD COLUMN status VARCHAR(20) DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected'));
    END IF;
END $$;

-- 4. Ensure installment_payments table has required columns
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'installment_payments' AND column_name = 'payment_method') THEN
        ALTER TABLE installment_payments ADD COLUMN payment_method VARCHAR(50) DEFAULT 'cash';
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'installment_payments' AND column_name = 'received_by') THEN
        ALTER TABLE installment_payments ADD COLUMN received_by UUID REFERENCES user_profiles(id);
    END IF;
END $$;

-- 5. Ensure cash_handovers table exists
CREATE TABLE IF NOT EXISTS cash_handovers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id) NOT NULL,
    employee_id UUID REFERENCES user_profiles(id) NOT NULL,
    handover_date DATE NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    handover_type VARCHAR(20) DEFAULT 'admin' CHECK (handover_type IN ('admin', 'bank')),
    recipient_id UUID REFERENCES user_profiles(id),
    bank_name VARCHAR(100),
    reference_number VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for cash_handovers
CREATE INDEX IF NOT EXISTS idx_cash_handovers_date ON cash_handovers(handover_date);
CREATE INDEX IF NOT EXISTS idx_cash_handovers_store ON cash_handovers(store_id);
CREATE INDEX IF NOT EXISTS idx_cash_handovers_employee ON cash_handovers(employee_id);
CREATE INDEX IF NOT EXISTS idx_cash_handovers_status ON cash_handovers(status);

-- 6. Ensure daily_financial_summary table exists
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

-- 7. Create comprehensive financial summary function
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
    -- Opening Balance Calculation
    SELECT COALESCE(SUM(total_amount), 0) INTO v_hist_cash_sales
    FROM sales
    WHERE store_id = p_store_id AND status = 'completed' AND sale_type = 'cash'
    AND created_at < p_date_from
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    SELECT COALESCE(SUM(down_payment), 0) INTO v_hist_inst_down
    FROM sales
    WHERE store_id = p_store_id AND sale_type = 'installment'
    AND created_at < p_date_from
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    SELECT COALESCE(SUM(amount), 0) INTO v_hist_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    WHERE i.store_id = p_store_id AND ip.payment_date < p_date_from
    AND (p_employee_id IS NULL OR ip.received_by = p_employee_id);

    SELECT COALESCE(SUM(amount), 0) INTO v_hist_expenses
    FROM expenses
    WHERE store_id = p_store_id AND expense_date < p_date_from AND status = 'approved'
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    SELECT COALESCE(SUM(total_amount), 0) INTO v_hist_returns
    FROM sales_returns
    WHERE store_id = p_store_id AND created_at < p_date_from
    AND (p_employee_id IS NULL OR returned_by = p_employee_id);

    SELECT COALESCE(SUM(amount), 0) INTO v_hist_handovers
    FROM cash_handovers
    WHERE store_id = p_store_id AND handover_date < p_date_from AND status = 'accepted'
    AND (p_employee_id IS NULL OR employee_id = p_employee_id);

    v_opening_bal := v_hist_cash_sales + v_hist_inst_down + v_hist_collections - v_hist_expenses - v_hist_returns - v_hist_handovers;

    -- Current Period
    SELECT COALESCE(SUM(total_amount), 0) INTO v_cash_sales
    FROM sales
    WHERE store_id = p_store_id AND status = 'completed' AND sale_type = 'cash'
    AND DATE(created_at) >= p_date_from AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id)
    AND LOWER(COALESCE(payment_method, 'cash')) IN ('cash', 'card');

    SELECT COALESCE(SUM(total_amount), 0) INTO v_transfer_sales
    FROM sales
    WHERE store_id = p_store_id AND status = 'completed' AND sale_type = 'cash'
    AND DATE(created_at) >= p_date_from AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id)
    AND LOWER(COALESCE(payment_method, 'transfer')) = 'transfer';

    SELECT COALESCE(SUM(down_payment), 0) INTO v_inst_down
    FROM sales
    WHERE store_id = p_store_id AND sale_type = 'installment'
    AND DATE(created_at) >= p_date_from AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    SELECT COALESCE(SUM(amount), 0) INTO v_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    WHERE i.store_id = p_store_id
    AND ip.payment_date >= p_date_from AND ip.payment_date <= p_date_to
    AND (p_employee_id IS NULL OR ip.received_by = p_employee_id);

    SELECT COALESCE(SUM(amount), 0) INTO v_expenses
    FROM expenses
    WHERE store_id = p_store_id
    AND expense_date >= p_date_from AND expense_date <= p_date_to AND status = 'approved'
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    SELECT COALESCE(SUM(total_amount), 0) INTO v_returns
    FROM sales_returns
    WHERE store_id = p_store_id
    AND DATE(created_at) >= p_date_from AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR returned_by = p_employee_id);

    SELECT COALESCE(SUM(amount), 0) INTO v_handed_over
    FROM cash_handovers
    WHERE store_id = p_store_id
    AND handover_date >= p_date_from AND handover_date <= p_date_to AND status = 'accepted'
    AND (p_employee_id IS NULL OR employee_id = p_employee_id);

    RETURN QUERY
    SELECT 
        v_cash_sales, v_transfer_sales, v_card_sales, v_inst_down,
        v_collections, v_expenses, v_returns, v_handed_over,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns AS expected_cash,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns - v_handed_over AS actual_cash,
        GREATEST(0, v_handed_over - (v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns)) AS missing_amount,
        GREATEST(0, (v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns) - v_handed_over) AS more_amount,
        v_opening_bal,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns - v_handed_over AS closing_balance;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. RLS Policies
ALTER TABLE daily_financial_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_handovers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "daily_financial_summary_select" ON daily_financial_summary;
DROP POLICY IF EXISTS "daily_financial_summary_insert" ON daily_financial_summary;
DROP POLICY IF EXISTS "daily_financial_summary_all" ON daily_financial_summary;

DROP POLICY IF EXISTS "payment_methods_select" ON payment_methods;
DROP POLICY IF EXISTS "payment_methods_insert" ON payment_methods;
DROP POLICY IF EXISTS "payment_methods_update" ON payment_methods;

DROP POLICY IF EXISTS "cash_handovers_select" ON cash_handovers;
DROP POLICY IF EXISTS "cash_handovers_insert" ON cash_handovers;
DROP POLICY IF EXISTS "cash_handovers_update" ON cash_handovers;

CREATE POLICY "daily_financial_summary_select" ON daily_financial_summary FOR SELECT TO authenticated USING (true);
CREATE POLICY "daily_financial_summary_insert" ON daily_financial_summary FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "daily_financial_summary_all" ON daily_financial_summary FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "payment_methods_select" ON payment_methods FOR SELECT TO authenticated USING (true);
CREATE POLICY "payment_methods_insert" ON payment_methods FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "payment_methods_update" ON payment_methods FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "cash_handovers_select" ON cash_handovers FOR SELECT TO authenticated USING (true);
CREATE POLICY "cash_handovers_insert" ON cash_handovers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "cash_handovers_update" ON cash_handovers FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Grant permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

SELECT 'Database setup completed successfully!' as status;