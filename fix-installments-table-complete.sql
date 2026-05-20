-- =============================================
-- Fix Installments Table Schema
-- Add missing columns and update to match frontend requirements
-- =============================================

-- Add missing columns to installments table
ALTER TABLE installments ADD COLUMN IF NOT EXISTS down_payment DECIMAL(12,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS due_day INTEGER DEFAULT 1;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS next_due_date DATE;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS last_payment_date DATE;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS customer_name VARCHAR(200);
ALTER TABLE installments ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS store_id UUID;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS created_by UUID;

-- Add foreign key for store_id if not exists
-- Note: This may fail if stores table doesn't exist or has different structure
-- DO NOT FAIL ON ERROR - Continue with other statements

-- Enable RLS on installments if not enabled
ALTER TABLE installments ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for installments if they don't exist
DROP POLICY IF EXISTS "Installments are viewable" ON installments;
CREATE POLICY "Installments are viewable" ON installments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Installments are insertable" ON installments;
CREATE POLICY "Installments are insertable" ON installments FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Installments are updatable" ON installments;
CREATE POLICY "Installments are updatable" ON installments FOR UPDATE TO authenticated USING (true);

-- Also enable RLS on installment_payments
ALTER TABLE installment_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Installment payments are viewable" ON installment_payments;
CREATE POLICY "Installment payments are viewable" ON installment_payments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Installment payments are insertable" ON installment_payments;
CREATE POLICY "Installment payments are insertable" ON installment_payments FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Installment payments are updatable" ON installment_payments;
CREATE POLICY "Installment payments are updatable" ON installment_payments FOR UPDATE TO authenticated USING (true);

-- Add missing columns to installment_payments
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS received_by UUID;
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS received_by_name VARCHAR(200);
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS store_id UUID;

-- Grant permissions
GRANT ALL ON installments TO authenticated;
GRANT ALL ON installment_payments TO authenticated;

-- Create index on frequently queried columns
CREATE INDEX IF NOT EXISTS idx_installments_sale_id ON installments(sale_id);
CREATE INDEX IF NOT EXISTS idx_installments_customer_id ON installments(customer_id);
CREATE INDEX IF NOT EXISTS idx_installments_status ON installments(status);
CREATE INDEX IF NOT EXISTS idx_installment_payments_installment_id ON installment_payments(installment_id);
CREATE INDEX IF NOT EXISTS idx_installment_payments_payment_date ON installment_payments(payment_date);

SELECT 'Installments table schema updated successfully!' as status;