-- =============================================
-- COMPREHENSIVE PURCHASES MANAGEMENT SYSTEM
-- =============================================
-- Run this in Supabase SQL Editor
-- This creates a complete purchase order system with:
-- - Multi-item purchase orders
-- - Supplier management and accounts
-- - Cash and credit purchases
-- - Invoice tracking and payment follow-up
-- - Delivery/export to warehouse with receipt confirmation
-- - Notifications system for warehouse staff
-- =============================================

-- =============================================
-- STEP 1: Create new tables for purchase orders
-- =============================================

-- Purchase Orders Header
CREATE TABLE IF NOT EXISTS purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id),
    supplier_id UUID REFERENCES suppliers(id) NOT NULL,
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

-- Purchase Order Items
CREATE TABLE IF NOT EXISTS purchase_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_order_id UUID REFERENCES purchase_orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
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

-- Supplier Accounts (Balance tracking)
CREATE TABLE IF NOT EXISTS supplier_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    supplier_id UUID REFERENCES suppliers(id) NOT NULL UNIQUE,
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

-- Supplier Invoices from purchase orders
CREATE TABLE IF NOT EXISTS supplier_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    purchase_order_id UUID REFERENCES purchase_orders(id),
    supplier_id UUID REFERENCES suppliers(id) NOT NULL,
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

-- Supplier Payments (Track all payments to suppliers)
CREATE TABLE IF NOT EXISTS supplier_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_number VARCHAR(50) UNIQUE NOT NULL,
    supplier_id UUID REFERENCES suppliers(id) NOT NULL,
    invoice_id UUID REFERENCES supplier_invoices(id),
    purchase_order_id UUID REFERENCES purchase_orders(id),
    payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(30) DEFAULT 'cash' CHECK (payment_method IN ('cash', 'bank_transfer', 'cheque', 'other')),
    reference_number VARCHAR(100),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Deliveries (Warehouse Receipts)
CREATE TABLE IF NOT EXISTS purchase_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_number VARCHAR(50) UNIQUE NOT NULL,
    purchase_order_id UUID REFERENCES purchase_orders(id) NOT NULL,
    store_id UUID REFERENCES stores(id),
    supplier_id UUID REFERENCES suppliers(id) NOT NULL,
    delivery_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    received_date TIMESTAMP WITH TIME ZONE,
    received_by UUID,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'sent_to_warehouse', 'received', 'partial', 'cancelled')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Delivery Items (Items in each delivery)
CREATE TABLE IF NOT EXISTS purchase_delivery_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_id UUID REFERENCES purchase_deliveries(id) ON DELETE CASCADE,
    purchase_order_item_id UUID REFERENCES purchase_order_items(id),
    product_id UUID REFERENCES products(id),
    product_name VARCHAR(200) NOT NULL,
    expected_quantity INTEGER NOT NULL DEFAULT 1,
    received_quantity INTEGER DEFAULT 0,
    condition_status VARCHAR(20) DEFAULT 'good' CHECK (condition_status IN ('good', 'damaged', 'expired', 'shortage')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Notifications for warehouse staff
CREATE TABLE IF NOT EXISTS purchase_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_type VARCHAR(30) NOT NULL CHECK (notification_type IN ('delivery_pending', 'delivery_received', 'low_stock_alert', 'payment_due', 'invoice_received')),
    title VARCHAR(200) NOT NULL,
    message TEXT,
    reference_id UUID,
    reference_type VARCHAR(50),
    recipient_store_id UUID REFERENCES stores(id),
    recipient_user_id UUID,
    is_read BOOLEAN DEFAULT false,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Store Receiving Users (Who can receive deliveries at each store)
CREATE TABLE IF NOT EXISTS store_receiving_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id) NOT NULL,
    user_id UUID NOT NULL,
    can_receive BOOLEAN DEFAULT true,
    can_confirm BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(store_id, user_id)
);

-- =============================================
-- STEP 2: Create Sequences for invoice numbers
-- =============================================

CREATE SEQUENCE IF NOT EXISTS purchase_orders_seq;
CREATE SEQUENCE IF NOT EXISTS supplier_invoices_seq;
CREATE SEQUENCE IF NOT EXISTS supplier_payments_seq;
CREATE SEQUENCE IF NOT EXISTS purchase_deliveries_seq;

-- =============================================
-- STEP 3: Create Functions
-- =============================================

-- Function to generate purchase order number
CREATE OR REPLACE FUNCTION generate_purchase_order_number()
RETURNS VARCHAR AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('purchase_orders_seq');
    new_number := 'PO-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- Function to generate supplier invoice number
CREATE OR REPLACE FUNCTION generate_supplier_invoice_number()
RETURNS VARCHAR AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('supplier_invoices_seq');
    new_number := 'SI-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- Function to generate supplier payment number
CREATE OR REPLACE FUNCTION generate_supplier_payment_number()
RETURNS VARCHAR AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('supplier_payments_seq');
    new_number := 'SP-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- Function to generate delivery number
CREATE OR REPLACE FUNCTION generate_delivery_number()
RETURNS VARCHAR AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('purchase_deliveries_seq');
    new_number := 'DEL-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- Function to update supplier account balance
CREATE OR REPLACE FUNCTION update_supplier_account_balance(p_supplier_id UUID)
RETURNS VOID AS $$
DECLARE
    v_total_purchases DECIMAL(12,2);
    v_total_paid DECIMAL(12,2);
BEGIN
    SELECT COALESCE(SUM(total_amount), 0) INTO v_total_purchases
    FROM supplier_invoices
    WHERE supplier_id = p_supplier_id AND payment_status != 'cancelled';

    SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
    FROM supplier_payments
    WHERE supplier_id = p_supplier_id;

    UPDATE supplier_accounts SET
        total_purchases = v_total_purchases,
        total_paid = v_total_paid,
        total_credit = v_total_purchases - v_total_paid,
        current_balance = v_total_purchases - v_total_paid,
        last_transaction_date = CURRENT_DATE,
        updated_at = NOW()
    WHERE supplier_id = p_supplier_id;
END;
$$ LANGUAGE plpgsql;

-- Function to auto-create supplier account
CREATE OR REPLACE FUNCTION create_supplier_account()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO supplier_accounts (supplier_id)
    VALUES (NEW.id)
    ON CONFLICT (supplier_id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-create supplier account when supplier is created
CREATE OR REPLACE TRIGGER trigger_auto_create_supplier_account
    AFTER INSERT ON suppliers
    FOR EACH ROW
    EXECUTE FUNCTION create_supplier_account();

-- Function to create notification for warehouse
CREATE OR REPLACE FUNCTION create_purchase_notification(
    p_type VARCHAR,
    p_title VARCHAR,
    p_message TEXT,
    p_reference_id UUID,
    p_reference_type VARCHAR,
    p_store_id UUID
)
RETURNS UUID AS $$
DECLARE
    v_notification_id UUID;
BEGIN
    INSERT INTO purchase_notifications (
        notification_type,
        title,
        message,
        reference_id,
        reference_type,
        recipient_store_id
    ) VALUES (
        p_type,
        p_title,
        p_message,
        p_reference_id,
        p_reference_type,
        p_store_id
    ) RETURNING id INTO v_notification_id;

    RETURN v_notification_id;
END;
$$ LANGUAGE plpgsql;

-- Function to update order totals after item changes
CREATE OR REPLACE FUNCTION update_purchase_order_totals()
RETURNS TRIGGER AS $$
DECLARE
    v_order_id UUID;
    v_subtotal DECIMAL(12,2);
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_order_id := NEW.purchase_order_id;
    ELSIF TG_OP = 'UPDATE' THEN
        v_order_id := COALESCE(NEW.purchase_order_id, OLD.purchase_order_id);
    ELSIF TG_OP = 'DELETE' THEN
        v_order_id := OLD.purchase_order_id;
    END IF;

    SELECT COALESCE(SUM(total_price), 0) INTO v_subtotal
    FROM purchase_order_items
    WHERE purchase_order_id = v_order_id;

    UPDATE purchase_orders SET
        subtotal = v_subtotal,
        total_amount = v_subtotal - COALESCE(discount_amount, 0),
        updated_at = NOW()
    WHERE id = v_order_id;

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update order totals
CREATE OR REPLACE TRIGGER trigger_update_order_totals
    AFTER INSERT OR UPDATE OR DELETE ON purchase_order_items
    FOR EACH ROW
    EXECUTE FUNCTION update_purchase_order_totals();

-- Function to check and update payment status
CREATE OR REPLACE FUNCTION check_invoice_payment_status()
RETURNS TRIGGER AS $$
DECLARE
    v_invoice supplier_invoices%ROWTYPE;
BEGIN
    SELECT * INTO v_invoice FROM supplier_invoices WHERE id = NEW.invoice_id;

    IF v_invoice.paid_amount >= v_invoice.total_amount THEN
        UPDATE supplier_invoices SET payment_status = 'paid' WHERE id = NEW.invoice_id;
    ELSIF v_invoice.paid_amount > 0 THEN
        UPDATE supplier_invoices SET payment_status = 'partial' WHERE id = NEW.invoice_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for payment updates
CREATE OR REPLACE TRIGGER trigger_check_payment_status
    AFTER INSERT ON supplier_payments
    FOR EACH ROW
    EXECUTE FUNCTION check_invoice_payment_status();

-- =============================================
-- STEP 4: Create Indexes
-- =============================================

CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_store ON purchase_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_date ON purchase_orders(order_date);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_payment_status ON purchase_orders(payment_status);

CREATE INDEX IF NOT EXISTS idx_purchase_order_items_order ON purchase_order_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_purchase_order_items_product ON purchase_order_items(product_id);

CREATE INDEX IF NOT EXISTS idx_supplier_invoices_supplier ON supplier_invoices(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_invoices_status ON supplier_invoices(payment_status);

CREATE INDEX IF NOT EXISTS idx_supplier_payments_supplier ON supplier_payments(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_invoice ON supplier_payments(invoice_id);

CREATE INDEX IF NOT EXISTS idx_purchase_deliveries_order ON purchase_deliveries(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_purchase_deliveries_store ON purchase_deliveries(store_id);
CREATE INDEX IF NOT EXISTS idx_purchase_deliveries_status ON purchase_deliveries(status);

CREATE INDEX IF NOT EXISTS idx_purchase_notifications_store ON purchase_notifications(recipient_store_id);
CREATE INDEX IF NOT EXISTS idx_purchase_notifications_read ON purchase_notifications(is_read);

-- =============================================
-- STEP 5: Create Views for common queries
-- =============================================

-- View: Purchase Orders with Supplier Info
CREATE OR REPLACE VIEW v_purchase_orders AS
SELECT
    po.*,
    s.name AS supplier_name,
    s.email AS supplier_email,
    s.phone AS supplier_phone,
    st.name_en AS store_name,
    u.email AS created_by_email,
    (SELECT COUNT(*) FROM purchase_order_items WHERE purchase_order_id = po.id) AS item_count,
    (SELECT SUM(quantity) FROM purchase_order_items WHERE purchase_order_id = po.id) AS total_quantity
FROM purchase_orders po
LEFT JOIN suppliers s ON po.supplier_id = s.id
LEFT JOIN stores st ON po.store_id = st.id
LEFT JOIN user_profiles u ON po.created_by = u.id;

-- View: Supplier Account Summary
CREATE OR REPLACE VIEW v_supplier_accounts AS
SELECT
    sa.*,
    s.name AS supplier_name,
    s.email AS supplier_email,
    s.phone AS supplier_phone,
    s.address AS supplier_address,
    (SELECT COUNT(*) FROM purchase_orders WHERE supplier_id = sa.supplier_id AND status != 'cancelled') AS total_orders,
    (SELECT MAX(order_date) FROM purchase_orders WHERE supplier_id = sa.supplier_id) AS last_order_date
FROM supplier_accounts sa
LEFT JOIN suppliers s ON sa.supplier_id = s.id;

-- View: Pending Deliveries
CREATE OR REPLACE VIEW v_pending_deliveries AS
SELECT
    pd.*,
    po.order_number,
    s.name AS supplier_name,
    st.name_en AS store_name,
    (SELECT COUNT(*) FROM purchase_delivery_items WHERE delivery_id = pd.id) AS item_count,
    (SELECT SUM(expected_quantity) FROM purchase_delivery_items WHERE delivery_id = pd.id) AS total_quantity
FROM purchase_deliveries pd
LEFT JOIN purchase_orders po ON pd.purchase_order_id = po.id
LEFT JOIN suppliers s ON pd.supplier_id = s.id
LEFT JOIN stores st ON pd.store_id = st.id
WHERE pd.status IN ('pending', 'sent_to_warehouse');

-- View: Outstanding Supplier Invoices
CREATE OR REPLACE VIEW v_outstanding_invoices AS
SELECT
    si.*,
    s.name AS supplier_name,
    po.order_number,
    si.total_amount - si.paid_amount AS balance_due
FROM supplier_invoices si
LEFT JOIN suppliers s ON si.supplier_id = s.id
LEFT JOIN purchase_orders po ON si.purchase_order_id = po.id
WHERE si.payment_status IN ('unpaid', 'partial', 'overdue');

-- =============================================
-- STEP 6: Drop old Purchases table if exists (迁移)
-- =============================================

-- NOTE: Uncomment these lines ONLY if you want to remove the old purchases table
-- and migrate to the new purchase_orders system
-- DROP TABLE IF EXISTS purchases CASCADE;
-- DROP TABLE IF EXISTS purchase_items CASCADE;

-- =============================================
-- STEP 7: Grant Permissions
-- =============================================

GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO authenticated, anon, service_role;

-- Enable RLS on new tables
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_delivery_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_receiving_users ENABLE ROW LEVEL SECURITY;

-- Create RLS Policies
CREATE POLICY "purchase_orders_select" ON purchase_orders FOR SELECT TO authenticated USING (true);
CREATE POLICY "purchase_orders_insert" ON purchase_orders FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "purchase_orders_update" ON purchase_orders FOR UPDATE TO authenticated USING (true);

CREATE POLICY "purchase_order_items_select" ON purchase_order_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "purchase_order_items_insert" ON purchase_order_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "purchase_order_items_update" ON purchase_order_items FOR UPDATE TO authenticated USING (true);
CREATE POLICY "purchase_order_items_delete" ON purchase_order_items FOR DELETE TO authenticated USING (true);

CREATE POLICY "supplier_accounts_select" ON supplier_accounts FOR SELECT TO authenticated USING (true);
CREATE POLICY "supplier_accounts_update" ON supplier_accounts FOR UPDATE TO authenticated USING (true);

CREATE POLICY "supplier_invoices_select" ON supplier_invoices FOR SELECT TO authenticated USING (true);
CREATE POLICY "supplier_invoices_insert" ON supplier_invoices FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "supplier_invoices_update" ON supplier_invoices FOR UPDATE TO authenticated USING (true);

CREATE POLICY "supplier_payments_select" ON supplier_payments FOR SELECT TO authenticated USING (true);
CREATE POLICY "supplier_payments_insert" ON supplier_payments FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "purchase_deliveries_select" ON purchase_deliveries FOR SELECT TO authenticated USING (true);
CREATE POLICY "purchase_deliveries_insert" ON purchase_deliveries FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "purchase_deliveries_update" ON purchase_deliveries FOR UPDATE TO authenticated USING (true);

CREATE POLICY "purchase_delivery_items_select" ON purchase_delivery_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "purchase_delivery_items_insert" ON purchase_delivery_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "purchase_delivery_items_update" ON purchase_delivery_items FOR UPDATE TO authenticated USING (true);

CREATE POLICY "purchase_notifications_select" ON purchase_notifications FOR SELECT TO authenticated USING (true);
CREATE POLICY "purchase_notifications_update" ON purchase_notifications FOR UPDATE TO authenticated USING (true);

CREATE POLICY "store_receiving_users_select" ON store_receiving_users FOR SELECT TO authenticated USING (true);
CREATE POLICY "store_receiving_users_insert" ON store_receiving_users FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "store_receiving_users_update" ON store_receiving_users FOR UPDATE TO authenticated USING (true);

-- =============================================
-- STEP 8: Verify tables created
-- =============================================

SELECT 'Purchase Management System installed successfully!' AS status, NOW() AS installed_at;

-- Show all created tables
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
AND table_name IN (
    'purchase_orders', 'purchase_order_items', 'supplier_accounts',
    'supplier_invoices', 'supplier_payments', 'purchase_deliveries',
    'purchase_delivery_items', 'purchase_notifications', 'store_receiving_users'
)
ORDER BY table_name;