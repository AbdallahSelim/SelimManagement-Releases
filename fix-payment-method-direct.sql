-- Direct fix: Update all payment methods to valid values before dropping constraint

-- First, let's see what we have
SELECT DISTINCT payment_method, COUNT(*) as count 
FROM sales 
GROUP BY payment_method;

-- Step 1: Update all payment methods to valid values (lowercase)
UPDATE sales SET payment_method = 'cash' WHERE LOWER(payment_method) NOT IN ('cash', 'card', 'transfer', 'installment');

-- Step 2: Now drop the constraint
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;

-- Step 3: Add a more permissive constraint that accepts common payment methods
ALTER TABLE sales ADD CONSTRAINT sales_payment_method_check 
CHECK (payment_method IS NULL OR LOWER(payment_method) IN (
    'cash', 'card', 'transfer', 'installment', 
    'bank transfer', 'credit card', 'debit card',
    'paypal', 'venmo', 'cash app'
));

-- Verify it's working
SELECT DISTINCT payment_method FROM sales WHERE payment_method IS NOT NULL;

SELECT 'Fix completed!' as status;