-- =============================================
-- Complete Stores Invoice Prefix Fix
-- Run this to ensure all stores have proper invoice prefix columns
-- =============================================

-- 1. Add all required columns (if not exists)
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_prefix VARCHAR(10) DEFAULT 'C';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laypay_prefix VARCHAR(10) DEFAULT 'N';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(10) DEFAULT 'C';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS installment_invoice_prefix VARCHAR(10) DEFAULT 'N';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS receive_prefix VARCHAR(10) DEFAULT 'REC';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS last_cash_date DATE DEFAULT CURRENT_DATE;

-- 2. Migrate data from old columns to new ones (if needed)
UPDATE stores SET
cash_prefix = COALESCE(cash_prefix, cash_invoice_prefix, 'C'),
laypay_prefix = COALESCE(laypay_prefix, installment_invoice_prefix, 'N');

-- 3. Update ALL existing stores with unique prefixes for each store
-- You can customize these values based on your store names
UPDATE stores SET
cash_prefix = CASE
WHEN name_en ILIKE '%main%' OR name_en ILIKE '%اول%' THEN 'MC'
WHEN name_en ILIKE '%branch%' OR name_en ILIKE '%فرع%' THEN 'BR'
WHEN name_en ILIKE '%shop%' OR name_en ILIKE '%متجر%' THEN 'SH'
ELSE 'ST'
END,
laypay_prefix = CASE
WHEN name_en ILIKE '%main%' OR name_en ILIKE '%اول%' THEN 'NL'
WHEN name_en ILIKE '%branch%' OR name_en ILIKE '%فرع%' THEN 'BL'
WHEN name_en ILIKE '%shop%' OR name_en ILIKE '%متجر%' THEN 'SL'
ELSE 'LN'
END,
cash_invoice_prefix = CASE
WHEN name_en ILIKE '%main%' OR name_en ILIKE '%اول%' THEN 'MC'
WHEN name_en ILIKE '%branch%' OR name_en ILIKE '%فرع%' THEN 'BR'
WHEN name_en ILIKE '%shop%' OR name_en ILIKE '%متجر%' THEN 'SH'
ELSE 'ST'
END,
installment_invoice_prefix = CASE
WHEN name_en ILIKE '%main%' OR name_en ILIKE '%اول%' THEN 'NL'
WHEN name_en ILIKE '%branch%' OR name_en ILIKE '%فرع%' THEN 'BL'
WHEN name_en ILIKE '%shop%' OR name_en ILIKE '%متجر%' THEN 'SL'
ELSE 'LN'
END
WHERE cash_prefix IS NULL OR laypay_prefix IS NULL OR cash_prefix = 'C';

-- 4. For stores that already have prefixes, ensure they are properly set
-- (Don't override if already customized)
UPDATE stores SET
cash_prefix = COALESCE(NULLIF(cash_prefix, ''), 'C'),
laypay_prefix = COALESCE(NULLIF(laypay_prefix, ''), 'N')
WHERE cash_prefix IS NULL OR cash_prefix = '' OR laypay_prefix IS NULL OR laypay_prefix = '';

-- 5. Create proper indexes for concurrent invoice generation
CREATE INDEX IF NOT EXISTS idx_sales_store_invoice ON sales(store_id, invoice_number);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_number ON sales(invoice_number);

-- 6. Grant permissions
GRANT USAGE ON SCHEMA public TO authenticated, anon;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, anon, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, anon, service_role;

SELECT 'Store prefixes fixed for all stores!' as status;