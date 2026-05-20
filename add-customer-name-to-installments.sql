-- Add missing customer_name column to installments table
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS customer_name VARCHAR(200);

-- Also add any other missing columns that might be needed
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS down_payment DECIMAL(12,2) DEFAULT 0;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS due_day INTEGER DEFAULT 1;

SELECT 'Added customer_name column to installments' as status;