-- Create customers table
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    address TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read access for authenticated users" ON customers
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Enable insert for authenticated users" ON customers
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Enable update for authenticated users" ON customers
    FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Create sales table
CREATE TABLE IF NOT EXISTS sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number TEXT,
    store_id UUID REFERENCES stores(id),
    customer_id UUID REFERENCES customers(id),
    customer_name TEXT,
    sale_type TEXT NOT NULL CHECK (sale_type IN ('cash', 'installment')),
    subtotal NUMERIC(10, 2) DEFAULT 0,
    total_amount NUMERIC(10, 2) NOT NULL,
    paid_amount NUMERIC(10, 2) DEFAULT 0,
    down_payment NUMERIC(10, 2) DEFAULT 0,
    remaining_amount NUMERIC(10, 2) DEFAULT 0,
    payment_method TEXT DEFAULT 'cash',
    status TEXT DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'cancelled')),
    notes TEXT,
    created_by UUID REFERENCES auth.users(id),
    date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE sales ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read access for authenticated users" ON sales
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Enable insert for authenticated users" ON sales
    FOR INSERT TO authenticated WITH CHECK (true);

-- Create sales_items table
CREATE TABLE IF NOT EXISTS sales_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    store_id UUID REFERENCES stores(id),
    product_name TEXT NOT NULL,
    barcode TEXT,
    quantity INTEGER NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL,
    cost_price NUMERIC(10, 2) DEFAULT 0,
    total_price NUMERIC(10, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE sales_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read access for authenticated users" ON sales_items
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Enable insert for authenticated users" ON sales_items
    FOR INSERT TO authenticated WITH CHECK (true);

-- Create installments table
CREATE TABLE IF NOT EXISTS installments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES customers(id),
    customer_name TEXT,
    months INTEGER NOT NULL,
    monthly_payment NUMERIC(10, 2) NOT NULL,
    total_amount NUMERIC(10, 2) NOT NULL,
    paid_amount NUMERIC(10, 2) DEFAULT 0,
    remaining_amount NUMERIC(10, 2) NOT NULL,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'overdue')),
    next_payment_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE installments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read access for authenticated users" ON installments
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Enable insert for authenticated users" ON installments
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Enable update for authenticated users" ON installments
    FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_store_id ON sales(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at);
CREATE INDEX IF NOT EXISTS idx_sales_items_sale_id ON sales_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sales_items_store_id ON sales_items(store_id);
CREATE INDEX IF NOT EXISTS idx_installments_sale_id ON installments(sale_id);
CREATE INDEX IF NOT EXISTS idx_installments_status ON installments(status);

-- Create function to update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create triggers
CREATE TRIGGER update_sales_updated_at BEFORE UPDATE ON sales
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_customers_updated_at BEFORE UPDATE ON customers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_installments_updated_at BEFORE UPDATE ON installments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Create function to decrement stock in product_stores table
CREATE OR REPLACE FUNCTION decrement_stock(
    p_product_id UUID,
    p_store_id UUID,
    p_quantity INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $
BEGIN
    UPDATE product_stores
    SET stock_quantity = stock_quantity - p_quantity
    WHERE product_id = p_product_id
      AND store_id = p_store_id
      AND stock_quantity >= p_quantity;
END;
$;

GRANT EXECUTE ON FUNCTION decrement_stock TO authenticated;
GRANT EXECUTE ON FUNCTION decrement_stock TO anon;

-- Insert default customers
INSERT INTO customers (name, email, phone) VALUES 
    ('Cash Customer', 'cash@pos.com', '0000000000'),
    ('Walk-in Customer', 'walkin@pos.com', '0000000001')
ON CONFLICT DO NOTHING;

-- Create RPC function for creating a complete sale transaction
CREATE OR REPLACE FUNCTION create_sale(
    p_sale_type TEXT,
    p_total_amount NUMERIC,
    p_down_payment NUMERIC DEFAULT 0,
    p_customer_id UUID DEFAULT NULL,
    p_customer_name TEXT DEFAULT NULL,
    p_months INTEGER DEFAULT 1,
    p_store_id UUID DEFAULT NULL,
    p_items JSONB DEFAULT '[]'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $
DECLARE
    v_sale_id UUID;
    v_item JSONB;
    v_product_id UUID;
    v_qty INTEGER;
    v_price NUMERIC;
    v_subtotal NUMERIC;
    v_product_name TEXT;
    v_remaining NUMERIC;
    v_monthly_payment NUMERIC;
    v_next_date DATE;
BEGIN
    -- Insert sale record
    INSERT INTO sales (customer_id, customer_name, sale_type, total_amount, down_payment, store_id, paid_amount, remaining_amount)
    VALUES (p_customer_id, p_customer_name, p_sale_type, p_total_amount, p_down_payment, p_store_id, p_down_payment, p_total_amount - p_down_payment)
    RETURNING id INTO v_sale_id;

    -- Insert sales items and update stock
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := (v_item->>'product_id')::UUID;
        v_qty := (v_item->>'qty')::INTEGER;
        v_price := (v_item->>'price')::NUMERIC;
        v_subtotal := (v_item->>'subtotal')::NUMERIC;
        v_product_name := v_item->>'product_name';

        -- Insert sales item
        INSERT INTO sales_items (sale_id, product_id, product_name, quantity, unit_price, total_price, store_id)
        VALUES (v_sale_id, v_product_id, v_product_name, v_qty, v_price, v_subtotal, p_store_id);

        -- Deduct stock from product_stores if store_id provided
        IF p_store_id IS NOT NULL THEN
            UPDATE product_stores
            SET stock_quantity = stock_quantity - v_qty
            WHERE product_id = v_product_id
              AND store_id = p_store_id
              AND stock_quantity >= v_qty;
        ELSE
            -- Fallback to products table
            UPDATE products 
            SET stock_quantity = stock_quantity - v_qty
            WHERE id = v_product_id;
        END IF;
    END LOOP;

    -- If installment, create installment record
    IF p_sale_type = 'installment' AND p_months > 0 THEN
        v_remaining := p_total_amount - p_down_payment;
        v_monthly_payment := v_remaining / p_months;
        v_next_date := CURRENT_DATE + INTERVAL '1 month';

        INSERT INTO installments (sale_id, customer_id, customer_name, months, monthly_payment, total_amount, remaining_amount, next_payment_date, end_date)
        VALUES (v_sale_id, p_customer_id, p_customer_name, p_months, v_monthly_payment, p_total_amount, v_remaining, v_next_date, v_next_date + ((p_months - 1) * INTERVAL '1 month'));
    END IF;

    RETURN v_sale_id;
END;
$;
