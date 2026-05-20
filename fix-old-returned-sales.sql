-- Fix: Recover sales records that were returned but not updated due to CHECK constraint
-- The old code tried to set status='returned' which failed because only
-- 'pending', 'completed', 'cancelled', 'refunded' are allowed.

-- Step 1: Find sales that have returns but still show as completed/unreturned
UPDATE sales s
SET
  total_amount = GREATEST(0, s.total_amount - COALESCE(ret.total_return, 0)),
  paid_amount = LEAST(
    GREATEST(0, s.total_amount - COALESCE(ret.total_return, 0)),
    s.paid_amount
  ),
  remaining_amount = GREATEST(0, 
    GREATEST(0, s.total_amount - COALESCE(ret.total_return, 0)) 
    - LEAST(GREATEST(0, s.total_amount - COALESCE(ret.total_return, 0)), s.paid_amount)
  ),
  returned = true,
  status = CASE 
    WHEN GREATEST(0, s.total_amount - COALESCE(ret.total_return, 0)) <= 0 THEN 'refunded'
    ELSE s.status
  END
FROM (
  SELECT 
    sale_id,
    SUM(total_amount) as total_return
  FROM sales_returns
  GROUP BY sale_id
) ret
WHERE s.id = ret.sale_id
  AND (s.returned IS NULL OR s.returned = false);

-- Step 2: Verify the fix
SELECT 
  s.id, 
  s.invoice_number, 
  s.total_amount, 
  s.status, 
  s.returned,
  r.total_return
FROM sales s
JOIN (
  SELECT sale_id, SUM(total_amount) as total_return
  FROM sales_returns
  GROUP BY sale_id
) r ON s.id = r.sale_id
WHERE s.returned = true OR s.status = 'refunded';

SELECT 'Fixed ' || COUNT(*) || ' sales records' as status
FROM sales s
JOIN (
  SELECT sale_id
  FROM sales_returns
  GROUP BY sale_id
) r ON s.id = r.sale_id
WHERE s.returned = true OR s.status = 'refunded';
