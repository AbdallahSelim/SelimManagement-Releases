-- Add invoice prefix columns to stores table
ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(10) DEFAULT 'C';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS installment_invoice_prefix VARCHAR(10) DEFAULT 'N';

-- Create sequence for each store's invoice numbers (if not exists)
CREATE SEQUENCE IF NOT EXISTS store_invoice_seq;

-- Update existing stores with default prefixes (you can customize these)
UPDATE stores SET cash_invoice_prefix = 'C', installment_invoice_prefix = 'N' WHERE cash_invoice_prefix IS NULL OR installment_invoice_prefix IS NULL;

-- Grant permissions
GRANT ALL ON SEQUENCE store_invoice_seq TO authenticated;
GRANT ALL ON SEQUENCE store_invoice_seq TO anon;

SELECT 'Added store invoice prefix columns!' as status;
