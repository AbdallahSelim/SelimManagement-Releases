-- =============================================
-- Comprehensive Migration to Fix All Missing Columns
-- =============================================

-- Add missing columns to stores table
ALTER TABLE stores
ADD COLUMN IF NOT EXISTS store_category VARCHAR(100),
ADD COLUMN IF NOT EXISTS receive_prefix VARCHAR(10),
ADD COLUMN IF NOT EXISTS store_price VARCHAR(20),
ADD COLUMN IF NOT EXISTS cash_prefix VARCHAR(10),
ADD COLUMN IF NOT EXISTS laypay_prefix VARCHAR(10);

-- Add missing columns to customers table
ALTER TABLE customers
ADD COLUMN IF NOT EXISTS national_id VARCHAR(50),
ADD COLUMN IF NOT EXISTS work_address TEXT;

-- Add missing columns to products table (if not already added)
ALTER TABLE products
ADD COLUMN IF NOT EXISTS name_ar TEXT,
ADD COLUMN IF NOT EXISTS sku TEXT,
ADD COLUMN IF NOT EXISTS description TEXT,
ADD COLUMN IF NOT EXISTS min_stock_alert INTEGER DEFAULT 5,
ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS store_price NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS field_price NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS is_on_sale BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS sale_price NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS bulk_price NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS min_qty_for_discount INTEGER DEFAULT 1;

-- Add missing columns to user_roles table
ALTER TABLE user_roles
ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES stores(id);

-- Create installments table if it doesn't exist
CREATE TABLE IF NOT EXISTS installments (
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

-- Add missing columns to installments table if it already exists
ALTER TABLE installments
ADD COLUMN IF NOT EXISTS sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id),
ADD COLUMN IF NOT EXISTS total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS paid_amount DECIMAL(12,2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS remaining_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS installment_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS number_of_months INTEGER NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS months_paid INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS start_date DATE NOT NULL DEFAULT CURRENT_DATE,
ADD COLUMN IF NOT EXISTS end_date DATE NOT NULL DEFAULT CURRENT_DATE,
ADD COLUMN IF NOT EXISTS status VARCHAR(20) CHECK (status IN ('pending', 'partial', 'completed', 'overdue', 'cancelled')) DEFAULT 'pending',
ADD COLUMN IF NOT EXISTS notes TEXT,
ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- Create stock_transfers table if it doesn't exist
CREATE TABLE IF NOT EXISTS stock_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_store_id UUID REFERENCES stores(id),
    to_store_id UUID REFERENCES stores(id),
    status VARCHAR(20) CHECK (status IN ('pending', 'in_transit', 'completed', 'cancelled')) DEFAULT 'pending',
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create stock_transfer_items table if it doesn't exist
CREATE TABLE IF NOT EXISTS stock_transfer_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transfer_id UUID REFERENCES stock_transfers(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    quantity INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create stock_count_sessions table if it doesn't exist
CREATE TABLE IF NOT EXISTS stock_count_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id),
    status VARCHAR(20) CHECK (status IN ('in_progress', 'completed', 'cancelled')) DEFAULT 'in_progress',
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create stock_notifications table if it doesn't exist
CREATE TABLE IF NOT EXISTS stock_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id),
    store_id UUID REFERENCES stores(id),
    notification_type VARCHAR(50) NOT NULL,
    message TEXT,
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create order_requests table if it doesn't exist
CREATE TABLE IF NOT EXISTS order_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id),
    status VARCHAR(20) CHECK (status IN ('pending', 'approved', 'rejected', 'completed')) DEFAULT 'pending',
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create stock_adjustments table if it doesn't exist
CREATE TABLE IF NOT EXISTS stock_adjustments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id),
    store_id UUID REFERENCES stores(id),
    adjustment_type VARCHAR(20) CHECK (adjustment_type IN ('increase', 'decrease')),
    quantity INTEGER NOT NULL,
    reason TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create installment_payments table if it doesn't exist
CREATE TABLE IF NOT EXISTS installment_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    installment_id UUID REFERENCES installments(id) ON DELETE CASCADE,
    payment_date DATE NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(20) CHECK (payment_method IN ('cash', 'card', 'transfer')),
    reference_number VARCHAR(50),
    notes TEXT,
    received_by UUID,
    store_id UUID REFERENCES stores(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create expenses table if it doesn't exist
CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_type VARCHAR(50) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    description TEXT,
    store_id UUID REFERENCES stores(id),
    expense_date DATE NOT NULL,
    status VARCHAR(20) CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add comments for documentation
COMMENT ON COLUMN stores.store_category IS 'Store category';
COMMENT ON COLUMN stores.receive_prefix IS 'Prefix for receive numbers';
COMMENT ON COLUMN stores.store_price IS 'Store price type';
COMMENT ON COLUMN stores.cash_prefix IS 'Prefix for cash invoices';
COMMENT ON COLUMN stores.laypay_prefix IS 'Prefix for laypay invoices';
COMMENT ON COLUMN customers.national_id IS 'Customer national ID';
COMMENT ON COLUMN customers.work_address IS 'Customer work address';
COMMENT ON COLUMN user_roles.store_id IS 'Store associated with user role';

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_stock_transfers_from_store ON stock_transfers(from_store_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_to_store ON stock_transfers(to_store_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_transfer ON stock_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_product ON stock_transfer_items(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_count_sessions_store ON stock_count_sessions(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_notifications_product ON stock_notifications(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_notifications_store ON stock_notifications(store_id);
CREATE INDEX IF NOT EXISTS idx_order_requests_store ON order_requests(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_product ON stock_adjustments(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_store ON stock_adjustments(store_id);
CREATE INDEX IF NOT EXISTS idx_installment_payments_installment ON installment_payments(installment_id);
CREATE INDEX IF NOT EXISTS idx_installment_payments_received_by ON installment_payments(received_by);
CREATE INDEX IF NOT EXISTS idx_installment_payments_store ON installment_payments(store_id);
CREATE INDEX IF NOT EXISTS idx_expenses_store ON expenses(store_id);
CREATE INDEX IF NOT EXISTS idx_expenses_created_by ON expenses(created_by);
CREATE INDEX IF NOT EXISTS idx_user_roles_store ON user_roles(store_id);

-- Enable RLS on new tables
ALTER TABLE stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transfer_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE installment_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for new tables
CREATE POLICY "Stock transfers are viewable" ON stock_transfers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock transfers are insertable" ON stock_transfers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock transfers are updatable" ON stock_transfers FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Stock transfer items are viewable" ON stock_transfer_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock transfer items are insertable" ON stock_transfer_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock transfer items are updatable" ON stock_transfer_items FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Stock count sessions are viewable" ON stock_count_sessions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock count sessions are insertable" ON stock_count_sessions FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock count sessions are updatable" ON stock_count_sessions FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Stock notifications are viewable" ON stock_notifications FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock notifications are insertable" ON stock_notifications FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock notifications are updatable" ON stock_notifications FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Order requests are viewable" ON order_requests FOR SELECT TO authenticated USING (true);
CREATE POLICY "Order requests are insertable" ON order_requests FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Order requests are updatable" ON order_requests FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Stock adjustments are viewable" ON stock_adjustments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stock adjustments are insertable" ON stock_adjustments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stock adjustments are updatable" ON stock_adjustments FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Installment payments are viewable" ON installment_payments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Installment payments are insertable" ON installment_payments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Installment payments are updatable" ON installment_payments FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Expenses are viewable" ON expenses FOR SELECT TO authenticated USING (true);
CREATE POLICY "Expenses are insertable" ON expenses FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Expenses are updatable" ON expenses FOR UPDATE TO authenticated USING (true);

-- Grant permissions on new tables
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

SELECT 'All missing columns and tables have been added successfully!' as status;
