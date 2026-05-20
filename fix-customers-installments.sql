-- =============================================
-- Fix: Add missing columns to customers table
-- =============================================

-- Add national_id column if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'customers' AND column_name = 'national_id'
    ) THEN
        ALTER TABLE customers ADD COLUMN national_id VARCHAR(50);
    END IF;
END $$;

-- Add work_address column if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'customers' AND column_name = 'work_address'
    ) THEN
        ALTER TABLE customers ADD COLUMN work_address TEXT;
    END IF;
END $$;

-- =============================================
-- Fix: Add missing columns to installments table
-- =============================================

-- Add next_due_date if it doesn't exist (should already exist from previous fixes)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'installments' AND column_name = 'next_due_date'
    ) THEN
        ALTER TABLE installments ADD COLUMN next_due_date DATE;
    END IF;
END $$;

-- Add next_payment_date if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'installments' AND column_name = 'next_payment_date'
    ) THEN
        ALTER TABLE installments ADD COLUMN next_payment_date DATE;
    END IF;
END $$;

-- =============================================
-- Update RLS policies for new columns
-- =============================================

-- Allow reading national_id and work_address
GRANT SELECT (national_id, work_address) ON customers TO authenticated;
GRANT SELECT (national_id, work_address) ON customers TO anon;

-- Verify columns exist
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'customers' AND column_name IN ('national_id', 'work_address');

SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'installments' AND column_name IN ('next_due_date', 'next_payment_date');
