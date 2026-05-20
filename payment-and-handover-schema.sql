-- 1. Create payment_methods table
CREATE TABLE IF NOT EXISTS payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    type VARCHAR(20) DEFAULT 'cash_like' CHECK (type IN ('cash_like', 'bank')),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Note: We don't link it via strict FK to not break historical data currently in varchar,
-- but the frontend will fetch active ways to fill standard text 'payment_method' fields.
INSERT INTO payment_methods (name_en, name_ar, type) VALUES
    ('Cash', 'كاش', 'cash_like'),
    ('Card', 'بطاقة', 'bank'),
    ('Bank Transfer', 'تحويل بنكي', 'bank')
ON CONFLICT DO NOTHING;

-- 2. Create cash_handovers table for secure deposit to Admin/Bank
CREATE TABLE IF NOT EXISTS cash_handovers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id) NOT NULL,
    employee_id UUID REFERENCES user_profiles(id) NOT NULL,
    handover_date DATE NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    handover_type VARCHAR(20) DEFAULT 'admin' CHECK (handover_type IN ('admin', 'bank')),
    recipient_id UUID REFERENCES user_profiles(id), -- Admin who receives
    bank_name VARCHAR(100),
    reference_number VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cash_handovers_date ON cash_handovers(handover_date);
CREATE INDEX IF NOT EXISTS idx_cash_handovers_store ON cash_handovers(store_id);

ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_handovers ENABLE ROW LEVEL SECURITY;

-- Handle RLS policies safely
DO $$ BEGIN
    DROP POLICY IF EXISTS "payment_methods_select" ON payment_methods;
    DROP POLICY IF EXISTS "payment_methods_insert" ON payment_methods;
    DROP POLICY IF EXISTS "payment_methods_update" ON payment_methods;

    DROP POLICY IF EXISTS "cash_handovers_select" ON cash_handovers;
    DROP POLICY IF EXISTS "cash_handovers_insert" ON cash_handovers;
    DROP POLICY IF EXISTS "cash_handovers_update" ON cash_handovers;
EXCEPTION WHEN OTHERS THEN END $$;

CREATE POLICY "payment_methods_select" ON payment_methods FOR SELECT TO authenticated USING (true);
CREATE POLICY "payment_methods_insert" ON payment_methods FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "payment_methods_update" ON payment_methods FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "cash_handovers_select" ON cash_handovers FOR SELECT TO authenticated USING (true);
CREATE POLICY "cash_handovers_insert" ON cash_handovers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "cash_handovers_update" ON cash_handovers FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- 3. Update the Daily Register logic taking handovers into account
CREATE OR REPLACE FUNCTION get_store_opening_balance(p_store_id UUID, p_date DATE)
RETURNS DECIMAL(15,2) AS $$
DECLARE
    v_prev_actual_cash DECIMAL(15,2) := 0;
    v_prev_accepted_handovers DECIMAL(15,2) := 0;
    v_balance DECIMAL(15,2) := 0;
BEGIN
    SELECT COALESCE(actual_cash, 0) INTO v_prev_actual_cash
    FROM daily_cash_register
    WHERE store_id = p_store_id
    AND register_date = p_date - INTERVAL '1 day'
    LIMIT 1;

    SELECT COALESCE(SUM(amount), 0) INTO v_prev_accepted_handovers
    FROM cash_handovers
    WHERE store_id = p_store_id
    AND handover_date = p_date - INTERVAL '1 day'
    AND status = 'accepted';

    v_balance := v_prev_actual_cash - v_prev_accepted_handovers;

    RETURN GREATEST(v_balance, 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION update_daily_cash_register_enhanced(
    p_store_id UUID,
    p_register_date DATE
)
RETURNS VOID AS $$
DECLARE
    v_cash_sales DECIMAL(12,2) := 0;
    v_cash_collections DECIMAL(12,2) := 0;
    v_cash_expenses DECIMAL(12,2) := 0;
    v_expected_cash DECIMAL(12,2) := 0;
    v_opening_balance DECIMAL(12,2) := 0;
BEGIN
    -- Get cash-like sales dynamically from payment_methods mapping (or default 'cash' if missing)
    SELECT COALESCE(SUM(total_amount), 0) INTO v_cash_sales
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(s.payment_method) = LOWER(pm.name_en)
    WHERE s.store_id = p_store_id
    AND DATE(s.created_at) = p_register_date
    AND (LOWER(s.payment_method) = 'cash' OR pm.type = 'cash_like')
    AND s.status != 'cancelled';

    SELECT COALESCE(SUM(ip.amount), 0) INTO v_cash_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    LEFT JOIN payment_methods pm ON LOWER(ip.payment_method) = LOWER(pm.name_en)
    WHERE s.store_id = p_store_id
    AND ip.payment_date = p_register_date
    AND (LOWER(ip.payment_method) = 'cash' OR pm.type = 'cash_like');

    SELECT COALESCE(SUM(amount), 0) INTO v_cash_expenses
    FROM expenses e
    LEFT JOIN payment_methods pm ON LOWER(e.payment_method) = LOWER(pm.name_en)
    WHERE e.store_id = p_store_id
    AND e.expense_date = p_register_date
    AND (LOWER(e.payment_method) = 'cash' OR pm.type = 'cash_like' OR e.payment_method IS NULL)
    AND e.status = 'approved';

    v_opening_balance := get_store_opening_balance(p_store_id, p_register_date);

    v_expected_cash := v_opening_balance + v_cash_sales + v_cash_collections - v_cash_expenses;

    INSERT INTO daily_cash_register (
        store_id, register_date, opening_balance,
        cash_sales, cash_collections, cash_expenses,
        expected_cash, actual_cash, difference, status
    ) VALUES (
        p_store_id, p_register_date, v_opening_balance,
        v_cash_sales, v_cash_collections, v_cash_expenses,
        v_expected_cash, 0, -v_expected_cash, 'pending'
    )
    ON CONFLICT (store_id, register_date)
    DO UPDATE SET
        opening_balance = v_opening_balance,
        cash_sales = v_cash_sales,
        cash_collections = v_cash_collections,
        cash_expenses = v_cash_expenses,
        expected_cash = v_expected_cash,
        difference = daily_cash_register.actual_cash - v_expected_cash,
        updated_at = NOW();

END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
