-- Add missing column 'invoice_number' to 'sales_returns' table
ALTER TABLE sales_returns ADD COLUMN IF NOT EXISTS invoice_number TEXT;

-- Add missing column 'updated_at' to 'installment_payments' table
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now());

-- Refresh Supabase Schema Cache (this tells PostgREST to reload the schema and recognize the new columns)
NOTIFY pgrst, 'reload schema';
