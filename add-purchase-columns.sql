-- Add missing columns to products table
ALTER TABLE products ADD COLUMN IF NOT EXISTS purchase_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode VARCHAR(100);

-- Add supplier_name to purchase_orders if not exist
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(200);

-- Add is_active to products if not exist
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- Create notification function (drop first if exists with specific args)
DROP FUNCTION IF EXISTS create_purchase_notification(VARCHAR, VARCHAR, TEXT, VARCHAR, VARCHAR, VARCHAR);
CREATE OR REPLACE FUNCTION create_purchase_notification(
    p_type VARCHAR,
    p_title VARCHAR,
    p_message TEXT,
    p_reference_id VARCHAR,
    p_reference_type VARCHAR,
    p_store_id VARCHAR
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    INSERT INTO purchase_notifications (
        notification_type, title, message, reference_id, reference_type, recipient_store_id
    ) VALUES (
        p_type, p_title, p_message, p_reference_id, p_reference_type, p_store_id
    );
END;
$$;

-- Note: update_product_stock function already exists with different parameters
-- The code in Deliveries.tsx now uses direct inserts instead of calling this RPC

-- Grant permissions
GRANT EXECUTE ON FUNCTION create_purchase_notification TO authenticated, service_role;

SELECT 'Purchase columns and notification function added!' AS status;