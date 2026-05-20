-- =============================================
-- Fix Customers Table Constraints - Match Frontend Values
-- Run this in Supabase SQL Editor
-- =============================================

-- Drop the existing constraint
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_customer_type_check;

-- Recreate with ALL values that the frontend uses
ALTER TABLE customers ADD CONSTRAINT customers_customer_type_check
    CHECK (customer_type IN (
        'regular',
        'vip',
        'bad_payer',
        'thief',
        'transferred_to_collections'
    ) OR customer_type IS NULL);

-- Ensure the column allows NULL and has a default
ALTER TABLE customers ALTER COLUMN customer_type DROP NOT NULL;
ALTER TABLE customers ALTER COLUMN customer_type SET DEFAULT 'regular';

-- Update any NULL or empty values to 'regular'
UPDATE customers SET customer_type = 'regular'
WHERE customer_type IS NULL OR customer_type = '';

NOTIFY pgrst, 'reload schema';

SELECT 'Customer constraints fixed to match frontend values!' as status;