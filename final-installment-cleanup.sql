-- =============================================
-- Final Cleanup and Synchronization for Installments
-- This script fixes existing data discrepancies and 
-- ensures that all installments and payments have correct store_id.
-- =============================================

-- 1. Backfill store_id in installments from sales
UPDATE installments i
SET store_id = s.store_id
FROM sales s
WHERE i.sale_id = s.id
AND i.store_id IS NULL;

-- 2. Backfill store_id in installment_payments from installments
UPDATE installment_payments ip
SET store_id = i.store_id
FROM installments i
WHERE ip.installment_id = i.id
AND ip.store_id IS NULL;

-- 3. Standardize remaining values
UPDATE installments
SET number_of_months = COALESCE(number_of_months, 1)
WHERE number_of_months IS NULL;

-- 4. Fix Progress (months_paid)
-- Recalculate based on payments if possible
UPDATE installments i
SET months_paid = LEAST(COALESCE((SELECT COUNT(*) FROM installment_payments WHERE installment_id = i.id), 0) + (CASE WHEN i.down_payment > 0 THEN 1 ELSE 0 END), i.number_of_months)
WHERE i.months_paid IS NULL OR i.months_paid = 0;

-- 5. Deduplicate installments
-- Keep the record with the most payments or the most recent one
DELETE FROM installments
WHERE id IN (
    SELECT id
    FROM (
        SELECT id,
               ROW_NUMBER() OVER (
                   PARTITION BY sale_id 
                   ORDER BY 
                       (SELECT COUNT(*) FROM installment_payments WHERE installment_id = installments.id) DESC, 
                       created_at DESC
               ) as row_num
        FROM installments
    ) t
    WHERE t.row_num > 1
);

-- 6. Ensure unique constraint on sale_id in installments
-- (Optionally run this after cleanup)
-- ALTER TABLE installments ADD CONSTRAINT installments_sale_id_unique UNIQUE (sale_id);

SELECT 'Installment data cleanup completed!' as status;
