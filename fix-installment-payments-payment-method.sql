-- Fix the installment_payments_payment_method_check constraint
-- This resolves the "new row for relation 'installment_payments' violates check constraint" error

-- The payment methods are loaded dynamically from the payment_methods table,
-- so we need to accept any valid payment method value

-- Step 1: Drop the existing constraint (if it exists)
ALTER TABLE installment_payments DROP CONSTRAINT IF EXISTS installment_payments_payment_method_check;

-- Step 2: Add a completely permissive constraint that accepts any non-empty value
-- This allows flexibility since payment methods are managed in the payment_methods table
ALTER TABLE installment_payments
ADD CONSTRAINT installment_payments_payment_method_check
CHECK (
    payment_method IS NULL OR 
    length(trim(payment_method)) > 0
);

-- Step 3: Verify the constraint was added
SELECT 
    conname AS constraint_name,
    pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conname = 'installment_payments_payment_method_check';

-- Also fix the same issue on the sales table if it exists
-- Step 4: Drop sales payment method constraint if exists
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;

-- Step 5: Add permissive constraint for sales as well
ALTER TABLE sales
ADD CONSTRAINT sales_payment_method_check
CHECK (
    payment_method IS NULL OR 
    length(trim(payment_method)) > 0
);

-- Verify both constraints
SELECT 
    conname AS constraint_name,
    pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conname IN ('installment_payments_payment_method_check', 'sales_payment_method_check');