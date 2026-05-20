-- =============================================
-- MINIMAL PURCHASE ORDERS SETUP
-- Run this in Supabase SQL Editor FIRST
-- This creates the minimum required tables and views
-- =============================================

-- STEP 1: Create purchase_orders table if not exists
CREATE TABLE IF NOT EXISTS purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number VARCHAR(50) UNIQUE NOT NULL,
    store_id VARCHAR(50),
    supplier_id VARCHAR(50) NOT NULL,
    supplier_name VARCHAR(200),
    store_name VARCHAR(200),
    order_date DATE NOT NULL DEFAULT CURRENT_DATE,
    expected_date DATE,
    subtotal DECIMAL(12,2) DEFAULT 0,
    discount_amount DECIMAL(12,2) DEFAULT 0,
    total_amount DECIMAL(12,2) DEFAULT 0,
    paid_amount DECIMAL(12,2) DEFAULT 0,
    payment_type VARCHAR(20) DEFAULT 'credit' CHECK (payment_type IN ('cash', 'credit', 'partial')),
    payment_status VARCHAR(20) DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid', 'overdue')),
    status VARCHAR(30) DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'partially_received', 'received', 'cancelled')),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- STEP 2: Create purchase_order_items table
CREATE TABLE IF NOT EXISTS purchase_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_order_id UUID REFERENCES purchase_orders(id) ON DELETE CASCADE,
    product_id VARCHAR(50),
    product_name VARCHAR(200) NOT NULL,
    product_sku VARCHAR(50),
    quantity INTEGER NOT NULL DEFAULT 1,
    received_quantity INTEGER DEFAULT 0,
    unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
    expiry_date DATE,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- STEP 3: Create other purchase tables
CREATE TABLE IF NOT EXISTS supplier_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    supplier_id VARCHAR(50) NOT NULL UNIQUE,
    opening_balance DECIMAL(12,2) DEFAULT 0,
    current_balance DECIMAL(12,2) DEFAULT 0,
    total_purchases DECIMAL(12,2) DEFAULT 0,
    total_paid DECIMAL(12,2) DEFAULT 0,
    total_credit DECIMAL(12,2) DEFAULT 0,
    credit_limit DECIMAL(12,2) DEFAULT 0,
    last_transaction_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS supplier_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    purchase_order_id VARCHAR(50),
    supplier_id VARCHAR(50) NOT NULL,
    invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date DATE,
    subtotal DECIMAL(12,2) DEFAULT 0,
    discount_amount DECIMAL(12,2) DEFAULT 0,
    total_amount DECIMAL(12,2) DEFAULT 0,
    paid_amount DECIMAL(12,2) DEFAULT 0,
    payment_status VARCHAR(20) DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid', 'cancelled')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS supplier_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_number VARCHAR(50) UNIQUE NOT NULL,
    supplier_id VARCHAR(50) NOT NULL,
    invoice_id VARCHAR(50),
    purchase_order_id VARCHAR(50),
    payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(30) DEFAULT 'cash' CHECK (payment_method IN ('cash', 'bank_transfer', 'cheque', 'other')),
    reference_number VARCHAR(100),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_number VARCHAR(50) UNIQUE NOT NULL,
    purchase_order_id VARCHAR(50),
    store_id VARCHAR(50),
    supplier_id VARCHAR(50) NOT NULL,
    delivery_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    received_date TIMESTAMP WITH TIME ZONE,
    received_by UUID,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'sent_to_warehouse', 'received', 'partial', 'cancelled')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_delivery_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_id UUID REFERENCES purchase_deliveries(id) ON DELETE CASCADE,
    purchase_order_item_id UUID,
    product_id VARCHAR(50),
    product_name VARCHAR(200) NOT NULL,
    expected_quantity INTEGER NOT NULL DEFAULT 1,
    received_quantity INTEGER DEFAULT 0,
    condition_status VARCHAR(20) DEFAULT 'good' CHECK (condition_status IN ('good', 'damaged', 'expired', 'shortage')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_type VARCHAR(30) NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT,
    reference_id VARCHAR(50),
    reference_type VARCHAR(50),
    recipient_store_id VARCHAR(50),
    recipient_user_id VARCHAR(50),
    is_read BOOLEAN DEFAULT false,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- STEP 4: Add missing columns to products if not exist
ALTER TABLE products ADD COLUMN IF NOT EXISTS purchase_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- Add is_active to suppliers if not exists
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS contact_person VARCHAR(100);
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS city VARCHAR(100);

-- STEP 5: Create view for purchase orders
CREATE OR REPLACE VIEW v_purchase_orders AS
SELECT
    po.id,
    po.order_number,
    po.supplier_id,
    po.supplier_name,
    po.store_id,
    po.store_name,
    po.order_date,
    po.expected_date,
    po.subtotal,
    po.discount_amount,
    po.total_amount,
    po.paid_amount,
    po.payment_type,
    po.payment_status,
    po.status,
    po.notes,
    po.created_at,
    po.updated_at,
    s.email AS supplier_email,
    st.name_en AS store_name_display
FROM purchase_orders po
LEFT JOIN suppliers s ON po.supplier_id = s.id::text
LEFT JOIN stores st ON po.store_id = st.id::text;

-- STEP 6: Enable RLS on all tables
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_delivery_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_notifications ENABLE ROW LEVEL SECURITY;

-- STEP 7: Create RLS policies (drop first if exists)
DROP POLICY IF EXISTS "allow_all_purchase_orders" ON purchase_orders;
CREATE POLICY "allow_all_purchase_orders" ON purchase_orders FOR SELECT TO authenticated USING (true);
CREATE POLICY "allow_all_purchase_orders_insert" ON purchase_orders FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "allow_all_purchase_orders_update" ON purchase_orders FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_all_purchase_order_items" ON purchase_order_items;
CREATE POLICY "allow_all_purchase_order_items" ON purchase_order_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "allow_all_purchase_order_items_insert" ON purchase_order_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "allow_all_purchase_order_items_update" ON purchase_order_items FOR UPDATE TO authenticated USING (true);
CREATE POLICY "allow_all_purchase_order_items_delete" ON purchase_order_items FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_all_supplier_accounts" ON supplier_accounts;
CREATE POLICY "allow_all_supplier_accounts" ON supplier_accounts FOR SELECT TO authenticated USING (true);
CREATE POLICY "allow_all_supplier_accounts_insert" ON supplier_accounts FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "allow_all_supplier_accounts_update" ON supplier_accounts FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_all_supplier_invoices" ON supplier_invoices;
CREATE POLICY "allow_all_supplier_invoices" ON supplier_invoices FOR SELECT TO authenticated USING (true);
CREATE POLICY "allow_all_supplier_invoices_insert" ON supplier_invoices FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "allow_all_supplier_invoices_update" ON supplier_invoices FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_all_supplier_payments" ON supplier_payments;
CREATE POLICY "allow_all_supplier_payments" ON supplier_payments FOR SELECT TO authenticated USING (true);
CREATE POLICY "allow_all_supplier_payments_insert" ON supplier_payments FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_purchase_deliveries" ON purchase_deliveries;
CREATE POLICY "allow_all_purchase_deliveries" ON purchase_deliveries FOR SELECT TO authenticated USING (true);
CREATE POLICY "allow_all_purchase_deliveries_insert" ON purchase_deliveries FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "allow_all_purchase_deliveries_update" ON purchase_deliveries FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_all_purchase_delivery_items" ON purchase_delivery_items;
CREATE POLICY "allow_all_purchase_delivery_items" ON purchase_delivery_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "allow_all_purchase_delivery_items_insert" ON purchase_delivery_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "allow_all_purchase_delivery_items_update" ON purchase_delivery_items FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_all_purchase_notifications" ON purchase_notifications;
CREATE POLICY "allow_all_purchase_notifications" ON purchase_notifications FOR SELECT TO authenticated USING (true);
CREATE POLICY "allow_all_purchase_notifications_insert" ON purchase_notifications FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "allow_all_purchase_notifications_update" ON purchase_notifications FOR UPDATE TO authenticated USING (true);

SELECT 'Purchase system setup complete! All tables and views created.' AS status;