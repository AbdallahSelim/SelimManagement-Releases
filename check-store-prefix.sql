-- Check what prefixes are set in your stores table
SELECT id, name_en, cash_invoice_prefix, installment_invoice_prefix 
FROM stores;

-- If null, update with desired prefixes
-- Example: UPDATE stores SET cash_invoice_prefix = 'M', installment_invoice_prefix = 'I' WHERE name_en = 'Main Store';
