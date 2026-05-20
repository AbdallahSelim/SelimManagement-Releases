-- Update record_installment_payment function to save store_id
-- This allows tracking which store received the payment

-- Drop ALL old versions of the function to avoid "function name is not unique" error
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (SELECT oid::regprocedure::text as func_signature
              FROM pg_proc
              WHERE proname = 'record_installment_payment')
    LOOP
        EXECUTE 'DROP FUNCTION IF EXISTS ' || r.func_signature || ' CASCADE';
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION record_installment_payment(
    p_installment_id UUID,
    p_amount NUMERIC,
    p_payment_method VARCHAR DEFAULT 'cash',
    p_received_by_name VARCHAR DEFAULT NULL,
    p_reference VARCHAR DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_store_id UUID DEFAULT NULL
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
    v_store_id UUID;
BEGIN
    -- Get installment details
    SELECT paid_amount, total_amount, number_of_months, installment_amount, sale_id
    INTO v_current_paid, v_total, v_months_total, v_installment_amount, v_sale_id
    FROM installments WHERE id = p_installment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Installment not found';
    END IF;

    -- Use provided store_id or get from sale
    IF p_store_id IS NOT NULL THEN
        v_store_id := p_store_id;
    ELSE
        SELECT store_id INTO v_store_id
        FROM sales WHERE id = v_sale_id;
    END IF;

    v_new_paid := COALESCE(v_current_paid, 0) + p_amount;
    v_new_remaining := GREATEST(v_total - v_new_paid, 0);
    v_new_months_paid := CASE
        WHEN v_installment_amount > 0 THEN LEAST(FLOOR(v_new_paid / v_installment_amount)::INTEGER, v_months_total)
        ELSE 0
    END;

    -- Insert payment record with store_id
    INSERT INTO installment_payments (
        installment_id, amount, payment_method, payment_date,
        received_by_name, reference_number, notes, store_id
    ) VALUES (
        p_installment_id, p_amount, p_payment_method, CURRENT_DATE,
        p_received_by_name, p_reference, p_notes, v_store_id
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

    -- Accounting entry creation
    DECLARE
        v_debit_account_id UUID;
        v_receivables_account_id UUID;
        v_journal_items JSONB;
        v_invoice_number TEXT;
    BEGIN
        -- Get payment method account from payment_methods table (preferred)
        SELECT ledger_account_id INTO v_debit_account_id
        FROM payment_methods
        WHERE name ILIKE p_payment_method OR code ILIKE p_payment_method OR name_ar ILIKE p_payment_method
        LIMIT 1;

        -- Fallback to Cash (1102) if method not found in database or ledger_account_id is null
        IF v_debit_account_id IS NULL THEN
            SELECT id INTO v_debit_account_id FROM chart_of_accounts WHERE account_code = '1102' LIMIT 1;
        END IF;

        -- Get Receivables account (1101)
        SELECT id INTO v_receivables_account_id FROM chart_of_accounts WHERE account_code = '1101' LIMIT 1;

        -- Get invoice number for reference
        SELECT invoice_number INTO v_invoice_number FROM sales WHERE id = v_sale_id;

        -- Only attempt to create entry if we have the accounts
        IF v_debit_account_id IS NOT NULL AND v_receivables_account_id IS NOT NULL THEN
            v_journal_items := jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_debit_account_id,
                    'debit_amount', p_amount,
                    'credit_amount', 0,
                    'description', 'Installment payment received - ' || COALESCE(v_invoice_number, ''),
                    'reference_id', v_payment_id,
                    'reference_type', 'payment',
                    'line_number', 1
                ),
                jsonb_build_object(
                    'account_id', v_receivables_account_id,
                    'debit_amount', 0,
                    'credit_amount', p_amount,
                    'description', 'Credit applied to receivables - ' || COALESCE(v_invoice_number, ''),
                    'reference_id', v_payment_id,
                    'reference_type', 'payment',
                    'line_number', 2
                )
            );

            -- Attempt to create journal entry using the security definer function
            -- This function also updates account balances automatically
            PERFORM create_journal_entry(
                CURRENT_DATE,
                'Installment Payment - Invoice ' || COALESCE(v_invoice_number, ''),
                COALESCE(p_reference, v_invoice_number, v_payment_id::text),
                v_store_id,
                NULL,  -- Could pass in user id if available in params
                v_journal_items
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        -- If accounting fails, we still allow the payment record to stand
        RAISE NOTICE 'Installment payment accounting failed: %', SQLERRM;
    END;

    RETURN v_payment_id;
END;
$$;

GRANT EXECUTE ON FUNCTION record_installment_payment TO authenticated, service_role;

SELECT 'record_installment_payment function updated with store_id!' as status;
