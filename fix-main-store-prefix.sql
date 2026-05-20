-- Fix the Main Store prefixes (set to single letters)
UPDATE stores SET 
    cash_invoice_prefix = 'M',
    installment_invoice_prefix = 'N',
    cash_invoice_counter = 1,
    installment_invoice_counter = 1
WHERE name_en = 'Main Store' OR name_en = 'Main';

-- Check current settings
SELECT id, name_en, cash_invoice_prefix, installment_invoice_prefix, cash_invoice_counter, installment_invoice_counter 
FROM stores;

SELECT 'Store prefixes fixed!' as status;
