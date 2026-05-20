-- Debug script to see what's in the sales table and what's violating the constraint

-- Show all unique payment method values
SELECT DISTINCT payment_method, COUNT(*) as count 
FROM sales 
WHERE payment_method IS NOT NULL
GROUP BY payment_method
ORDER BY count DESC;

-- Show sample of records with problematic payment methods
SELECT id, invoice_number, payment_method, created_at
FROM sales 
WHERE payment_method IS NOT NULL 
AND LOWER(payment_method) NOT IN ('cash', 'card', 'transfer', 'installment')
LIMIT 20;

-- Check if payment_methods table exists and has data
SELECT * FROM payment_methods LIMIT 10;

-- Check current constraint
SELECT conname, pg_get_constraintdef(oid) 
FROM pg_constraint 
WHERE conname = 'sales_payment_method_check';