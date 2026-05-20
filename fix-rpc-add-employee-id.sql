-- Fix process_sale_with_accounting to also set employee_id on sales record
-- This ensures the employee name appears in Sales Invoices

CREATE OR REPLACE FUNCTION public.process_sale_with_accounting(
    p_sale_type VARCHAR(20),
    p_total_amount DECIMAL(12,2),
    p_down_payment DECIMAL(12,2),
    p_amount_received DECIMAL(12,2),
    p_customer_id UUID,
    p_customer_name VARCHAR(200),
    p_store_id UUID,
    p_items JSONB,
    p_payment_method VARCHAR(20) DEFAULT NULL,
    p_created_by UUID DEFAULT NULL,
    p_due_date DATE DEFAULT NULL,
    p_months INTEGER DEFAULT 1
)
RETURNS UUID AS $$
DECLARE
    v_sale_id UUID;
    v_invoice_number VARCHAR(50);
    v_journal_entry_id UUID;
    v_cash_surplus_id UUID;
    v_change_amount DECIMAL(12,2);
    v_employee_id UUID;

    -- Account IDs
    v_cash_account_id UUID;
    v_sales_revenue_account_id UUID;
    v_receivables_account_id UUID;
    v_surplus_account_id UUID;
    v_inventory_account_id UUID;
    v_cogs_account_id UUID;

    v_item JSONB;
    v_line_number INTEGER := 1;
    v_items_array JSONB := jsonb_build_array();
    v_total_cogs DECIMAL(12,2) := 0;

BEGIN
    -- 0. Resolve employee_id from created_by (auth.users -> employees.user_id)
    SELECT id INTO v_employee_id FROM employees WHERE user_id = p_created_by LIMIT 1;

    -- 1. Generate invoice number based on store and sale type
    DECLARE
        v_cash_prefix VARCHAR(5) DEFAULT 'C';
        v_laybuy_prefix VARCHAR(5) DEFAULT 'N';
        v_daily_counter INTEGER;
        v_laybuy_counter INTEGER;
        v_date_str VARCHAR(8);
        v_today DATE;
        v_last_cash_date DATE;
    BEGIN
        v_today := CURRENT_DATE;
        v_date_str := TO_CHAR(v_today, 'DDMMYYYY');

        IF p_store_id IS NOT NULL THEN
            SELECT
                COALESCE(cash_invoice_prefix, 'C'),
                COALESCE(laybuy_invoice_prefix, 'N'),
                COALESCE(cash_daily_counter, 1),
                COALESCE(laybuy_counter, 1),
                last_cash_date
            INTO v_cash_prefix, v_laybuy_prefix, v_daily_counter, v_laybuy_counter, v_last_cash_date
            FROM stores WHERE id = p_store_id;

            IF v_last_cash_date IS NULL OR v_last_cash_date <> v_today THEN
                v_daily_counter := 1;
            END IF;
        END IF;

        IF p_sale_type = 'cash' THEN
            v_invoice_number := v_cash_prefix || v_date_str || '-' || LPAD(v_daily_counter::text, 4, '0');
            UPDATE stores SET
                cash_daily_counter = COALESCE(cash_daily_counter, 1) + 1,
                last_cash_date = v_today
            WHERE id = p_store_id;
        ELSE
            v_invoice_number := v_laybuy_prefix || '-' || LPAD(v_laybuy_counter::text, 5, '0');
            UPDATE stores SET laybuy_counter = COALESCE(laybuy_counter, 1) + 1 WHERE id = p_store_id;
        END IF;
    END;

    -- 2. Get GL account IDs
    SELECT id INTO v_cash_account_id FROM chart_of_accounts WHERE account_code = '1102' LIMIT 1;
    SELECT id INTO v_sales_revenue_account_id FROM chart_of_accounts WHERE account_code = '4101' LIMIT 1;
    SELECT id INTO v_receivables_account_id FROM chart_of_accounts WHERE account_code = '1101' LIMIT 1;
    SELECT id INTO v_surplus_account_id FROM chart_of_accounts WHERE account_code = '4450' LIMIT 1;
    SELECT id INTO v_inventory_account_id FROM chart_of_accounts WHERE account_code = '1201' LIMIT 1;
    SELECT id INTO v_cogs_account_id FROM chart_of_accounts WHERE account_code = '5101' LIMIT 1;

    -- 3. Create the sale record (now with employee_id)
    INSERT INTO sales (
        invoice_number,
        sale_type,
        customer_id,
        customer_name,
        total_amount,
        paid_amount,
        remaining_amount,
        down_payment,
        status,
        store_id,
        created_by,
        employee_id,
        payment_method
    ) VALUES (
        v_invoice_number,
        p_sale_type,
        p_customer_id,
        p_customer_name,
        p_total_amount,
        CASE WHEN p_sale_type = 'cash' THEN p_total_amount ELSE p_down_payment END,
        CASE WHEN p_sale_type = 'cash' THEN 0 ELSE p_total_amount - p_down_payment END,
        CASE WHEN p_sale_type = 'installment' THEN p_down_payment ELSE p_total_amount END,
        CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
        p_store_id,
        p_created_by,
        v_employee_id,
        p_payment_method
    ) RETURNING id INTO v_sale_id;

    -- 4. Create sale items and calculate COGS
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        INSERT INTO sale_items (
            sale_id,
            product_id,
            product_name,
            quantity,
            unit_price,
            total_price,
            store_id
        ) VALUES (
            v_sale_id,
            (v_item->>'product_id')::uuid,
            v_item->>'product_name',
            (v_item->>'qty')::integer,
            (v_item->>'price')::decimal,
            (v_item->>'subtotal')::decimal,
            p_store_id
        );

        v_total_cogs := v_total_cogs + ((v_item->>'subtotal')::decimal * 0.5);
    END LOOP;

    -- 5. Handle cash surplus if amount received > total
    IF p_sale_type = 'cash' AND p_amount_received IS NOT NULL AND p_amount_received > p_total_amount THEN
        v_change_amount := p_amount_received - p_total_amount;

        IF v_change_amount > 0 THEN
            INSERT INTO cash_surplus (
                sale_id,
                customer_id,
                customer_name,
                amount,
                reason,
                store_id,
                created_by
            ) VALUES (
                v_sale_id,
                p_customer_id,
                p_customer_name || ' (Change)',
                v_change_amount,
                'Change return for sale',
                p_store_id,
                p_created_by
            ) RETURNING id INTO v_cash_surplus_id;
        END IF;
    END IF;

    -- 6. Create journal entry
    v_journal_entry_id := gen_random_uuid();
    INSERT INTO journal_entries (
        id, entry_date, description, reference_number, branch_id, created_by, status
    ) VALUES (
        v_journal_entry_id,
        CURRENT_DATE,
        CASE WHEN p_sale_type = 'cash' THEN 'Cash Sale' ELSE 'Installment Sale' END,
        v_invoice_number,
        p_store_id,
        p_created_by,
        'posted'
    );

    -- 7. Create journal entry lines
    -- Debit: Cash (for cash) or Receivables (for installment)
    v_items_array := jsonb_build_array();

    IF p_sale_type = 'cash' THEN
        v_items_array := v_items_array || jsonb_build_object(
            'account_id', v_cash_account_id,
            'debit', p_total_amount,
            'credit', 0,
            'description', 'Cash received for sale ' || v_invoice_number
        );
    ELSE
        -- Debit receivables for the remaining amount
        IF p_down_payment > 0 THEN
            v_items_array := v_items_array || jsonb_build_object(
                'account_id', v_cash_account_id,
                'debit', p_down_payment,
                'credit', 0,
                'description', 'Down payment for installment ' || v_invoice_number
            );
        END IF;
        v_items_array := v_items_array || jsonb_build_object(
            'account_id', v_receivables_account_id,
            'debit', p_total_amount - p_down_payment,
            'credit', 0,
            'description', 'Receivable for installment ' || v_invoice_number
        );
    END IF;

    -- Credit: Sales Revenue
    v_items_array := v_items_array || jsonb_build_object(
        'account_id', v_sales_revenue_account_id,
        'debit', 0,
        'credit', p_total_amount,
        'description', 'Revenue for ' || v_invoice_number
    );

    -- If cash surplus exists, record it
    IF v_cash_surplus_id IS NOT NULL THEN
        v_items_array := v_items_array || jsonb_build_object(
            'account_id', v_surplus_account_id,
            'debit', 0,
            'credit', v_change_amount,
            'description', 'Change given to customer for ' || v_invoice_number
        );
    END IF;

    -- Insert journal entry lines
    INSERT INTO journal_entry_lines (
        journal_entry_id, account_id, debit, credit, description, line_number
    )
    SELECT
        v_journal_entry_id,
        (item->>'account_id')::uuid,
        (item->>'debit')::decimal,
        (item->>'credit')::decimal,
        item->>'description',
        v_line_number + row_number() OVER () - 1
    FROM jsonb_array_elements(v_items_array) AS item;

    -- 8. Create installment record if installment sale
    IF p_sale_type = 'installment' THEN
        DECLARE
            v_remaining DECIMAL(12,2) := p_total_amount - p_down_payment;
            v_monthly DECIMAL(12,2) := v_remaining / NULLIF(p_months, 0);
            v_first_due DATE;
        BEGIN
            v_first_due := COALESCE(p_due_date, CURRENT_DATE + INTERVAL '1 month');

            INSERT INTO installments (
                sale_id,
                customer_id,
                customer_name,
                total_amount,
                paid_amount,
                remaining_amount,
                installment_amount,
                number_of_months,
                months_paid,
                start_date,
                end_date,
                next_due_date,
                due_day,
                status,
                store_id,
                created_by
            ) VALUES (
                v_sale_id,
                p_customer_id,
                p_customer_name,
                p_total_amount,
                p_down_payment,
                v_remaining,
                ROUND(v_monthly, 2),
                p_months,
                CASE WHEN p_down_payment > 0 THEN 1 ELSE 0 END,
                CURRENT_DATE,
                CURRENT_DATE + (p_months || ' months')::INTERVAL,
                v_first_due,
                EXTRACT(DAY FROM v_first_due),
                CASE WHEN v_remaining <= 0 THEN 'completed' ELSE 'pending' END,
                p_store_id,
                p_created_by
            );
        END;
    END IF;

    RETURN v_sale_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO authenticated;
GRANT EXECUTE ON FUNCTION process_sale_with_accounting TO anon;

SELECT 'process_sale_with_accounting updated with employee_id fix!' as status;
