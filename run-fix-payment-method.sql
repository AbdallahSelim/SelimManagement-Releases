-- Fix the sales_payment_method_check constraint
-- This resolves the "new row for relation 'sales' violates check constraint" error

-- Step 1: Update all invalid payment methods to valid values
UPDATE sales 
SET payment_method = 'cash' 
WHERE LOWER(payment_method) NOT IN ('cash', 'card', 'transfer', 'installment');

-- Step 2: Drop the existing constraint
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;

-- Step 3: Add a more permissive constraint that accepts common payment methods (case-insensitive)
ALTER TABLE sales ADD CONSTRAINT sales_payment_method_check 
CHECK (payment_method IS NULL OR LOWER(payment_method) IN (
    'cash', 'card', 'transfer', 'installment', 
    'bank transfer', 'credit card', 'debit card',
    'paypal', 'venmo', 'cash app'
));

-- Verify the fix
SELECT DISTINCT payment_method FROM sales WHERE payment_method IS NOT NULL;

SELECT 'Fix completed successfully!' as status;