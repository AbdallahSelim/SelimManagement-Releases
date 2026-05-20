-- Drop the foreign key constraints that are blocking the upload of returns and installments
-- This allows the offline-first queue to upload records even if the parent 'sale' record 
-- hasn't synced yet or was deleted.
ALTER TABLE sales_returns DROP CONSTRAINT IF EXISTS sales_returns_sale_id_fkey;
ALTER TABLE installment_payments DROP CONSTRAINT IF EXISTS installment_payments_sale_id_fkey;

-- Force schema reload
NOTIFY pgrst, 'reload schema';
