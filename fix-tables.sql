-- Fix installment_payments table - add missing columns
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS received_by_name TEXT;
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS reference_number TEXT;

-- Fix customers table - remove duplicate columns if they exist and add missing ones
-- First add missing columns
ALTER TABLE customers ADD COLUMN IF NOT EXISTS name_ar VARCHAR(200);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS national_id VARCHAR(50);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS work_address TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_type VARCHAR(50) DEFAULT 'regular';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- Check current columns
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'customers'
ORDER BY ordinal_position;

-- Check installment_payments columns
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'installment_payments'
ORDER BY ordinal_position;
