-- Add missing column 'customer_name' to 'sales_returns' table
ALTER TABLE sales_returns ADD COLUMN IF NOT EXISTS customer_name TEXT;

-- Add missing column 'sale_id' to 'installment_payments' table
-- Assuming sale_id references the sales table. Adjust if it references installments.
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS sale_id UUID REFERENCES sales(id);

-- Add missing column 'updated_at' to 'purchase_notifications' table
ALTER TABLE purchase_notifications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now());

-- Fix foreign key constraint error in 'commission_calculations' table
-- Since offline calculated_by might not exist in Supabase auth.users, drop the constraint.
ALTER TABLE commission_calculations DROP CONSTRAINT IF EXISTS commission_calculations_calculated_by_fkey;

-- Refresh Supabase Schema Cache (this tells PostgREST to reload the schema and recognize the new columns)
NOTIFY pgrst, 'reload schema';
