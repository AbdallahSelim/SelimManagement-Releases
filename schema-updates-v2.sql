-- =============================================
-- Schema Updates for:
-- 1. Customer fields (phone2, national_id, work_address)
-- 2. Installment due dates
-- 3. Stock transactions table
-- 4. Payment tracking table
-- =============================================

-- 1. Add new customer fields
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS phone2 VARCHAR(20);
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS national_id VARCHAR(50);
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS work_address TEXT;

-- 2. Add due_date to installments (user-chosen monthly due date)
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS due_day INTEGER DEFAULT 1;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS down_payment NUMERIC(12,2) DEFAULT 0;

-- 3. Create stock_transactions table for receiving stock and tracking movements
CREATE TABLE IF NOT EXISTS public.stock_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id),
    transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('receive', 'transfer_in', 'transfer_out', 'adjustment', 'return', 'sale')),
    quantity INTEGER NOT NULL,
    previous_quantity INTEGER DEFAULT 0,
    new_quantity INTEGER DEFAULT 0,
    unit_cost NUMERIC(12,2) DEFAULT 0,
    total_cost NUMERIC(12,2) DEFAULT 0,
    reference_number VARCHAR(50),
    supplier_name VARCHAR(200),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Create installment_payments table for tracking individual payments
CREATE TABLE IF NOT EXISTS public.installment_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    installment_id UUID REFERENCES installments(id) ON DELETE CASCADE,
    amount NUMERIC(12,2) NOT NULL,
    payment_method VARCHAR(20) CHECK (payment_method IN ('cash', 'card', 'transfer')) DEFAULT 'cash',
    payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    received_by UUID,
    received_by_name VARCHAR(200),
    reference_number VARCHAR(50),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. RLS for new tables
ALTER TABLE public.stock_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "stock_transactions_select" ON public.stock_transactions FOR SELECT TO authenticated USING (true);
CREATE POLICY "stock_transactions_insert" ON public.stock_transactions FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "stock_transactions_update" ON public.stock_transactions FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.installment_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "installment_payments_select" ON public.installment_payments;
DROP POLICY IF EXISTS "installment_payments_insert" ON public.installment_payments;
CREATE POLICY "installment_payments_select" ON public.installment_payments FOR SELECT TO authenticated USING (true);
CREATE POLICY "installment_payments_insert" ON public.installment_payments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "installment_payments_update" ON public.installment_payments FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- 6. Grant permissions
GRANT ALL ON public.stock_transactions TO authenticated, service_role;
GRANT ALL ON public.installment_payments TO authenticated, service_role;

-- 7. Create RPC for receiving stock (SECURITY DEFINER to bypass permissions)
CREATE OR REPLACE FUNCTION receive_stock(
    p_product_id UUID,
    p_store_id UUID,
    p_quantity INTEGER,
    p_unit_cost NUMERIC DEFAULT 0,
    p_reference VARCHAR DEFAULT NULL,
    p_supplier VARCHAR DEFAULT NULL,
    p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tx_id UUID;
    v_prev_qty INTEGER;
    v_new_qty INTEGER;
BEGIN
    -- Get current stock
    SELECT COALESCE(stock_quantity, 0) INTO v_prev_qty
    FROM product_stock WHERE product_id = p_product_id AND store_id = p_store_id;

    IF v_prev_qty IS NULL THEN
        v_prev_qty := 0;
        INSERT INTO product_stock (product_id, store_id, stock_quantity)
        VALUES (p_product_id, p_store_id, p_quantity);
        v_new_qty := p_quantity;
    ELSE
        v_new_qty := v_prev_qty + p_quantity;
        UPDATE product_stock SET stock_quantity = v_new_qty, updated_at = NOW()
        WHERE product_id = p_product_id AND store_id = p_store_id;
    END IF;

    -- Also update products table
    UPDATE products SET stock_quantity = COALESCE(stock_quantity, 0) + p_quantity WHERE id = p_product_id;

    -- Record transaction
    INSERT INTO stock_transactions (
        product_id, store_id, transaction_type, quantity,
        previous_quantity, new_quantity, unit_cost,
        total_cost, reference_number, supplier_name, notes
    ) VALUES (
        p_product_id, p_store_id, 'receive', p_quantity,
        v_prev_qty, v_new_qty, p_unit_cost,
        p_unit_cost * p_quantity, p_reference, p_supplier, p_notes
    ) RETURNING id INTO v_tx_id;

    RETURN v_tx_id;
END;
$$;

-- 8. Create RPC for recording installment payment
CREATE OR REPLACE FUNCTION record_installment_payment(
    p_installment_id UUID,
    p_amount NUMERIC,
    p_payment_method VARCHAR DEFAULT 'cash',
    p_received_by_name VARCHAR DEFAULT NULL,
    p_reference VARCHAR DEFAULT NULL,
    p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_payment_id UUID;
    v_current_paid NUMERIC;
    v_total NUMERIC;
    v_new_paid NUMERIC;
    v_new_remaining NUMERIC;
    v_months_total INTEGER;
    v_installment_amount NUMERIC;
    v_new_months_paid INTEGER;
    v_sale_id UUID;
BEGIN
    -- Get installment details
    SELECT paid_amount, total_amount, number_of_months, installment_amount, sale_id
    INTO v_current_paid, v_total, v_months_total, v_installment_amount, v_sale_id
    FROM installments WHERE id = p_installment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Installment not found';
    END IF;

    v_new_paid := COALESCE(v_current_paid, 0) + p_amount;
    v_new_remaining := GREATEST(v_total - v_new_paid, 0);
    v_new_months_paid := CASE 
        WHEN v_installment_amount > 0 THEN LEAST(FLOOR(v_new_paid / v_installment_amount)::INTEGER, v_months_total)
        ELSE 0 
    END;

    -- Insert payment record
    INSERT INTO installment_payments (
        installment_id, amount, payment_method, payment_date,
        received_by_name, reference_number, notes
    ) VALUES (
        p_installment_id, p_amount, p_payment_method, CURRENT_DATE,
        p_received_by_name, p_reference, p_notes
    ) RETURNING id INTO v_payment_id;

    -- Update installment
    UPDATE installments SET
        paid_amount = v_new_paid,
        remaining_amount = v_new_remaining,
        months_paid = v_new_months_paid,
        status = CASE
            WHEN v_new_remaining <= 0 THEN 'completed'
            WHEN v_new_paid > 0 THEN 'partial'
            ELSE 'pending'
        END,
        updated_at = NOW()
    WHERE id = p_installment_id;

    -- Update sale paid_amount and remaining
    UPDATE sales SET
        paid_amount = COALESCE(paid_amount, 0) + p_amount,
        remaining_amount = GREATEST(COALESCE(remaining_amount, 0) - p_amount, 0),
        status = CASE WHEN GREATEST(COALESCE(remaining_amount, 0) - p_amount, 0) <= 0 THEN 'completed' ELSE status END,
        updated_at = NOW()
    WHERE id = v_sale_id;

    RETURN v_payment_id;
END;
$$;

GRANT EXECUTE ON FUNCTION receive_stock TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION record_installment_payment TO authenticated, service_role;

SELECT 'Schema updates completed!' as status;
