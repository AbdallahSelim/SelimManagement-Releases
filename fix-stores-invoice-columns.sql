-- =============================================
-- Fix stores table - Add missing invoice columns
-- This adds the columns needed for process_sale_with_accounting
-- =============================================

-- Add invoice prefix columns if they don't exist
DO $$ 
BEGIN
    -- Add cash_invoice_prefix column
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'cash_invoice_prefix') THEN
        ALTER TABLE stores ADD COLUMN cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
        RAISE NOTICE 'Added cash_invoice_prefix column to stores';
    END IF;

    -- Add laybuy_invoice_prefix column
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'laybuy_invoice_prefix') THEN
        ALTER TABLE stores ADD COLUMN laybuy_invoice_prefix VARCHAR(5) DEFAULT 'N';
        RAISE NOTICE 'Added laybuy_invoice_prefix column to stores';
    END IF;

    -- Add cash_daily_counter column
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'cash_daily_counter') THEN
        ALTER TABLE stores ADD COLUMN cash_daily_counter INTEGER DEFAULT 1;
        RAISE NOTICE 'Added cash_daily_counter column to stores';
    END IF;

    -- Add laybuy_counter column
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'laybuy_counter') THEN
        ALTER TABLE stores ADD COLUMN laybuy_counter INTEGER DEFAULT 1;
        RAISE NOTICE 'Added laybuy_counter column to stores';
    END IF;

    -- Add last_cash_date column
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'stores' AND column_name = 'last_cash_date') THEN
        ALTER TABLE stores ADD COLUMN last_cash_date DATE;
        RAISE NOTICE 'Added last_cash_date column to stores';
    END IF;
END $$;

-- Update existing stores with default values
UPDATE stores 
SET 
    cash_invoice_prefix = COALESCE(cash_invoice_prefix, 'C'),
    laybuy_invoice_prefix = COALESCE(laybuy_invoice_prefix, 'N'),
    cash_daily_counter = COALESCE(cash_daily_counter, 1),
    laybuy_counter = COALESCE(laybuy_counter, 1)
WHERE cash_invoice_prefix IS NULL 
   OR laybuy_invoice_prefix IS NULL 
   OR cash_daily_counter IS NULL 
   OR laybuy_counter IS NULL;

-- Verify the columns were added
SELECT 
    column_name, 
    data_type, 
    column_default
FROM information_schema.columns 
WHERE table_name = 'stores' 
  AND column_name IN ('cash_invoice_prefix', 'laybuy_invoice_prefix', 'cash_daily_counter', 'laybuy_counter', 'last_cash_date')
ORDER BY column_name;

SELECT 'Stores table invoice columns fixed successfully!' as status;
