-- =============================================
-- Comprehensive Fix for Installments RLS and Schema
-- Run this to fix all issues with installments access
-- =============================================

-- =============================================
-- STEP 1: Add missing columns to installments table
-- =============================================
ALTER TABLE installments ADD COLUMN IF NOT EXISTS down_payment DECIMAL(12,2) DEFAULT 0;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS due_day INTEGER DEFAULT 1;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS next_due_date DATE;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS last_payment_date DATE;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS customer_name VARCHAR(200);
ALTER TABLE installments ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS store_id UUID;
ALTER TABLE installments ADD COLUMN IF NOT EXISTS created_by UUID;

-- =============================================
-- STEP 2: Add missing columns to installment_payments
-- =============================================
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS received_by UUID;
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS received_by_name VARCHAR(200);
ALTER TABLE installment_payments ADD COLUMN IF NOT EXISTS store_id UUID;

-- =============================================
-- STEP 3: Drop and recreate RLS policies for installments
-- =============================================
ALTER TABLE installments ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Installments are viewable" ON installments;
DROP POLICY IF EXISTS "Installments are insertable" ON installments;
DROP POLICY IF EXISTS "Installments are updatable" ON installments;
DROP POLICY IF EXISTS "Installments are deletable" ON installments;

-- Create permissive policies for all authenticated users
-- This allows all authenticated users to read/write installments
CREATE POLICY "Installments are viewable" ON installments 
    FOR SELECT TO authenticated 
    USING (true);

CREATE POLICY "Installments are insertable" ON installments 
    FOR INSERT TO authenticated 
    WITH CHECK (true);

CREATE POLICY "Installments are updatable" ON installments 
    FOR UPDATE TO authenticated 
    USING (true);

CREATE POLICY "Installments are deletable" ON installments 
    FOR DELETE TO authenticated 
    USING (true);

-- =============================================
-- STEP 4: RLS policies for installment_payments
-- =============================================
ALTER TABLE installment_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Installment payments are viewable" ON installment_payments;
DROP POLICY IF EXISTS "Installment payments are insertable" ON installment_payments;
DROP POLICY IF EXISTS "Installment payments are updatable" ON installment_payments;
DROP POLICY IF EXISTS "Installment payments are deletable" ON installment_payments;

CREATE POLICY "Installment payments are viewable" ON installment_payments 
    FOR SELECT TO authenticated 
    USING (true);

CREATE POLICY "Installment payments are insertable" ON installment_payments 
    FOR INSERT TO authenticated 
    WITH CHECK (true);

CREATE POLICY "Installment payments are updatable" ON installment_payments 
    FOR UPDATE TO authenticated 
    USING (true);

CREATE POLICY "Installment payments are deletable" ON installment_payments 
    FOR DELETE TO authenticated 
    USING (true);

-- =============================================
-- STEP 5: Grant permissions to all roles
-- =============================================
GRANT ALL ON installments TO authenticated;
GRANT ALL ON installments TO anon;
GRANT ALL ON installments TO service_role;

GRANT ALL ON installment_payments TO authenticated;
GRANT ALL ON installment_payments TO anon;
GRANT ALL ON installment_payments TO service_role;

-- Also grant USAGE on sequences in case they're needed
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon;

-- =============================================
-- STEP 6: Create indexes for better performance
-- =============================================
CREATE INDEX IF NOT EXISTS idx_installments_sale_id ON installments(sale_id);
CREATE INDEX IF NOT EXISTS idx_installments_customer_id ON installments(customer_id);
CREATE INDEX IF NOT EXISTS idx_installments_status ON installments(status);
CREATE INDEX IF NOT EXISTS idx_installments_next_due_date ON installments(next_due_date);
CREATE INDEX IF NOT EXISTS idx_installments_store_id ON installments(store_id);

CREATE INDEX IF NOT EXISTS idx_installment_payments_installment_id ON installment_payments(installment_id);
CREATE INDEX IF NOT EXISTS idx_installment_payments_payment_date ON installment_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_installment_payments_received_by ON installment_payments(received_by);

-- =============================================
-- STEP 7: Verify the table structure
-- =============================================
SELECT 
    column_name, 
    data_type, 
    is_nullable, 
    column_default
FROM information_schema.columns 
WHERE table_name = 'installments' 
ORDER BY ordinal_position;

-- =============================================
-- STEP 8: Check existing data
-- =============================================
SELECT COUNT(*) as total_installments FROM installments;

-- =============================================
-- Report status
-- =============================================
SELECT 'Installments RLS and schema fix completed successfully!' as status;