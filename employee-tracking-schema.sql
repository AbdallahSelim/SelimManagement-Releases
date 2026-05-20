-- Employee Tracking and Daily Reconciliation Schema
-- This schema adds employee tracking for sales, collections, and expenses

-- 1. Add employee tracking columns to sales table
ALTER TABLE sales 
ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS employee_name VARCHAR(255);

-- 2. Add employee tracking to installment_payments
ALTER TABLE installment_payments 
ADD COLUMN IF NOT EXISTS received_by UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS received_by_name VARCHAR(255);

-- 3. Add employee tracking to expenses
ALTER TABLE expenses 
ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS employee_name VARCHAR(255);

-- 4. Create daily_reconciliation table for tracking daily cash deposits
CREATE TABLE IF NOT EXISTS daily_reconciliation (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    reconciliation_date DATE NOT NULL,
    store_id UUID REFERENCES stores(id),
    employee_id UUID REFERENCES auth.users(id),
    employee_name VARCHAR(255),
    
    -- Sales breakdown
    cash_sales DECIMAL(12,2) DEFAULT 0,
    card_sales DECIMAL(12,2) DEFAULT 0,
    transfer_sales DECIMAL(12,2) DEFAULT 0,
    installment_sales DECIMAL(12,2) DEFAULT 0,
    total_sales DECIMAL(12,2) DEFAULT 0,
    
    -- Collections breakdown
    cash_collections DECIMAL(12,2) DEFAULT 0,
    card_collections DECIMAL(12,2) DEFAULT 0,
    transfer_collections DECIMAL(12,2) DEFAULT 0,
    total_collections DECIMAL(12,2) DEFAULT 0,
    
    -- Expenses
    total_expenses DECIMAL(12,2) DEFAULT 0,
    
    -- Totals
    expected_deposit DECIMAL(12,2) DEFAULT 0,
    actual_deposit DECIMAL(12,2) DEFAULT 0,
    deposit_difference DECIMAL(12,2) DEFAULT 0,
    
    -- Status
    status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'reconciled', 'discrepancy', 'approved')),
    notes TEXT,
    
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Unique constraint
    UNIQUE(reconciliation_date, store_id, employee_id)
);

-- Add missing columns if table already exists
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES stores(id);
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES auth.users(id);
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS employee_name VARCHAR(255);
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS cash_sales DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS card_sales DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS transfer_sales DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS installment_sales DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS total_sales DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS cash_collections DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS card_collections DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS transfer_collections DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS total_collections DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS total_expenses DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS expected_deposit DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS actual_deposit DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS deposit_difference DECIMAL(12,2) DEFAULT 0;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'pending';
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
ALTER TABLE daily_reconciliation ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- 5. Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_daily_reconciliation_date ON daily_reconciliation(reconciliation_date);
CREATE INDEX IF NOT EXISTS idx_daily_reconciliation_employee ON daily_reconciliation(employee_id);
CREATE INDEX IF NOT EXISTS idx_daily_reconciliation_store ON daily_reconciliation(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_created_by ON sales(created_by);
CREATE INDEX IF NOT EXISTS idx_installment_payments_received_by ON installment_payments(received_by);
CREATE INDEX IF NOT EXISTS idx_expenses_created_by ON expenses(created_by);

-- 6. Create function to calculate daily reconciliation
CREATE OR REPLACE FUNCTION calculate_daily_reconciliation(
    p_date DATE,
    p_store_id UUID DEFAULT NULL,
    p_employee_id UUID DEFAULT NULL
)
RETURNS TABLE (
    employee_id UUID,
    employee_name VARCHAR,
    store_id UUID,
    store_name VARCHAR,
    cash_sales DECIMAL,
    card_sales DECIMAL,
    transfer_sales DECIMAL,
    installment_sales DECIMAL,
    total_sales DECIMAL,
    cash_collections DECIMAL,
    card_collections DECIMAL,
    transfer_collections DECIMAL,
    total_collections DECIMAL,
    total_expenses DECIMAL,
    expected_deposit DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    WITH sales_data AS (
        SELECT 
            s.created_by as emp_id,
            COALESCE(s.employee_name, u.email) as emp_name,
            s.store_id as str_id,
            st.name_en as str_name,
            SUM(CASE WHEN s.payment_method = 'cash' THEN s.total_amount ELSE 0 END) as cash_sales,
            SUM(CASE WHEN s.payment_method = 'card' THEN s.total_amount ELSE 0 END) as card_sales,
            SUM(CASE WHEN s.payment_method = 'transfer' THEN s.total_amount ELSE 0 END) as transfer_sales,
            SUM(CASE WHEN s.sale_type = 'installment' THEN s.total_amount ELSE 0 END) as installment_sales,
            SUM(s.total_amount) as total_sales
        FROM sales s
        LEFT JOIN auth.users u ON u.id = s.created_by
        LEFT JOIN stores st ON st.id = s.store_id
        WHERE DATE(s.created_at) = p_date
            AND (p_store_id IS NULL OR s.store_id = p_store_id)
            AND (p_employee_id IS NULL OR s.created_by = p_employee_id)
            AND s.created_by IS NOT NULL
        GROUP BY s.created_by, COALESCE(s.employee_name, u.email), s.store_id, st.name_en
    ),
    collections_data AS (
        SELECT 
            ip.received_by as emp_id,
            SUM(CASE WHEN ip.payment_method = 'cash' THEN ip.amount ELSE 0 END) as cash_collections,
            SUM(CASE WHEN ip.payment_method = 'card' THEN ip.amount ELSE 0 END) as card_collections,
            SUM(CASE WHEN ip.payment_method = 'transfer' THEN ip.amount ELSE 0 END) as transfer_collections,
            SUM(ip.amount) as total_collections
        FROM installment_payments ip
        WHERE ip.payment_date = p_date
            AND (p_employee_id IS NULL OR ip.received_by = p_employee_id)
            AND ip.received_by IS NOT NULL
        GROUP BY ip.received_by
    ),
    expenses_data AS (
        SELECT 
            e.created_by as emp_id,
            SUM(e.amount) as total_expenses
        FROM expenses e
        WHERE e.expense_date = p_date
            AND (p_store_id IS NULL OR e.store_id = p_store_id)
            AND (p_employee_id IS NULL OR e.created_by = p_employee_id)
            AND e.created_by IS NOT NULL
        GROUP BY e.created_by
    )
    SELECT 
        sd.emp_id,
        sd.emp_name,
        sd.str_id,
        sd.str_name,
        COALESCE(sd.cash_sales, 0),
        COALESCE(sd.card_sales, 0),
        COALESCE(sd.transfer_sales, 0),
        COALESCE(sd.installment_sales, 0),
        COALESCE(sd.total_sales, 0),
        COALESCE(cd.cash_collections, 0),
        COALESCE(cd.card_collections, 0),
        COALESCE(cd.transfer_collections, 0),
        COALESCE(cd.total_collections, 0),
        COALESCE(ed.total_expenses, 0),
        COALESCE(sd.cash_sales, 0) + COALESCE(cd.cash_collections, 0) - COALESCE(ed.total_expenses, 0)
    FROM sales_data sd
    LEFT JOIN collections_data cd ON cd.emp_id = sd.emp_id
    LEFT JOIN expenses_data ed ON ed.emp_id = sd.emp_id;
END;
$$ LANGUAGE plpgsql;

-- 7. Create function to record actual deposit
CREATE OR REPLACE FUNCTION record_actual_deposit(
    p_date DATE,
    p_store_id UUID,
    p_employee_id UUID,
    p_actual_deposit DECIMAL,
    p_notes TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_reconciliation_id UUID;
    v_employee_name VARCHAR;
    v_expected DECIMAL;
    v_difference DECIMAL;
BEGIN
    -- Get employee name
    SELECT COALESCE(raw_user_meta_data->>'full_name', email) INTO v_employee_name
    FROM auth.users WHERE id = p_employee_id;
    
    -- Calculate expected deposit
    SELECT expected_deposit INTO v_expected
    FROM calculate_daily_reconciliation(p_date, p_store_id, p_employee_id)
    LIMIT 1;
    
    -- Calculate difference
    v_difference := p_actual_deposit - COALESCE(v_expected, 0);
    
    -- Insert or update reconciliation record
    INSERT INTO daily_reconciliation (
        reconciliation_date, store_id, employee_id, employee_name,
        cash_sales, card_sales, transfer_sales, installment_sales, total_sales,
        cash_collections, card_collections, transfer_collections, total_collections,
        total_expenses, expected_deposit, actual_deposit, deposit_difference,
        status, notes
    )
    SELECT 
        p_date, p_store_id, p_employee_id, v_employee_name,
        cash_sales, card_sales, transfer_sales, installment_sales, total_sales,
        cash_collections, card_collections, transfer_collections, total_collections,
        total_expenses, expected_deposit, p_actual_deposit, v_difference,
        CASE 
            WHEN ABS(v_difference) < 0.01 THEN 'reconciled'
            ELSE 'discrepancy'
        END,
        p_notes
    FROM calculate_daily_reconciliation(p_date, p_store_id, p_employee_id)
    ON CONFLICT (reconciliation_date, store_id, employee_id)
    DO UPDATE SET
        actual_deposit = p_actual_deposit,
        deposit_difference = v_difference,
        status = CASE 
            WHEN ABS(v_difference) < 0.01 THEN 'reconciled'
            ELSE 'discrepancy'
        END,
        notes = p_notes,
        updated_at = NOW()
    RETURNING id INTO v_reconciliation_id;
    
    RETURN v_reconciliation_id;
END;
$$ LANGUAGE plpgsql;

-- 8. Enable RLS on daily_reconciliation
ALTER TABLE daily_reconciliation ENABLE ROW LEVEL SECURITY;

-- 9. Create RLS policies
CREATE POLICY "Users can view reconciliation records" ON daily_reconciliation
    FOR SELECT USING (true);

CREATE POLICY "Users can insert reconciliation records" ON daily_reconciliation
    FOR INSERT WITH CHECK (true);

CREATE POLICY "Users can update reconciliation records" ON daily_reconciliation
    FOR UPDATE USING (true);

-- 10. Grant permissions
GRANT ALL ON daily_reconciliation TO authenticated;
GRANT EXECUTE ON FUNCTION calculate_daily_reconciliation TO authenticated;
GRANT EXECUTE ON FUNCTION record_actual_deposit TO authenticated;
