-- Simple fix: Drop the restrictive constraint entirely
-- The frontend now handles payment method validation

-- Step 1: Drop the existing constraint completely
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;

-- Step 2: Verify the column allows NULL or add a simple default
-- Check current payment_method values
SELECT DISTINCT payment_method, COUNT(*) as count 
FROM sales 
GROUP BY payment_method;

-- Step 3: Update any NULL or empty payment methods to 'cash'
UPDATE sales 
SET payment_method = COALESCE(NULLIF(TRIM(payment_method), ''), 'cash')
WHERE payment_method IS NULL OR TRIM(payment_method) = '';

-- Step 4: Add a simple constraint that allows NULL (for flexibility)
-- This allows NULL which can be handled by the frontend or application logic
ALTER TABLE sales 
ADD CONSTRAINT sales_payment_method_simple_check 
CHECK (payment_method IS NULL OR payment_method IN ('cash', 'card', 'transfer', 'installment', 'Bank Transfer', 'Credit Card', 'Debit Card'));

-- Display completion message
SELECT 'Simple payment method constraint fix completed!' as status;

-- Check for any remaining issues
SELECT COUNT(*) as total_sales,
       SUM(CASE WHEN payment_method IS NULL OR payment_method = '' THEN 1 ELSE 0 END) as null_or_empty
FROM sales;