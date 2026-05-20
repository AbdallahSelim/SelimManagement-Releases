-- Add store_id to installment_payments table
-- This allows tracking which store received the payment

ALTER TABLE installment_payments 
ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES stores(id);

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_installment_payments_store_id ON installment_payments(store_id);
CREATE INDEX IF NOT EXISTS idx_installment_payments_payment_date ON installment_payments(payment_date);

-- Update existing records to have store_id from the related sale
UPDATE installment_payments ip
SET store_id = s.store_id
FROM installments i
JOIN sales s ON s.id = i.sale_id
WHERE ip.installment_id = i.id
AND ip.store_id IS NULL;

-- Verify the update
SELECT 
    COUNT(*) as total_payments,
    COUNT(store_id) as payments_with_store,
    COUNT(*) - COUNT(store_id) as payments_without_store
FROM installment_payments;

SELECT 'installment_payments store_id added successfully!' as status;
