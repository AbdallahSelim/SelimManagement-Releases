-- Add invoice counter columns to stores table if not exist
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS installment_invoice_counter INTEGER DEFAULT 1;

-- Update existing stores counters based on existing sales
UPDATE stores s SET 
    cash_invoice_counter = COALESCE((SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5 FOR 5) AS INTEGER)) FROM sales WHERE store_id = s.id AND sale_type = 'cash' AND invoice_number LIKE 'C%'), 1) + 1,
    installment_invoice_counter = COALESCE((SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5 FOR 5) AS INTEGER)) FROM sales WHERE store_id = s.id AND sale_type = 'installment' AND invoice_number LIKE 'N%'), 1) + 1
WHERE s.cash_invoice_counter = 1 AND s.installment_invoice_counter = 1;

SELECT 'Added invoice counters to stores!' as status;
