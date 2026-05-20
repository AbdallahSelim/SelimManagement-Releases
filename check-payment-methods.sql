-- Check what payment methods are stored in sales table
SELECT 
  payment_method, 
  COUNT(*) as count, 
  SUM(total_amount) as total
FROM sales 
WHERE payment_method IS NOT NULL
GROUP BY payment_method
ORDER BY count DESC;