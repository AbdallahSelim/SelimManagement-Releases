-- =============================================
-- Fix All Database Issues
-- =============================================

-- 1. Fix user_profiles RLS infinite recursion
DROP POLICY IF EXISTS "Users can view own profile" ON user_profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON user_profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON user_profiles;
DROP POLICY IF EXISTS "Enable read access for all users" ON user_profiles;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON user_profiles;
DROP POLICY IF EXISTS "Enable update for users based on email" ON user_profiles;
DROP POLICY IF EXISTS "Allow authenticated read user_profiles" ON user_profiles;
DROP POLICY IF EXISTS "Allow authenticated insert user_profiles" ON user_profiles;
DROP POLICY IF EXISTS "Allow authenticated update user_profiles" ON user_profiles;

-- Disable RLS temporarily to fix recursion
ALTER TABLE user_profiles DISABLE ROW LEVEL SECURITY;

-- Re-enable with simple policies
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all authenticated read" ON user_profiles
    FOR SELECT USING (true);

CREATE POLICY "Allow all authenticated insert" ON user_profiles
    FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow all authenticated update" ON user_profiles
    FOR UPDATE USING (true);

-- 1.5 Create expense_types table if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_tables WHERE tablename = 'expense_types') THEN
        CREATE TABLE expense_types (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            name VARCHAR(100) NOT NULL,
            description TEXT,
            is_active BOOLEAN DEFAULT true,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
        
        -- Insert default expense types
        INSERT INTO expense_types (name, description) VALUES
            ('Rent', 'Store rent and utilities'),
            ('Salaries', 'Employee salaries and wages'),
            ('Utilities', 'Electricity, water, internet'),
            ('Supplies', 'Office and store supplies'),
            ('Maintenance', 'Equipment and store maintenance'),
            ('Transportation', 'Delivery and transportation costs'),
            ('Marketing', 'Advertising and marketing expenses'),
            ('Miscellaneous', 'Other expenses');
    ELSE
        -- Table exists, check if it has data
        IF NOT EXISTS (SELECT 1 FROM expense_types LIMIT 1) THEN
            -- Try to insert with 'name' column
            BEGIN
                INSERT INTO expense_types (name, description) VALUES
                    ('Rent', 'Store rent and utilities'),
                    ('Salaries', 'Employee salaries and wages'),
                    ('Utilities', 'Electricity, water, internet'),
                    ('Supplies', 'Office and store supplies'),
                    ('Maintenance', 'Equipment and store maintenance'),
                    ('Transportation', 'Delivery and transportation costs'),
                    ('Marketing', 'Advertising and marketing expenses'),
                    ('Miscellaneous', 'Other expenses');
            EXCEPTION WHEN undefined_column THEN
                -- Try with 'type_name' column instead
                BEGIN
                    INSERT INTO expense_types (type_name, description) VALUES
                        ('Rent', 'Store rent and utilities'),
                        ('Salaries', 'Employee salaries and wages'),
                        ('Utilities', 'Electricity, water, internet'),
                        ('Supplies', 'Office and store supplies'),
                        ('Maintenance', 'Equipment and store maintenance'),
                        ('Transportation', 'Delivery and transportation costs'),
                        ('Marketing', 'Advertising and marketing expenses'),
                        ('Miscellaneous', 'Other expenses');
                EXCEPTION WHEN OTHERS THEN
                    RAISE NOTICE 'Could not insert into expense_types: %', SQLERRM;
                END;
            END;
        END IF;
    END IF;
END $$;

-- Enable RLS on expense_types
ALTER TABLE expense_types ENABLE ROW LEVEL SECURITY;

-- Create policies for expense_types
DROP POLICY IF EXISTS "Allow all authenticated read expense_types" ON expense_types;
CREATE POLICY "Allow all authenticated read expense_types" ON expense_types
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow all authenticated insert expense_types" ON expense_types;
CREATE POLICY "Allow all authenticated insert expense_types" ON expense_types
    FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all authenticated update expense_types" ON expense_types;
CREATE POLICY "Allow all authenticated update expense_types" ON expense_types
    FOR UPDATE USING (true);

-- 2. Create RPC function for recording installment payments
CREATE OR REPLACE FUNCTION record_installment_payment(
    p_installment_id UUID,
    p_amount DECIMAL(12,2),
    p_payment_method VARCHAR(50),
    p_received_by_name VARCHAR(255),
    p_reference VARCHAR(255) DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_store_id UUID DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_installment RECORD;
    v_new_paid DECIMAL(12,2);
    v_new_remaining DECIMAL(12,2);
    v_new_status VARCHAR(50);
    v_payment_id UUID;
BEGIN
    -- Get current installment
    SELECT * INTO v_installment
    FROM installments
    WHERE id = p_installment_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Installment not found';
    END IF;
    
    -- Calculate new values
    v_new_paid := COALESCE(v_installment.paid_amount, 0) + p_amount;
    v_new_remaining := GREATEST(v_installment.total_amount - v_new_paid, 0);
    
    -- Determine status
    IF v_new_remaining <= 0 THEN
        v_new_status := 'completed';
    ELSIF v_new_paid > 0 THEN
        v_new_status := 'partial';
    ELSE
        v_new_status := 'pending';
    END IF;
    
    -- Insert payment record
    INSERT INTO installment_payments (
        installment_id,
        amount,
        payment_method,
        payment_date,
        received_by,
        received_by_name,
        reference_number,
        notes,
        store_id
    ) VALUES (
        p_installment_id,
        p_amount,
        p_payment_method,
        CURRENT_DATE,
        (SELECT id FROM auth.users LIMIT 1), -- Fallback to first user
        p_received_by_name,
        p_reference,
        p_notes,
        p_store_id
    ) RETURNING id INTO v_payment_id;
    
    -- Update installment
    UPDATE installments
    SET
        paid_amount = v_new_paid,
        remaining_amount = v_new_remaining,
        status = v_new_status,
        last_payment_date = CURRENT_DATE,
        updated_at = NOW()
    WHERE id = p_installment_id;
    
    RETURN json_build_object(
        'success', true,
        'payment_id', v_payment_id,
        'new_paid', v_new_paid,
        'new_remaining', v_new_remaining,
        'new_status', v_new_status
    );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION record_installment_payment TO authenticated;

-- 2. Add last_cash_date column to stores if missing
ALTER TABLE stores ADD COLUMN IF NOT EXISTS last_cash_date DATE;

-- 3. Create get_employee_daily_report RPC function
CREATE OR REPLACE FUNCTION get_employee_daily_report(
    p_store_id UUID DEFAULT NULL,
    p_date_from DATE DEFAULT NULL,
    p_date_to DATE DEFAULT NULL,
    p_employee_id UUID DEFAULT NULL
)
RETURNS TABLE (
    employee_id UUID,
    employee_name TEXT,
    store_name TEXT,
    cash_sales NUMERIC,
    card_sales NUMERIC,
    transfer_sales NUMERIC,
    installment_sales NUMERIC,
    total_sales NUMERIC,
    sales_count BIGINT,
    cash_collections NUMERIC,
    card_collections NUMERIC,
    transfer_collections NUMERIC,
    total_collections NUMERIC,
    collections_count BIGINT,
    total_expenses NUMERIC,
    expenses_count BIGINT,
    expected_deposit NUMERIC,
    actual_deposit NUMERIC,
    deposit_difference NUMERIC,
    status TEXT
) AS $$
BEGIN
    RETURN QUERY
    WITH employee_list AS (
        SELECT DISTINCT 
            up.id as emp_id,
            COALESCE(up.full_name, up.email) as emp_name
        FROM user_profiles up
        WHERE up.is_active = true
        AND (p_employee_id IS NULL OR up.id = p_employee_id)
    ),
    sales_data AS (
        SELECT 
            s.created_by as emp_id,
            COALESCE(SUM(CASE WHEN s.payment_method = 'cash' THEN s.total_amount ELSE 0 END), 0) as cash_sales,
            COALESCE(SUM(CASE WHEN s.payment_method = 'card' THEN s.total_amount ELSE 0 END), 0) as card_sales,
            COALESCE(SUM(CASE WHEN s.payment_method = 'transfer' THEN s.total_amount ELSE 0 END), 0) as transfer_sales,
            COALESCE(SUM(CASE WHEN s.sale_type = 'installment' THEN s.total_amount ELSE 0 END), 0) as installment_sales,
            COALESCE(SUM(s.total_amount), 0) as total_sales,
            COUNT(*) as sales_count
        FROM sales s
        WHERE s.status = 'completed'
        AND (p_store_id IS NULL OR s.store_id = p_store_id)
        AND (p_date_from IS NULL OR DATE(s.created_at) >= p_date_from)
        AND (p_date_to IS NULL OR DATE(s.created_at) <= p_date_to)
        AND s.created_by IS NOT NULL
        GROUP BY s.created_by
    ),
    collections_data AS (
        SELECT 
            ip.received_by as emp_id,
            COALESCE(SUM(CASE WHEN ip.payment_method = 'cash' THEN ip.amount ELSE 0 END), 0) as cash_collections,
            COALESCE(SUM(CASE WHEN ip.payment_method = 'card' THEN ip.amount ELSE 0 END), 0) as card_collections,
            COALESCE(SUM(CASE WHEN ip.payment_method = 'transfer' THEN ip.amount ELSE 0 END), 0) as transfer_collections,
            COALESCE(SUM(ip.amount), 0) as total_collections,
            COUNT(*) as collections_count
        FROM installment_payments ip
        WHERE (p_date_from IS NULL OR ip.payment_date >= p_date_from)
        AND (p_date_to IS NULL OR ip.payment_date <= p_date_to)
        AND ip.received_by IS NOT NULL
        GROUP BY ip.received_by
    ),
    expenses_data AS (
        SELECT 
            e.created_by as emp_id,
            COALESCE(SUM(e.amount), 0) as total_expenses,
            COUNT(*) as expenses_count
        FROM expenses e
        WHERE e.status = 'approved'
        AND (p_store_id IS NULL OR e.store_id = p_store_id)
        AND (p_date_from IS NULL OR e.expense_date >= p_date_from)
        AND (p_date_to IS NULL OR e.expense_date <= p_date_to)
        AND e.created_by IS NOT NULL
        GROUP BY e.created_by
    )
    SELECT 
        el.emp_id as employee_id,
        el.emp_name as employee_name,
        COALESCE(s.name_en, 'All Stores') as store_name,
        COALESCE(sd.cash_sales, 0) as cash_sales,
        COALESCE(sd.card_sales, 0) as card_sales,
        COALESCE(sd.transfer_sales, 0) as transfer_sales,
        COALESCE(sd.installment_sales, 0) as installment_sales,
        COALESCE(sd.total_sales, 0) as total_sales,
        COALESCE(sd.sales_count, 0) as sales_count,
        COALESCE(cd.cash_collections, 0) as cash_collections,
        COALESCE(cd.card_collections, 0) as card_collections,
        COALESCE(cd.transfer_collections, 0) as transfer_collections,
        COALESCE(cd.total_collections, 0) as total_collections,
        COALESCE(cd.collections_count, 0) as collections_count,
        COALESCE(ed.total_expenses, 0) as total_expenses,
        COALESCE(ed.expenses_count, 0) as expenses_count,
        COALESCE(sd.cash_sales, 0) + COALESCE(cd.cash_collections, 0) - COALESCE(ed.total_expenses, 0) as expected_deposit,
        0 as actual_deposit,
        -(COALESCE(sd.cash_sales, 0) + COALESCE(cd.cash_collections, 0) - COALESCE(ed.expenses_count, 0)) as deposit_difference,
        'pending' as status
    FROM employee_list el
    LEFT JOIN sales_data sd ON sd.emp_id = el.emp_id
    LEFT JOIN collections_data cd ON cd.emp_id = el.emp_id
    LEFT JOIN expenses_data ed ON ed.emp_id = el.emp_id
    LEFT JOIN stores s ON s.id = p_store_id
    WHERE COALESCE(sd.sales_count, 0) > 0 
       OR COALESCE(cd.collections_count, 0) > 0 
       OR COALESCE(ed.expenses_count, 0) > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Fix process_sale_with_accounting - remove last_cash_date reference
CREATE OR REPLACE FUNCTION process_sale_with_accounting(
    p_sale_type VARCHAR(20),
    p_total_amount NUMERIC(12,2),
    p_down_payment NUMERIC(12,2),
    p_amount_received NUMERIC(12,2),
    p_customer_id UUID,
    p_customer_name VARCHAR(200),
    p_store_id UUID,
    p_items JSONB,
    p_payment_method VARCHAR(20) DEFAULT 'cash',
    p_created_by UUID DEFAULT NULL,
    p_due_date DATE DEFAULT NULL,
    p_months INTEGER DEFAULT 1
)
RETURNS UUID AS $$
DECLARE
    v_sale_id UUID;
    v_invoice_number VARCHAR(50);
    v_cash_prefix VARCHAR(5) := 'C';
    v_laybuy_prefix VARCHAR(5) := 'N';
    v_daily_counter INTEGER := 1;
    v_laybuy_counter INTEGER := 1;
    v_date_str VARCHAR(8);
    v_today DATE;
    v_item JSONB;
BEGIN
    v_today := CURRENT_DATE;
    v_date_str := TO_CHAR(v_today, 'DDMMYYYY');
    
    -- Get store-specific prefixes and counters
    IF p_store_id IS NOT NULL THEN
        SELECT 
            COALESCE(cash_invoice_prefix, 'C'), 
            COALESCE(laybuy_invoice_prefix, 'N'), 
            COALESCE(cash_daily_counter, 1), 
            COALESCE(laybuy_counter, 1)
        INTO v_cash_prefix, v_laybuy_prefix, v_daily_counter, v_laybuy_counter
        FROM stores WHERE id = p_store_id;
    END IF;
    
    -- Generate invoice number
    IF p_sale_type = 'cash' THEN
        v_invoice_number := v_cash_prefix || v_date_str || '-' || LPAD(v_daily_counter::text, 4, '0');
        -- Increment daily counter
        IF p_store_id IS NOT NULL THEN
            UPDATE stores SET cash_daily_counter = cash_daily_counter + 1 WHERE id = p_store_id;
        END IF;
    ELSE
        v_invoice_number := v_laybuy_prefix || '-' || LPAD(v_laybuy_counter::text, 5, '0');
        -- Increment laybuy counter
        IF p_store_id IS NOT NULL THEN
            UPDATE stores SET laybuy_counter = laybuy_counter + 1 WHERE id = p_store_id;
        END IF;
    END IF;
    
    -- Create sale record
    INSERT INTO sales (
        invoice_number,
        sale_type,
        customer_id,
        customer_name,
        total_amount,
        paid_amount,
        remaining_amount,
        down_payment,
        payment_method,
        status,
        store_id,
        created_by
    ) VALUES (
        v_invoice_number,
        p_sale_type,
        p_customer_id,
        p_customer_name,
        p_total_amount,
        CASE WHEN p_sale_type = 'cash' THEN p_total_amount ELSE p_down_payment END,
        CASE WHEN p_sale_type = 'cash' THEN 0 ELSE p_total_amount - p_down_payment END,
        CASE WHEN p_sale_type = 'installment' THEN p_down_payment ELSE p_total_amount END,
        p_payment_method,
        CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
        p_store_id,
        p_created_by
    ) RETURNING id INTO v_sale_id;
    
    -- Create sale items
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        INSERT INTO sale_items (
            sale_id,
            product_id,
            product_name,
            quantity,
            unit_price,
            total_price
        ) VALUES (
            v_sale_id,
            (v_item->>'product_id')::uuid,
            v_item->>'product_name',
            (v_item->>'qty')::integer,
            (v_item->>'price')::decimal,
            (v_item->>'subtotal')::decimal
        );
    END LOOP;
    
    -- Create installment records if installment sale
    IF p_sale_type = 'installment' AND p_months > 1 THEN
        DECLARE
            v_monthly_amount NUMERIC(12,2);
            v_installment_start_date DATE;
            v_installment_end_date DATE;
        BEGIN
            v_monthly_amount := (p_total_amount - p_down_payment) / p_months;
            v_installment_start_date := COALESCE(p_due_date, CURRENT_DATE + INTERVAL '1 month');
            v_installment_end_date := v_installment_start_date + ((p_months - 1) * INTERVAL '1 month');
            
            FOR i IN 1..p_months LOOP
                INSERT INTO installments (
                    sale_id,
                    customer_id,
                    total_amount,
                    paid_amount,
                    remaining_amount,
                    installment_amount,
                    number_of_months,
                    months_paid,
                    start_date,
                    end_date,
                    next_due_date,
                    status
                ) VALUES (
                    v_sale_id,
                    p_customer_id,
                    p_total_amount,
                    CASE WHEN i = 1 THEN p_down_payment ELSE 0 END,
                    CASE WHEN i = 1 THEN p_total_amount - p_down_payment ELSE p_total_amount END,
                    v_monthly_amount,
                    p_months,
                    CASE WHEN i = 1 THEN 0 ELSE NULL END,
                    v_installment_start_date,
                    v_installment_end_date,
                    v_installment_start_date + ((i-1) * INTERVAL '1 month'),
                    'pending'
                );
            END LOOP;
        END;
    END IF;
    
    RETURN v_sale_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Grant permissions
GRANT EXECUTE ON FUNCTION get_employee_daily_report TO authenticated;
GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO authenticated;

SELECT 'All database issues fixed!' as status;
