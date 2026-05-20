-- Add quantity-based pricing fields to products table
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_qty_for_discount INTEGER DEFAULT 1;
ALTER TABLE products ADD COLUMN IF NOT EXISTS bulk_price NUMERIC(12, 2) DEFAULT 0;

-- Create function to get price based on quantity and sale status
CREATE OR REPLACE FUNCTION get_price_for_quantity(
    p_product_id UUID,
    p_quantity INTEGER DEFAULT 1,
    p_store_type VARCHAR DEFAULT 'retail'
)
RETURNS NUMERIC(12,2) AS $$
DECLARE
    v_store_price NUMERIC(12,2);
    v_field_price NUMERIC(12,2);
    v_is_on_sale BOOLEAN;
    v_sale_price NUMERIC(12,2);
    v_min_qty INTEGER;
    v_bulk_price NUMERIC(12,2);
    v_price NUMERIC(12,2);
BEGIN
    -- Get product prices and quantity pricing
    SELECT 
        COALESCE(store_price, 0),
        COALESCE(field_price, 0),
        COALESCE(is_on_sale, false),
        COALESCE(sale_price, 0),
        COALESCE(min_qty_for_discount, 1),
        COALESCE(bulk_price, 0)
    INTO v_store_price, v_field_price, v_is_on_sale, v_sale_price, v_min_qty, v_bulk_price
    FROM products
    WHERE id = p_product_id;
    
    -- Get base price based on store type
    IF p_store_type = 'field' THEN
        v_price := COALESCE(v_field_price, v_store_price, 0);
    ELSE
        v_price := v_store_price;
    END IF;
    
    -- Priority 1: If product is on sale and has valid sale price less than regular price, use sale price
    IF v_is_on_sale AND v_sale_price > 0 AND v_sale_price < v_price THEN
        RETURN v_sale_price;
    END IF;
    
    -- Priority 2: If quantity meets bulk discount requirement and bulk price is valid
    IF p_quantity >= v_min_qty AND v_bulk_price > 0 AND v_bulk_price < v_price THEN
        RETURN v_bulk_price;
    END IF;
    
    RETURN v_price;
END;
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION get_price_for_quantity(UUID, INTEGER, VARCHAR) TO authenticated;

-- Update comments
COMMENT ON COLUMN products.min_qty_for_discount IS 'Minimum quantity required to get bulk price';
COMMENT ON COLUMN products.bulk_price IS 'Price per unit when buying min_qty_for_discount or more';

-- Verify the columns exist
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'products' 
AND column_name IN ('is_on_sale', 'sale_price', 'store_price', 'field_price', 'min_qty_for_discount', 'bulk_price');