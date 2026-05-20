-- 1. FIX PAYMENT METHODS (English Only) --
DROP TABLE IF EXISTS payment_methods CASCADE;

CREATE TABLE payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    type VARCHAR(20) DEFAULT 'cash_like' CHECK (type IN ('cash_like', 'bank')),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

INSERT INTO payment_methods (name, type) VALUES 
    ('Cash', 'cash_like'),
    ('Card', 'bank'),
    ('Transfer', 'bank')
ON CONFLICT DO NOTHING;

ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "payment_methods_select" ON payment_methods FOR SELECT TO authenticated USING (true);
CREATE POLICY "payment_methods_insert" ON payment_methods FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "payment_methods_update" ON payment_methods FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- 2. FIX FOREIGN KEYS & MISSING PROPERTIES FOR INSTALLMENTS --
DO $$ BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'installment_payments_received_by_fkey'
    ) THEN
        ALTER TABLE installment_payments DROP CONSTRAINT installment_payments_received_by_fkey;
    END IF;
EXCEPTION WHEN OTHERS THEN END $$;

-- Depending on your real Auth users table (could be user_roles or public.users), we add the safe FK
DO $$ BEGIN
    ALTER TABLE installment_payments 
    ADD CONSTRAINT installment_payments_received_by_fkey 
    FOREIGN KEY (received_by) REFERENCES user_roles(id);
EXCEPTION WHEN OTHERS THEN END $$;


-- 3. CASH HANDOVERS (Using user_roles instead of user_profiles) --
DROP TABLE IF EXISTS cash_handovers CASCADE;

CREATE TABLE cash_handovers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id) NOT NULL,
    employee_id UUID REFERENCES user_roles(id) NOT NULL,
    handover_date DATE NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    handover_type VARCHAR(20) DEFAULT 'admin' CHECK (handover_type IN ('admin', 'bank')),
    recipient_id UUID REFERENCES user_roles(id),
    bank_name VARCHAR(100),
    reference_number VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cash_handovers_date ON cash_handovers(handover_date);
CREATE INDEX IF NOT EXISTS idx_cash_handovers_store ON cash_handovers(store_id);

ALTER TABLE cash_handovers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cash_handovers_select" ON cash_handovers FOR SELECT TO authenticated USING (true);
CREATE POLICY "cash_handovers_insert" ON cash_handovers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "cash_handovers_update" ON cash_handovers FOR UPDATE TO authenticated USING (true) WITH CHECK (true);


-- 4. DAILY CASH REGISTER (Taking handovers into account) --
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
    SELECT COALESCE(SUM(total_amount), 0) INTO v_cash_sales
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(s.payment_method) = LOWER(pm.name)
    WHERE s.store_id = p_store_id
    AND DATE(s.created_at) = p_register_date
    AND (LOWER(s.payment_method) = 'cash' OR pm.type = 'cash_like')
    AND s.status != 'cancelled';

    SELECT COALESCE(SUM(ip.amount), 0) INTO v_cash_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    LEFT JOIN payment_methods pm ON LOWER(ip.payment_method) = LOWER(pm.name)
    WHERE s.store_id = p_store_id
    AND ip.payment_date = p_register_date
    AND (LOWER(ip.payment_method) = 'cash' OR pm.type = 'cash_like');

    SELECT COALESCE(SUM(amount), 0) INTO v_cash_expenses
    FROM expenses e
    LEFT JOIN payment_methods pm ON LOWER(e.payment_method) = LOWER(pm.name)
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


-- 5. FUNCTION: Get Employee Daily Report Data --
CREATE OR REPLACE FUNCTION get_employee_daily_report(
    p_store_id UUID DEFAULT NULL,
    p_date_from DATE DEFAULT CURRENT_DATE,
    p_date_to DATE DEFAULT CURRENT_DATE,
    p_employee_id UUID DEFAULT NULL
)
RETURNS TABLE (
    work_date DATE,
    employee_id UUID,
    employee_name VARCHAR,
    store_name VARCHAR,
    cash_sales DECIMAL,
    card_sales DECIMAL,
    transfer_sales DECIMAL,
    installment_sales DECIMAL,
    total_sales DECIMAL,
    sales_count INTEGER,
    cash_collections DECIMAL,
    card_collections DECIMAL,
    transfer_collections DECIMAL,
    total_collections DECIMAL,
    collections_count INTEGER,
    total_expenses DECIMAL,
    expenses_count INTEGER,
    expected_deposit DECIMAL,
    actual_deposit DECIMAL,
    deposit_difference DECIMAL,
    status VARCHAR,
    notes TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        eds.work_date,
        eds.employee_id,
        ur.name AS employee_name,
        s.name_en AS store_name,
        eds.cash_sales,
        eds.card_sales,
        eds.transfer_sales,
        eds.installment_sales,
        eds.total_sales,
        eds.sales_count,
        eds.cash_collections,
        eds.card_collections,
        eds.transfer_collections,
        eds.total_collections,
        eds.collections_count,
        eds.total_expenses,
        eds.expenses_count,
        eds.expected_deposit,
        eds.actual_deposit,
        eds.deposit_difference,
        eds.status,
        eds.notes
    FROM employee_daily_summary eds
    LEFT JOIN user_roles ur ON ur.id = eds.employee_id
    LEFT JOIN stores s ON s.id = eds.store_id
    WHERE 
        (p_store_id IS NULL OR eds.store_id = p_store_id)
        AND eds.work_date BETWEEN p_date_from AND p_date_to
        AND (p_employee_id IS NULL OR eds.employee_id = p_employee_id)
    ORDER BY eds.work_date DESC, ur.name;
END;
$$ LANGUAGE plpgsql;
