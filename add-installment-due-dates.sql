-- =============================================
-- Add due date tracking to installments
-- This enables checking overdues and upcoming due dates
-- =============================================

-- 1. Add next_due_date column to track the actual upcoming due date
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS next_due_date DATE;

-- 2. Add last_payment_date to track when last payment was made
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS last_payment_date DATE;

-- 3. Create indexes for efficient date-based queries
CREATE INDEX IF NOT EXISTS idx_installments_next_due_date ON public.installments(next_due_date);
CREATE INDEX IF NOT EXISTS idx_installments_status_due ON public.installments(status, next_due_date);

-- 4. Update function to properly set next_due_date when creating installment
-- This function updates installments with proper due dates
CREATE OR REPLACE FUNCTION update_installment_due_dates()
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
    v_inst RECORD;
    v_due_day INTEGER;
    v_next_due DATE;
    v_today DATE := CURRENT_DATE;
BEGIN
    -- Loop through all installments that need due date update
    FOR v_inst IN 
        SELECT id, start_date, due_day, status, next_due_date 
        FROM installments 
        WHERE status NOT IN ('completed', 'cancelled')
    LOOP
        v_due_day := COALESCE(v_inst.due_day, 1);
        
        -- Calculate next due date based on start_date and due_day
        v_next_due := DATE_TRUNC('month', v_inst.start_date)::DATE + (v_due_day - 1);
        
        -- If next due date is in the past, move to next month
        WHILE v_next_due < v_today LOOP
            v_next_due := v_next_due + INTERVAL '1 month';
        END LOOP;
        
        -- Update the next_due_date
        UPDATE installments 
        SET next_due_date = v_next_due,
            updated_at = NOW()
        WHERE id = v_inst.id;
    END LOOP;
END;
$$;

-- 5. Create function to check and update overdue status based on due dates
CREATE OR REPLACE FUNCTION update_overdue_status()
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
    v_today DATE := CURRENT_DATE;
BEGIN
    -- Update status to overdue where next_due_date has passed and not completed
    UPDATE installments 
    SET status = 'overdue',
        updated_at = NOW()
    WHERE status NOT IN ('completed', 'cancelled')
      AND next_due_date IS NOT NULL
      AND next_due_date < v_today;
END;
$$;

-- 6. Create a view for upcoming and overdue installments
CREATE OR REPLACE VIEW installment_due_dates AS
SELECT 
    i.id,
    i.sale_id,
    i.customer_id,
    c.name as customer_name,
    c.phone,
    i.total_amount,
    i.paid_amount,
    i.remaining_amount,
    i.installment_amount,
    i.number_of_months,
    i.months_paid,
    i.start_date,
    i.end_date,
    i.due_day,
    i.next_due_date,
    i.last_payment_date,
    i.status,
    CASE 
        WHEN i.status = 'completed' THEN 'Completed'
        WHEN i.next_due_date < CURRENT_DATE THEN 'Overdue'
        WHEN i.next_due_date <= CURRENT_DATE + INTERVAL '7 days' THEN 'Due Soon'
        WHEN i.next_due_date <= CURRENT_DATE + INTERVAL '30 days' THEN 'Upcoming'
        ELSE 'Future'
    END as due_status,
    CASE 
        WHEN i.next_due_date < CURRENT_DATE THEN (CURRENT_DATE - i.next_due_date)::INTEGER
        ELSE 0
    END as days_overdue,
    CASE 
        WHEN i.next_due_date IS NOT NULL AND i.next_due_date >= CURRENT_DATE 
        THEN (i.next_due_date - CURRENT_DATE)::INTEGER
        ELSE NULL
    END as days_until_due,
    i.created_at,
    i.updated_at
FROM installments i
LEFT JOIN customers c ON c.id = i.customer_id;

-- 7. Grant permissions
GRANT SELECT ON installment_due_dates TO authenticated;

-- 8. Run initial update to populate due dates
SELECT update_installment_due_dates();
SELECT update_overdue_status();

SELECT 'Due date tracking columns added successfully!' as status;
