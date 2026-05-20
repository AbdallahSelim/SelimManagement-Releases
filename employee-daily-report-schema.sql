-- =============================================
-- Employee Daily Report & Enhanced Reconciliation Schema
-- Adds employee tracking for collections, expenses, deposits, and deficits
-- =============================================

-- =============================================
-- 1. Update expenses table to track created_by
-- =============================================
ALTER TABLE expenses 
ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES user_profiles(id),
ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES user_profiles(id),
ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20) DEFAULT 'cash',
ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected'));

-- =============================================
-- 2. Add user tracking to sales for collections
-- =============================================
ALTER TABLE sales 
ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES user_profiles(id);

-- =============================================
-- 3. Update installment_payments to track received_by
-- =============================================
ALTER TABLE installment_payments 
ADD COLUMN IF NOT EXISTS received_by UUID REFERENCES user_profiles(id);

-- =============================================
-- 4. Create Employee Daily Summary Table
-- This table aggregates daily totals per employee per store
-- =============================================
CREATE TABLE IF NOT EXISTS employee_daily_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID REFERENCES user_profiles(id) NOT NULL,
    store_id UUID REFERENCES stores(id),
    work_date DATE NOT NULL,
    
    -- Sales Summary
    cash_sales DECIMAL(15,2) DEFAULT 0,
    card_sales DECIMAL(15,2) DEFAULT 0,
    transfer_sales DECIMAL(15,2) DEFAULT 0,
    installment_sales DECIMAL(15,2) DEFAULT 0,
    total_sales DECIMAL(15,2) DEFAULT 0,
    sales_count INTEGER DEFAULT 0,
    
    -- Collection Summary (from installment payments)
    cash_collections DECIMAL(15,2) DEFAULT 0,
    card_collections DECIMAL(15,2) DEFAULT 0,
    transfer_collections DECIMAL(15,2) DEFAULT 0,
    total_collections DECIMAL(15,2) DEFAULT 0,
    collections_count INTEGER DEFAULT 0,
    
    -- Expenses
    total_expenses DECIMAL(15,2) DEFAULT 0,
    expenses_count INTEGER DEFAULT 0,
    
    -- Expected vs Actual
    expected_deposit DECIMAL(15,2) DEFAULT 0,
    actual_deposit DECIMAL(15,2) DEFAULT 0,
    deposit_difference DECIMAL(15,2) DEFAULT 0,
    
    -- Status
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'reconciled', 'discrepancy', 'approved')),
    notes TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(employee_id, store_id, work_date)
);

CREATE INDEX idx_employee_daily_date ON employee_daily_summary(work_date);
CREATE INDEX idx_employee_daily_employee ON employee_daily_summary(employee_id);
CREATE INDEX idx_employee_daily_store ON employee_daily_summary(store_id);

-- =============================================
-- 5. Create Deposit Records Table
-- Tracks actual money deposits by employees
-- =============================================
CREATE TABLE IF NOT EXISTS deposit_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID REFERENCES user_profiles(id) NOT NULL,
    store_id UUID REFERENCES stores(id),
    deposit_date DATE NOT NULL,
    deposit_amount DECIMAL(15,2) NOT NULL,
    deposit_method VARCHAR(20) DEFAULT 'cash' CHECK (deposit_method IN ('cash', 'bank_transfer', 'card')),
    reference_number VARCHAR(100),
    bank_name VARCHAR(100),
    notes TEXT,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
    verified_by UUID REFERENCES user_profiles(id),
    verified_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES user_profiles(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_deposit_date ON deposit_records(deposit_date);
CREATE INDEX idx_deposit_employee ON deposit_records(employee_id);

-- =============================================
-- 6. Function: Calculate Employee Daily Summary
-- Run this daily to aggregate employee data
-- =============================================
CREATE OR REPLACE FUNCTION calculate_employee_daily_summary(
    p_employee_id UUID,
    p_store_id UUID,
    p_work_date DATE
)
RETURNS VOID AS $$
DECLARE
    v_cash_sales DECIMAL(15,2) := 0;
    v_card_sales DECIMAL(15,2) := 0;
    v_transfer_sales DECIMAL(15,2) := 0;
    v_installment_sales DECIMAL(15,2) := 0;
    v_total_sales DECIMAL(15,2) := 0;
    v_sales_count INTEGER := 0;
    
    v_cash_collections DECIMAL(15,2) := 0;
    v_card_collections DECIMAL(15,2) := 0;
    v_transfer_collections DECIMAL(15,2) := 0;
    v_total_collections DECIMAL(15,2) := 0;
    v_collections_count INTEGER := 0;
    
    v_total_expenses DECIMAL(15,2) := 0;
    v_expenses_count INTEGER := 0;
    
    v_expected_deposit DECIMAL(15,2) := 0;
    v_actual_deposit DECIMAL(15,2) := 0;
BEGIN
    -- Get Sales by Payment Method
    SELECT 
        COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN payment_method = 'transfer' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN sale_type = 'installment' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(total_amount), 0),
        COUNT(*)
    INTO v_cash_sales, v_card_sales, v_transfer_sales, v_installment_sales, v_total_sales, v_sales_count
    FROM sales
    WHERE created_by = p_employee_id
    AND store_id = p_store_id
    AND DATE(created_at) = p_work_date
    AND status != 'cancelled';
    
    -- Get Installment Collections (Payments)
    SELECT 
        COALESCE(SUM(CASE WHEN ip.payment_method = 'cash' THEN ip.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN ip.payment_method = 'card' THEN ip.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN ip.payment_method = 'transfer' THEN ip.amount ELSE 0 END), 0),
        COALESCE(SUM(ip.amount), 0),
        COUNT(*)
    INTO v_cash_collections, v_card_collections, v_transfer_collections, v_total_collections, v_collections_count
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    WHERE ip.received_by = p_employee_id
    AND s.store_id = p_store_id
    AND DATE(ip.payment_date) = p_work_date;
    
    -- Get Expenses
    SELECT 
        COALESCE(SUM(amount), 0),
        COUNT(*)
    INTO v_total_expenses, v_expenses_count
    FROM expenses
    WHERE created_by = p_employee_id
    AND store_id = p_store_id
    AND expense_date = p_work_date
    AND status = 'approved';
    
    -- Get Actual Deposits
    SELECT COALESCE(SUM(deposit_amount), 0)
    INTO v_actual_deposit
    FROM deposit_records
    WHERE employee_id = p_employee_id
    AND store_id = p_store_id
    AND deposit_date = p_work_date
    AND status = 'verified';
    
    -- Calculate Expected Deposit
    -- Expected = (Cash Sales + Cash Collections) - Cash Expenses
    v_expected_deposit := (v_cash_sales + v_cash_collections) - v_total_expenses;
    
    -- Upsert the daily summary
    INSERT INTO employee_daily_summary (
        employee_id, store_id, work_date,
        cash_sales, card_sales, transfer_sales, installment_sales, total_sales, sales_count,
        cash_collections, card_collections, transfer_collections, total_collections, collections_count,
        total_expenses, expenses_count,
        expected_deposit, actual_deposit, deposit_difference,
        status
    ) VALUES (
        p_employee_id, p_store_id, p_work_date,
        v_cash_sales, v_card_sales, v_transfer_sales, v_installment_sales, v_total_sales, v_sales_count,
        v_cash_collections, v_card_collections, v_transfer_collections, v_total_collections, v_collections_count,
        v_total_expenses, v_expenses_count,
        v_expected_deposit, v_actual_deposit, v_actual_deposit - v_expected_deposit,
        CASE 
            WHEN (v_actual_deposit - v_expected_deposit) = 0 THEN 'reconciled'
            WHEN ABS(v_actual_deposit - v_expected_deposit) <= 1.00 THEN 'reconciled'
            ELSE 'discrepancy'
        END
    )
    ON CONFLICT (employee_id, store_id, work_date) DO UPDATE SET
        cash_sales = EXCLUDED.cash_sales,
        card_sales = EXCLUDED.card_sales,
        transfer_sales = EXCLUDED.transfer_sales,
        installment_sales = EXCLUDED.installment_sales,
        total_sales = EXCLUDED.total_sales,
        sales_count = EXCLUDED.sales_count,
        cash_collections = EXCLUDED.cash_collections,
        card_collections = EXCLUDED.card_collections,
        transfer_collections = EXCLUDED.transfer_collections,
        total_collections = EXCLUDED.total_collections,
        collections_count = EXCLUDED.collections_count,
        total_expenses = EXCLUDED.total_expenses,
        expenses_count = EXCLUDED.expenses_count,
        expected_deposit = EXCLUDED.expected_deposit,
        actual_deposit = EXCLUDED.actual_deposit,
        deposit_difference = EXCLUDED.deposit_difference,
        status = EXCLUDED.status,
        updated_at = NOW();
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 7. Function: Get Employee Daily Report Data
-- =============================================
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
        up.full_name AS employee_name,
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
    LEFT JOIN user_profiles up ON up.id = eds.employee_id
    LEFT JOIN stores s ON s.id = eds.store_id
    WHERE 
        (p_store_id IS NULL OR eds.store_id = p_store_id)
        AND eds.work_date BETWEEN p_date_from AND p_date_to
        AND (p_employee_id IS NULL OR eds.employee_id = p_employee_id)
    ORDER BY eds.work_date DESC, up.full_name;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 8. Function: Record Deposit
-- =============================================
CREATE OR REPLACE FUNCTION record_deposit(
    p_employee_id UUID,
    p_store_id UUID,
    p_deposit_date DATE,
    p_deposit_amount DECIMAL,
    p_deposit_method VARCHAR,
    p_reference_number VARCHAR,
    p_bank_name VARCHAR,
    p_notes TEXT,
    p_created_by UUID
)
RETURNS UUID AS $$
DECLARE
    v_deposit_id UUID;
BEGIN
    INSERT INTO deposit_records (
        employee_id,
        store_id,
        deposit_date,
        deposit_amount,
        deposit_method,
        reference_number,
        bank_name,
        notes,
        created_by,
        status
    ) VALUES (
        p_employee_id,
        p_store_id,
        p_deposit_date,
        p_deposit_amount,
        p_deposit_method,
        p_reference_number,
        p_bank_name,
        p_notes,
        p_created_by,
        'pending'
    )
    RETURNING id INTO v_deposit_id;
    
    -- Update daily summary with actual deposit
    UPDATE employee_daily_summary
    SET actual_deposit = actual_deposit + p_deposit_amount,
        deposit_difference = (actual_deposit + p_deposit_amount) - expected_deposit,
        status = CASE 
            WHEN ((actual_deposit + p_deposit_amount) - expected_deposit) = 0 THEN 'reconciled'
            ELSE status
        END,
        updated_at = NOW()
    WHERE employee_id = p_employee_id
    AND store_id = p_store_id
    AND work_date = p_deposit_date;
    
    RETURN v_deposit_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 9. Function: Verify Deposit
-- =============================================
CREATE OR REPLACE FUNCTION verify_deposit(
    p_deposit_id UUID,
    p_verified_by UUID,
    p_status VARCHAR,
    p_notes TEXT DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
    v_deposit RECORD;
BEGIN
    -- Get deposit details
    SELECT * INTO v_deposit
    FROM deposit_records
    WHERE id = p_deposit_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Deposit not found: %', p_deposit_id;
    END IF;
    
    -- Update deposit status
    UPDATE deposit_records
    SET status = p_status,
        verified_by = p_verified_by,
        verified_at = NOW(),
        notes = COALESCE(p_notes, notes),
        updated_at = NOW()
    WHERE id = p_deposit_id;
    
    -- If verified, update daily summary
    IF p_status = 'verified' THEN
        UPDATE employee_daily_summary
        SET actual_deposit = actual_deposit + v_deposit.deposit_amount,
            deposit_difference = (actual_deposit + v_deposit.deposit_amount) - expected_deposit,
            status = CASE 
                WHEN ((actual_deposit + v_deposit.deposit_amount) - expected_deposit) = 0 THEN 'reconciled'
                WHEN ABS((actual_deposit + v_deposit.deposit_amount) - expected_deposit) <= 1.00 THEN 'reconciled'
                ELSE 'discrepancy'
            END,
            updated_at = NOW()
        WHERE employee_id = v_deposit.employee_id
        AND store_id = v_deposit.store_id
        AND work_date = v_deposit.deposit_date;
    END IF;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- 10. Create Expense Types Table
-- =============================================
CREATE TABLE IF NOT EXISTS expense_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    requires_approval BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insert default expense types
INSERT INTO expense_types (name_en, name_ar, code, description) VALUES
    ('Rent', 'إيجار', 'RENT', 'Monthly rent payment'),
    ('Utilities', 'مرافق', 'UTILITIES', 'Electricity, water, internet'),
    ('Salaries', 'رواتب', 'SALARIES', 'Employee salaries'),
    ('Supplies', 'مستلزمات', 'SUPPLIES', 'Office supplies'),
    ('Maintenance', 'صيانة', 'MAINTENANCE', 'Equipment and facility maintenance'),
    ('Marketing', 'تسويق', 'MARKETING', 'Advertising and marketing'),
    ('Transportation', 'نقل', 'TRANSPORT', 'Transportation and delivery'),
    ('Miscellaneous', 'م diverse', 'MISC', 'Other miscellaneous expenses')
ON CONFLICT (code) DO NOTHING;

-- =============================================
-- 11. Enable RLS on new tables
-- =============================================
ALTER TABLE employee_daily_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_types ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "employee_daily_select" ON employee_daily_summary FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_daily_insert" ON employee_daily_summary FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "employee_daily_update" ON employee_daily_summary FOR UPDATE TO authenticated USING (true);

CREATE POLICY "deposit_select" ON deposit_records FOR SELECT TO authenticated USING (true);
CREATE POLICY "deposit_insert" ON deposit_records FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "deposit_update" ON deposit_records FOR UPDATE TO authenticated USING (true);

CREATE POLICY "expense_types_select" ON expense_types FOR SELECT TO authenticated USING (true);
CREATE POLICY "expense_types_insert" ON expense_types FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "expense_types_update" ON expense_types FOR UPDATE TO authenticated USING (true);

-- =============================================
-- 12. Add user_profiles table if needed
-- =============================================
-- Note: This assumes user_profiles already exists
-- If not, create it:
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'user_profiles') THEN
        CREATE TABLE user_profiles (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL,
            store_id UUID REFERENCES stores(id),
            role VARCHAR(20) DEFAULT 'cashier' CHECK (role IN ('admin', 'manager', 'cashier', 'collector')),
            full_name VARCHAR(200) NOT NULL,
            phone VARCHAR(20),
            is_active BOOLEAN DEFAULT true,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        
        CREATE INDEX idx_user_profiles_user_id ON user_profiles(user_id);
        CREATE INDEX idx_user_profiles_store ON user_profiles(store_id);
    END IF;
END $$;

-- =============================================
-- FINAL MESSAGE
-- =============================================
SELECT 'Employee Daily Report Schema created successfully!' AS status;
