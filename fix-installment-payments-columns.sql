-- Fix installment_payments table - add missing columns
-- This adds the received_by_name column that the frontend expects

-- Check if column exists, if not add it
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'installment_payments' 
        AND column_name = 'received_by_name'
    ) THEN
        ALTER TABLE installment_payments ADD COLUMN received_by_name VARCHAR(200);
    END IF;
END $$;

-- Also check and add other commonly missing columns
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'installment_payments' 
        AND column_name = 'payment_method'
    ) THEN
        ALTER TABLE installment_payments ADD COLUMN payment_method VARCHAR(50);
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'installment_payments' 
        AND column_name = 'reference_number'
    ) THEN
        ALTER TABLE installment_payments ADD COLUMN reference_number VARCHAR(50);
    END IF;
END $$;

DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'installment_payments' 
        AND column_name = 'notes'
    ) THEN
        ALTER TABLE installment_payments ADD COLUMN notes TEXT;
    END IF;
END $$;

SELECT 'installment_payments columns fixed!' as status;
