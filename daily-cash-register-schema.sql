-- Daily Cash Register Table
-- This table records the actual cash on hand for each store per day
-- Used to calculate deficit/surplus (missing or extra cash)

CREATE TABLE IF NOT EXISTS daily_cash_register (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
    register_date DATE NOT NULL,
    opening_balance DECIMAL(12,2) DEFAULT 0,
    cash_sales DECIMAL(12,2) DEFAULT 0,
    cash_collections DECIMAL(12,2) DEFAULT 0,
    cash_expenses DECIMAL(12,2) DEFAULT 0,
    expected_cash DECIMAL(12,2) DEFAULT 0,
    actual_cash DECIMAL(12,2) DEFAULT 0,
    difference DECIMAL(12,2) DEFAULT 0,
    status VARCHAR(20) CHECK (status IN ('pending', 'reconciled', 'discrepancy')) DEFAULT 'pending',
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(store_id, register_date)
);

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_daily_cash_register_store_date ON daily_cash_register(store_id, register_date);
CREATE INDEX IF NOT EXISTS idx_daily_cash_register_date ON daily_cash_register(register_date);

-- Enable RLS
ALTER TABLE daily_cash_register ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "daily_cash_register_select" ON daily_cash_register FOR SELECT TO authenticated USING (true);
CREATE POLICY "daily_cash_register_insert" ON daily_cash_register FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "daily_cash_register_update" ON daily_cash_register FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Grant permissions
GRANT ALL ON daily_cash_register TO authenticated, service_role;

-- Function to calculate and update daily cash register
CREATE OR REPLACE FUNCTION update_daily_cash_register(
    p_store_id UUID,
    p_register_date DATE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cash_sales DECIMAL(12,2) := 0;
    v_cash_collections DECIMAL(12,2) := 0;
    v_cash_expenses DECIMAL(12,2) := 0;
    v_expected_cash DECIMAL(12,2) := 0;
    v_opening_balance DECIMAL(12,2) := 0;
BEGIN
    -- Get cash sales for the date
    SELECT COALESCE(SUM(total_amount), 0) INTO v_cash_sales
    FROM sales
    WHERE store_id = p_store_id
    AND DATE(created_at) = p_register_date
    AND LOWER(payment_method) = 'cash'
    AND status != 'cancelled';

    -- Get cash collections for the date
    SELECT COALESCE(SUM(ip.amount), 0) INTO v_cash_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    WHERE s.store_id = p_store_id
    AND ip.payment_date = p_register_date
    AND LOWER(ip.payment_method) = 'cash';

    -- Get cash expenses for the date
    SELECT COALESCE(SUM(amount), 0) INTO v_cash_expenses
    FROM expenses
    WHERE store_id = p_store_id
    AND expense_date = p_register_date
    AND status = 'approved';

    -- Get opening balance from previous day
    SELECT COALESCE(actual_cash, 0) INTO v_opening_balance
    FROM daily_cash_register
    WHERE store_id = p_store_id
    AND register_date = p_register_date - INTERVAL '1 day'
    LIMIT 1;

    -- Calculate expected cash
    v_expected_cash := v_opening_balance + v_cash_sales + v_cash_collections - v_cash_expenses;

    -- Insert or update daily cash register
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
$$;

-- Function to record actual cash and calculate difference
CREATE OR REPLACE FUNCTION record_actual_cash(
    p_store_id UUID,
    p_register_date DATE,
    p_actual_cash DECIMAL(12,2),
    p_notes TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_expected_cash DECIMAL(12,2) := 0;
    v_difference DECIMAL(12,2) := 0;
    v_status VARCHAR(20) := 'pending';
BEGIN
    -- Get expected cash
    SELECT expected_cash INTO v_expected_cash
    FROM daily_cash_register
    WHERE store_id = p_store_id
    AND register_date = p_register_date;

    -- Calculate difference
    v_difference := p_actual_cash - COALESCE(v_expected_cash, 0);

    -- Determine status
    IF v_difference = 0 THEN
        v_status := 'reconciled';
    ELSIF v_difference > 0 THEN
        v_status := 'discrepancy'; -- Extra cash
    ELSE
        v_status := 'discrepancy'; -- Missing cash
    END IF;

    -- Update daily cash register
    UPDATE daily_cash_register SET
        actual_cash = p_actual_cash,
        difference = v_difference,
        status = v_status,
        notes = p_notes,
        updated_at = NOW()
    WHERE store_id = p_store_id
    AND register_date = p_register_date;
END;
$$;

GRANT EXECUTE ON FUNCTION update_daily_cash_register TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION record_actual_cash TO authenticated, service_role;

SELECT 'Daily cash register schema created successfully!' as status;
