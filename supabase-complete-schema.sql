-- =============================================
-- ERP System Database Schema - Clean Setup
-- =============================================

-- Drop existing tables if they exist (run this first)
DROP TABLE IF EXISTS daily_cash CASCADE;
DROP TABLE IF EXISTS expenses CASCADE;
DROP TABLE IF EXISTS purchase_items CASCADE;
DROP TABLE IF EXISTS purchases CASCADE;
DROP TABLE IF EXISTS installment_payments CASCADE;
DROP TABLE IF EXISTS installments CASCADE;
DROP TABLE IF EXISTS sale_items CASCADE;
DROP TABLE IF EXISTS sales CASCADE;
DROP TABLE IF EXISTS product_offers CASCADE;
DROP TABLE IF EXISTS offers CASCADE;
DROP TABLE IF EXISTS product_prices CASCADE;
DROP TABLE IF EXISTS product_stock CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS suppliers CASCADE;
DROP TABLE IF EXISTS customers CASCADE;
DROP TABLE IF EXISTS stores CASCADE;
DROP TABLE IF EXISTS store_types CASCADE;
DROP TABLE IF EXISTS price_types CASCADE;

DROP SEQUENCE IF EXISTS sales_seq;
DROP SEQUENCE IF EXISTS purchases_seq;

DROP FUNCTION IF EXISTS update_product_stock();
DROP FUNCTION IF EXISTS update_timestamp();
DROP FUNCTION IF EXISTS get_product_price(UUID, UUID, VARCHAR);
DROP FUNCTION IF EXISTS generate_sale_invoice_number();

-- =============================================
-- 1. Store Types Table
-- =============================================
CREATE TABLE store_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100) NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 2. Stores Table
-- =============================================
CREATE TABLE stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_type_id UUID REFERENCES store_types(id),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100) NOT NULL,
    address TEXT,
    phone VARCHAR(20),
    is_active BOOLEAN DEFAULT true,
    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 3. Price Types Table
-- =============================================
CREATE TABLE price_types (
    id SERIAL PRIMARY KEY,
    name_en VARCHAR(50) NOT NULL,
    name_ar VARCHAR(50) NOT NULL,
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true
);

INSERT INTO price_types (name_en, name_ar, code, description) VALUES
    ('Retail Price', 'سعر التجزئة', 'retail', 'سعر البيع للمحل'),
    ('Wholesale Price', 'سعر الجملة', 'wholesale', 'سعر البيع للجملة'),
    ('Customer Price', 'سعر العميل', 'customer', 'سعر البيع للعميل'),
    ('Offer Price', 'سعر العرض', 'offer', 'سعر العرض الترويجي');

-- =============================================
-- 4. Products Table
-- =============================================
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    name_ar VARCHAR(200),
    category VARCHAR(100),
    barcode VARCHAR(50) UNIQUE,
    sku VARCHAR(50),
    description TEXT,
    image_url TEXT,
    min_stock_alert INTEGER DEFAULT 5,
    is_active BOOLEAN DEFAULT true,
    purchase_price DECIMAL(12,2) DEFAULT 0,
    store_price DECIMAL(12,2) DEFAULT 0,
    field_price DECIMAL(12,2) DEFAULT 0,
    is_on_sale BOOLEAN DEFAULT false,
    sale_price DECIMAL(12,2) DEFAULT 0,
    bulk_price DECIMAL(12,2) DEFAULT 0,
    min_qty_for_discount INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 5. Product Stock by Store
-- =============================================
CREATE TABLE product_stock (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
    stock_quantity INTEGER DEFAULT 0,
    reserved_quantity INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(product_id, store_id)
);

-- =============================================
-- 6. Product Prices Table
-- =============================================
CREATE TABLE product_prices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    price_type_id INTEGER REFERENCES price_types(id),
    store_id UUID REFERENCES stores(id),
    price DECIMAL(12,2) NOT NULL,
    cost_price DECIMAL(12,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    valid_from DATE DEFAULT CURRENT_DATE,
    valid_until DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(product_id, price_type_id, store_id)
);

-- =============================================
-- 7. Offers Table
-- =============================================
CREATE TABLE offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en VARCHAR(200) NOT NULL,
    name_ar VARCHAR(200) NOT NULL,
    description TEXT,
    discount_type VARCHAR(20) CHECK (discount_type IN ('percentage', 'fixed')),
    discount_value DECIMAL(10,2) NOT NULL,
    offer_price DECIMAL(12,2),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 8. Product Offers Table
-- =============================================
CREATE TABLE product_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id UUID REFERENCES offers(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(offer_id, product_id, store_id)
);

-- =============================================
-- 9. Customers Table
-- =============================================
CREATE TABLE customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    name_ar VARCHAR(200),
    email VARCHAR(100),
    phone VARCHAR(20),
    address TEXT,
    customer_type VARCHAR(20) CHECK (customer_type IN ('retail', 'wholesale', 'vip', 'installment')),
    credit_limit DECIMAL(12,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 10. Suppliers Table
-- =============================================
CREATE TABLE suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    email VARCHAR(100),
    phone VARCHAR(20),
    address TEXT,
    contact_person VARCHAR(100),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 11. Sales Table
-- =============================================
CREATE TABLE sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id),
    customer_id UUID REFERENCES customers(id),
    customer_name VARCHAR(200),
    sale_type VARCHAR(20) CHECK (sale_type IN ('cash', 'installment', 'wholesale')) DEFAULT 'cash',
    subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
    discount_type VARCHAR(20),
    discount_value DECIMAL(10,2) DEFAULT 0,
    discount_amount DECIMAL(12,2) DEFAULT 0,
    total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    paid_amount DECIMAL(12,2) DEFAULT 0,
    down_payment DECIMAL(12,2) DEFAULT 0,
    remaining_amount DECIMAL(12,2) DEFAULT 0,
    payment_method VARCHAR(20) CHECK (payment_method IN ('cash', 'card', 'transfer', 'installment')),
    status VARCHAR(20) CHECK (status IN ('pending', 'completed', 'cancelled', 'refunded')) DEFAULT 'completed',
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 12. Sale Items Table
-- =============================================
CREATE TABLE sale_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    product_name VARCHAR(200) NOT NULL,
    barcode VARCHAR(50),
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price DECIMAL(12,2) NOT NULL,
    cost_price DECIMAL(12,2) DEFAULT 0,
    discount_type VARCHAR(20),
    discount_value DECIMAL(10,2) DEFAULT 0,
    discount_amount DECIMAL(12,2) DEFAULT 0,
    total_price DECIMAL(12,2) NOT NULL,
    offer_id UUID REFERENCES offers(id),
    price_type_used VARCHAR(20),
    store_id UUID REFERENCES stores(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 13. Installments Table
-- =============================================
CREATE TABLE installments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES customers(id),
    total_amount DECIMAL(12,2) NOT NULL,
    paid_amount DECIMAL(12,2) DEFAULT 0,
    remaining_amount DECIMAL(12,2) NOT NULL,
    installment_amount DECIMAL(12,2) NOT NULL,
    number_of_months INTEGER NOT NULL DEFAULT 1,
    months_paid INTEGER DEFAULT 0,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(20) CHECK (status IN ('pending', 'partial', 'completed', 'overdue', 'cancelled')) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 14. Installment Payments Table
-- =============================================
CREATE TABLE installment_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    installment_id UUID REFERENCES installments(id) ON DELETE CASCADE,
    payment_date DATE NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(20) CHECK (payment_method IN ('cash', 'card', 'transfer')),
    reference_number VARCHAR(50),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 15. Purchases Table
-- =============================================
CREATE TABLE purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id),
    supplier_id UUID REFERENCES suppliers(id),
    supplier_name VARCHAR(200),
    subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
    discount_amount DECIMAL(12,2) DEFAULT 0,
    total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    paid_amount DECIMAL(12,2) DEFAULT 0,
    status VARCHAR(20) CHECK (status IN ('pending', 'completed', 'cancelled')) DEFAULT 'completed',
    invoice_date DATE NOT NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 16. Purchase Items Table
-- =============================================
CREATE TABLE purchase_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_id UUID REFERENCES purchases(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    product_name VARCHAR(200) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price DECIMAL(12,2) NOT NULL,
    total_price DECIMAL(12,2) NOT NULL,
    expiry_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 17. Expenses Table
-- =============================================
CREATE TABLE expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_type VARCHAR(50) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    description TEXT,
    store_id UUID REFERENCES stores(id),
    expense_date DATE NOT NULL,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 18. Daily Cash Table
-- =============================================
CREATE TABLE daily_cash (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id),
    date DATE NOT NULL,
    opening_balance DECIMAL(12,2) DEFAULT 0,
    cash_in DECIMAL(12,2) DEFAULT 0,
    cash_out DECIMAL(12,2) DEFAULT 0,
    closing_balance DECIMAL(12,2) DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(store_id, date)
);

-- =============================================
-- Functions and Triggers
-- =============================================

-- Function to generate invoice number
CREATE FUNCTION generate_sale_invoice_number()
RETURNS VARCHAR AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('sales_seq');
    new_number := 'INV-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- Create sequences
CREATE SEQUENCE sales_seq;
CREATE SEQUENCE purchases_seq;

-- Function to get product price
CREATE FUNCTION get_product_price(p_product_id UUID, p_store_id UUID, p_customer_type VARCHAR DEFAULT 'retail')
RETURNS TABLE(price_type_id INTEGER, price_type_code VARCHAR(20), price DECIMAL(12,2), offer_id UUID, offer_price DECIMAL(12,2), final_price DECIMAL(12,2)) AS $$
DECLARE
    v_price_type_id INTEGER;
    v_price_type_code VARCHAR(20);
    v_price DECIMAL(12,2);
    v_offer_id UUID;
    v_offer_price DECIMAL(12,2);
    v_final_price DECIMAL(12,2);
    v_discount_value DECIMAL(10,2);
    v_discount_type VARCHAR(20);
BEGIN
    SELECT po.offer_id, o.discount_type, o.discount_value, o.offer_price
    INTO v_offer_id, v_discount_type, v_discount_value, v_offer_price
    FROM product_offers po
    JOIN offers o ON o.id = po.offer_id
    WHERE po.product_id = p_product_id
    AND (po.store_id = p_store_id OR po.store_id IS NULL)
    AND o.is_active = true
    AND CURRENT_DATE BETWEEN o.start_date AND o.end_date
    LIMIT 1;

    CASE 
        WHEN p_customer_type = 'wholesale' THEN v_price_type_code := 'wholesale';
        WHEN p_customer_type IN ('vip', 'installment') THEN v_price_type_code := 'customer';
        ELSE v_price_type_code := 'retail';
    END CASE;

    SELECT pp.price_type_id, pt.code, pp.price
    INTO v_price_type_id, v_price_type_code, v_price
    FROM product_prices pp
    JOIN price_types pt ON pt.id = pp.price_type_id
    WHERE pp.product_id = p_product_id
    AND pp.price_type_id = (SELECT id FROM price_types WHERE code = v_price_type_code)
    AND (pp.store_id = p_store_id OR pp.store_id IS NULL)
    AND pp.is_active = true
    AND CURRENT_DATE BETWEEN pp.valid_from AND COALESCE(pp.valid_until, CURRENT_DATE)
    LIMIT 1;

    IF v_offer_price IS NOT NULL AND v_offer_price > 0 THEN
        v_final_price := v_offer_price;
    ELSIF v_discount_value IS NOT NULL AND v_discount_value > 0 THEN
        IF v_discount_type = 'percentage' THEN
            v_final_price := v_price - (v_price * v_discount_value / 100);
        ELSE
            v_final_price := v_price - v_discount_value;
        END IF;
    ELSE
        v_final_price := v_price;
    END IF;

    RETURN QUERY SELECT v_price_type_id, v_price_type_code, v_price, v_offer_id, v_offer_price, v_final_price;
END;
$$ LANGUAGE plpgsql;

-- Function to update product stock
CREATE FUNCTION update_product_stock()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE product_stock 
        SET stock_quantity = stock_quantity + NEW.quantity, updated_at = NOW()
        WHERE product_id = NEW.product_id AND store_id = NEW.store_id;
        IF NOT FOUND THEN
            INSERT INTO product_stock (product_id, store_id, stock_quantity)
            VALUES (NEW.product_id, NEW.store_id, NEW.quantity);
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE product_stock 
        SET stock_quantity = stock_quantity - OLD.quantity, updated_at = NOW()
        WHERE product_id = OLD.product_id AND store_id = OLD.store_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update stock on sale
CREATE TRIGGER update_stock_on_sale
AFTER INSERT OR DELETE ON sale_items
FOR EACH ROW EXECUTE FUNCTION update_product_stock();

-- Function to update timestamps
CREATE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create update triggers
CREATE TRIGGER update_products_timestamp BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION update_timestamp();
CREATE TRIGGER update_stores_timestamp BEFORE UPDATE ON stores FOR EACH ROW EXECUTE FUNCTION update_timestamp();
CREATE TRIGGER update_customers_timestamp BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION update_timestamp();
CREATE TRIGGER update_sales_timestamp BEFORE UPDATE ON sales FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- =============================================
-- Sample Data
-- =============================================

INSERT INTO store_types (name_en, name_ar, description) VALUES
    ('Retail Store', 'متجر تجزئة', 'متجر بيع بالتجزئة'),
    ('Wholesale Store', 'مخزن جملة', 'مخزن بيع بالجملة'),
    ('Showroom', 'صالة عرض', 'صالة عرض ومنافذ');

INSERT INTO stores (store_type_id, name_en, name_ar, address, is_default)
SELECT id, 'Main Store', 'المتجر الرئيسي', 'Main Street, City Center', true
FROM store_types WHERE name_en = 'Retail Store' LIMIT 1;

INSERT INTO products (name, name_ar, category, barcode, sku) VALUES
    ('iPhone 15 Pro', 'آيفون 15 برو', 'Electronics', '1234567890123', 'IP15P-256'),
    ('Samsung Galaxy S24', 'سامسونج جالاكسي اس 24', 'Electronics', '1234567890124', 'SG24-256'),
    ('MacBook Air M3', 'ماكbook اير M3', 'Electronics', '1234567890125', 'MBA-M3'),
    ('Nike Air Max', 'نايك اير ماكس', 'Clothing', '2234567890123', 'NAM-2024'),
    ('Adidas Ultraboost', 'اديداس اولترابوست', 'Clothing', '2234567890124', 'AD-UB'),
    ('Levi Jeans 501', 'ليفي جينز 501', 'Clothing', '2234567890125', 'LV-501');

INSERT INTO product_prices (product_id, price_type_id, store_id, price, cost_price)
SELECT p.id, pt.id, s.id,
    CASE 
        WHEN p.name = 'iPhone 15 Pro' THEN 25000
        WHEN p.name = 'Samsung Galaxy S24' THEN 18000
        WHEN p.name = 'MacBook Air M3' THEN 28000
        WHEN p.name = 'Nike Air Max' THEN 3500
        WHEN p.name = 'Adidas Ultraboost' THEN 4200
        WHEN p.name = 'Levi Jeans 501' THEN 1800
        ELSE 0
    END,
    CASE 
        WHEN p.name = 'iPhone 15 Pro' THEN 22000
        WHEN p.name = 'Samsung Galaxy S24' THEN 15500
        WHEN p.name = 'MacBook Air M3' THEN 25000
        WHEN p.name = 'Nike Air Max' THEN 2800
        WHEN p.name = 'Adidas Ultraboost' THEN 3400
        WHEN p.name = 'Levi Jeans 501' THEN 1400
        ELSE 0
    END
FROM products p, price_types pt, stores s
WHERE pt.code = 'retail';

INSERT INTO product_prices (product_id, price_type_id, store_id, price, cost_price)
SELECT p.id, pt.id, s.id,
    CASE 
        WHEN p.name = 'iPhone 15 Pro' THEN 23000
        WHEN p.name = 'Samsung Galaxy S24' THEN 16500
        WHEN p.name = 'MacBook Air M3' THEN 26000
        WHEN p.name = 'Nike Air Max' THEN 3000
        WHEN p.name = 'Adidas Ultraboost' THEN 3700
        WHEN p.name = 'Levi Jeans 501' THEN 1500
        ELSE 0
    END,
    CASE 
        WHEN p.name = 'iPhone 15 Pro' THEN 22000
        WHEN p.name = 'Samsung Galaxy S24' THEN 15500
        WHEN p.name = 'MacBook Air M3' THEN 25000
        WHEN p.name = 'Nike Air Max' THEN 2800
        WHEN p.name = 'Adidas Ultraboost' THEN 3400
        WHEN p.name = 'Levi Jeans 501' THEN 1400
        ELSE 0
    END
FROM products p, price_types pt, stores s
WHERE pt.code = 'wholesale';

INSERT INTO product_prices (product_id, price_type_id, store_id, price, cost_price)
SELECT p.id, pt.id, s.id,
    CASE 
        WHEN p.name = 'iPhone 15 Pro' THEN 24000
        WHEN p.name = 'Samsung Galaxy S24' THEN 17200
        WHEN p.name = 'MacBook Air M3' THEN 27000
        WHEN p.name = 'Nike Air Max' THEN 3200
        WHEN p.name = 'Adidas Ultraboost' THEN 3900
        WHEN p.name = 'Levi Jeans 501' THEN 1650
        ELSE 0
    END,
    CASE 
        WHEN p.name = 'iPhone 15 Pro' THEN 22000
        WHEN p.name = 'Samsung Galaxy S24' THEN 15500
        WHEN p.name = 'MacBook Air M3' THEN 25000
        WHEN p.name = 'Nike Air Max' THEN 2800
        WHEN p.name = 'Adidas Ultraboost' THEN 3400
        WHEN p.name = 'Levi Jeans 501' THEN 1400
        ELSE 0
    END
FROM products p, price_types pt, stores s
WHERE pt.code = 'customer';

INSERT INTO product_stock (product_id, store_id, stock_quantity)
SELECT p.id, s.id, 
    CASE 
        WHEN p.name = 'iPhone 15 Pro' THEN 15
        WHEN p.name = 'Samsung Galaxy S24' THEN 20
        WHEN p.name = 'MacBook Air M3' THEN 8
        WHEN p.name = 'Nike Air Max' THEN 50
        WHEN p.name = 'Adidas Ultraboost' THEN 30
        WHEN p.name = 'Levi Jeans 501' THEN 100
        ELSE 10
    END
FROM products p, stores s WHERE s.is_default = true;

INSERT INTO customers (name, name_ar, email, phone, customer_type, credit_limit) VALUES
    ('Ahmed Mohamed', 'أحمد محمد', 'ahmed@example.com', '0123456789', 'wholesale', 50000),
    ('Fatima Ali', 'فاطمة علي', 'fatima@example.com', '0123456788', 'vip', 30000),
    ('Mohammed Rashid', 'محمد راشد', 'mohammed@example.com', '0123456787', 'retail', 10000);

-- =============================================
-- Views for Reports
-- =============================================

CREATE VIEW sales_daily_summary AS
SELECT 
    DATE(s.created_at) as sale_date,
    s.store_id,
    st.name_en as store_name,
    COUNT(*) as total_transactions,
    SUM(s.total_amount) as total_sales,
    SUM(s.paid_amount) as total_collected,
    SUM(s.remaining_amount) as total_remaining
FROM sales s
LEFT JOIN stores st ON st.id = s.store_id
GROUP BY DATE(s.created_at), s.store_id, st.name_en;

CREATE VIEW product_sales_analysis AS
SELECT 
    si.product_id,
    si.product_name,
    si.barcode,
    p.category,
    SUM(si.quantity) as total_quantity_sold,
    SUM(si.total_price) as total_revenue,
    AVG(si.unit_price) as avg_unit_price,
    COUNT(DISTINCT si.sale_id) as number_of_transactions
FROM sale_items si
JOIN products p ON p.id = si.product_id
GROUP BY si.product_id, si.product_name, si.barcode, p.category;

CREATE VIEW low_stock_products AS
SELECT p.id, p.name, p.category, p.barcode, ps.store_id, s.name_en as store_name, ps.stock_quantity, p.min_stock_alert
FROM products p
JOIN product_stock ps ON ps.product_id = p.id
JOIN stores s ON s.id = ps.store_id
WHERE ps.stock_quantity <= p.min_stock_alert AND p.is_active = true AND s.is_active = true;

CREATE VIEW installment_status AS
SELECT i.id, i.sale_id, c.name as customer_name, i.total_amount, i.paid_amount, i.remaining_amount,
    i.installment_amount, i.number_of_months, i.months_paid, i.status, i.end_date,
    CASE WHEN i.status = 'completed' THEN 100 WHEN i.number_of_months > 0 THEN (i.months_paid * 100.0 / i.number_of_months) ELSE 0 END as payment_progress
FROM installments i
LEFT JOIN customers c ON c.id = i.customer_id;

-- =============================================
-- Row Level Security (RLS)
-- =============================================

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Products are viewable" ON products FOR SELECT TO authenticated USING (true);
CREATE POLICY "Products are insertable" ON products FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Products are updatable" ON products FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Sales are viewable" ON sales FOR SELECT TO authenticated USING (true);
CREATE POLICY "Sales are insertable" ON sales FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Customers are viewable" ON customers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Customers are insertable" ON customers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stores are viewable" ON stores FOR SELECT TO authenticated USING (true);

-- Grant permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

SELECT 'Database setup completed successfully!' as status;
