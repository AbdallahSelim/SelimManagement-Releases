-- =============================================
-- Add phone2 column to customers table for secondary phone
-- =============================================

-- Add phone2 column if it doesn't exist
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS phone2 VARCHAR(20);

-- Add index for phone2 search
CREATE INDEX IF NOT EXISTS idx_customers_phone2 ON public.customers(phone2);

-- Add due_day column to installments if it doesn't exist  
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS due_day INTEGER DEFAULT 1;

-- Add down_payment column to installments if it doesn't exist
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS down_payment DECIMAL(12,2) DEFAULT 0;

-- Add received_by column to installment_payments if it doesn't exist
ALTER TABLE public.installment_payments ADD COLUMN IF NOT EXISTS received_by UUID;
ALTER TABLE public.installment_payments ADD COLUMN IF NOT EXISTS received_by_name VARCHAR(200);
ALTER TABLE public.installment_payments ADD COLUMN IF NOT EXISTS store_id UUID;

-- Add index for installment_payments search
CREATE INDEX IF NOT EXISTS idx_installment_payments_installment ON public.installment_payments(installment_id);
CREATE INDEX IF NOT EXISTS idx_installment_payments_date ON public.installment_payments(payment_date);

-- Grant permissions
GRANT ALL ON customers TO authenticated;
GRANT ALL ON installments TO authenticated;
GRANT ALL ON installment_payments TO authenticated;

SELECT 'Customer phone2 and installments columns added successfully!' as status;