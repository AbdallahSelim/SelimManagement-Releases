-- =============================================
-- Create Installment Plan Function
-- Creates a consolidated installment plan when an installment sale is created
-- =============================================

-- Create function to create installment from sale
CREATE OR REPLACE FUNCTION create_installment_from_sale(
    p_sale_id UUID,
    p_customer_id UUID DEFAULT NULL,
    p_customer_name VARCHAR DEFAULT NULL,
    p_total_amount DECIMAL(12,2),
    p_down_payment DECIMAL(12,2),
    p_remaining_amount DECIMAL(12,2),
    p_number_of_months INTEGER DEFAULT 1,
    p_due_date DATE DEFAULT NULL,
    p_store_id UUID DEFAULT NULL,
    p_created_by UUID DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_installment_id UUID;
    v_start_date DATE;
    v_end_date DATE;
    v_installment_amount DECIMAL(12,2);
    v_due_day INTEGER;
BEGIN
    -- Calculate dates
    v_start_date := COALESCE(p_due_date, CURRENT_DATE);
    v_due_day := EXTRACT(DAY FROM v_start_date)::INTEGER;
    v_end_date := v_start_date + (p_number_of_months || ' months')::INTERVAL;
    
    -- Calculate monthly installment amount
    IF p_number_of_months > 0 THEN
        v_installment_amount := p_remaining_amount / p_number_of_months;
    ELSE
        v_installment_amount := p_remaining_amount;
    END IF;
    
    -- Create the consolidated installment record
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
        due_day,
        next_due_date,
        down_payment,
        status,
        store_id,
        created_by
    ) VALUES (
        p_sale_id,
        p_customer_id,
        p_customer_name,
        p_total_amount,
        p_down_payment,
        p_remaining_amount,
        v_installment_amount,
        p_number_of_months,
        CASE WHEN p_down_payment > 0 THEN 1 ELSE 0 END,
        v_start_date,
        v_end_date,
        v_due_day,
        CASE WHEN p_remaining_amount > 0 THEN v_start_date ELSE NULL END,
        p_down_payment,
        CASE 
            WHEN p_remaining_amount <= 0 THEN 'completed'
            WHEN p_down_payment > 0 THEN 'partial'
            ELSE 'pending'
        END,
        p_store_id,
        p_created_by
    )
    RETURNING id INTO v_installment_id;
    
    RETURN v_installment_id;
END;
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION create_installment_from_sale TO authenticated;

SELECT 'create_installment_from_sale function created successfully!' as status;