-- Complete Invoice Number System
-- Cash: {prefix}{DDMMYYYY}-{XXXX} (resets daily)
-- Installment: {prefix}-{XXXXX} (sequential, no date)

-- First, update the stores table to add the new columns
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_invoice_prefix VARCHAR(5) DEFAULT 'N';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS last_cash_date DATE;

-- Update existing stores
UPDATE stores SET 
    cash_invoice_prefix = 'C',
    laybuy_invoice_prefix = 'N',
    cash_daily_counter = 1,
    laybuy_counter = 1,
    last_cash_date = CURRENT_DATE
WHERE cash_invoice_prefix IS NULL;

-- Check current settings
SELECT id, name_en, cash_invoice_prefix, laybuy_invoice_prefix, cash_daily_counter, laybuy_counter 
FROM stores;

SELECT 'Store columns added!' as status;
