-- Fix existing sales with incorrect payment methods
-- This updates sales where payment_method should be 'transfer' but was stored incorrectly

-- First, let's see what payment methods exist in the payment_methods table
SELECT name, type FROM payment_methods WHERE is_active = true ORDER BY name;

-- Update sales where the payment method was set to a bank-type payment method
-- This maps known bank payment method names from payment_methods table to 'transfer'
UPDATE sales
SET payment_method = 'transfer'
WHERE EXISTS (
  SELECT 1 FROM payment_methods pm 
  WHERE pm.is_active = true 
    AND pm.type = 'bank'
    AND LOWER(pm.name) = LOWER(sales.payment_method)
);

-- Show current payment method distribution after update
SELECT 
  payment_method, 
  COUNT(*) as count, 
  SUM(total_amount) as total
FROM sales 
WHERE payment_method IS NOT NULL
GROUP BY payment_method
ORDER BY count DESC;

SELECT 'Payment methods fixed for bank-type payments!' as status;