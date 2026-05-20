-- Add receive_prefix column to stores table
ALTER TABLE stores 
ADD COLUMN IF NOT EXISTS receive_prefix VARCHAR(10) DEFAULT 'RCV';

-- Update existing stores with default prefixes based on name
UPDATE stores 
SET receive_prefix = UPPER(LEFT(name_en, 3))
WHERE receive_prefix IS NULL OR receive_prefix = 'RCV';

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_stores_receive_prefix ON stores(receive_prefix);
