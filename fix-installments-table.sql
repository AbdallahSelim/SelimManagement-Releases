-- Add ALL missing columns to installments table
-- Run this to ensure all required columns exist

-- Add monthly_payment column if not exists
ALTER TABLE installments ADD COLUMN IF NOT EXISTS monthly_payment NUMERIC(10, 2);

-- Add installment_amount column (alternative name)
ALTER TABLE installments ADD COLUMN IF NOT EXISTS installment_amount NUMERIC(10, 2);

-- Add months column if not exists  
ALTER TABLE installments ADD COLUMN IF NOT EXISTS months INTEGER;

-- Add number_of_months column (alternative name)
ALTER TABLE installments ADD COLUMN IF NOT EXISTS number_of_months INTEGER;

-- Add next_payment_date column if not exists
ALTER TABLE installments ADD COLUMN IF NOT EXISTS next_payment_date DATE;

-- Add next_due_date column if not exists
ALTER TABLE installments ADD COLUMN IF NOT EXISTS next_due_date DATE;

-- Add customer_name column if not exists
ALTER TABLE installments ADD COLUMN IF NOT EXISTS customer_name TEXT;

-- Add due_day column if not exists
ALTER TABLE installments ADD COLUMN IF NOT EXISTS due_day INTEGER;

-- Add start_date column if not exists
ALTER TABLE installments ADD COLUMN IF NOT EXISTS start_date DATE;

-- Add end_date column if not exists
ALTER TABLE installments ADD COLUMN IF NOT EXISTS end_date DATE;

-- Add months_paid column if not exists
ALTER TABLE installments ADD COLUMN IF NOT EXISTS months_paid INTEGER;

-- Verify the columns exist
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'installments'
ORDER BY ordinal_position;
