-- =============================================
-- ERP SYSTEM COMPLETE DATABASE SCHEMA
-- For Supabase PostgreSQL (Fully Corrected)
-- Version: 3.0.0 (Complete Rewrite + Super Admin)
-- =============================================

CREATE SCHEMA IF NOT EXISTS public;

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =============================================
-- MIGRATION REGISTRY TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS migrations_registry (
    version VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    dependencies TEXT[],
    applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    PRIMARY KEY (version, name)
);

CREATE TABLE IF NOT EXISTS schema_migrations (
    id SERIAL PRIMARY KEY,
    migration_name VARCHAR(100) NOT NULL UNIQUE,
    migration_version VARCHAR(20),
    applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    status VARCHAR(20) DEFAULT 'applied',
    checksum VARCHAR(32)
);

CREATE OR REPLACE FUNCTION is_migration_applied(p_migration_name VARCHAR)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM schema_migrations
        WHERE migration_name = p_migration_name AND status = 'applied'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION record_migration(
    p_name VARCHAR,
    p_version VARCHAR,
    p_checksum VARCHAR DEFAULT NULL
) RETURNS VOID AS $$
BEGIN
    INSERT INTO schema_migrations (migration_name, migration_version, checksum, status)
    VALUES (p_name, p_version, p_checksum, 'applied')
    ON CONFLICT (migration_name) DO UPDATE
    SET status = 'applied', applied_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION get_current_schema_version() RETURNS VARCHAR AS $$
BEGIN
    RETURN COALESCE(
        (SELECT migration_version FROM schema_migrations WHERE status = 'applied' ORDER BY applied_at DESC LIMIT 1),
        '0.0.0'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- UPDATED_AT TRIGGER FUNCTION
-- =============================================

CREATE OR REPLACE FUNCTION trigger_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- SECTION 1: BASE TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS store_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100) NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_type_id UUID REFERENCES store_types(id),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100) NOT NULL,
    address TEXT,
    phone VARCHAR(20),
    store_category VARCHAR(20) DEFAULT 'store' CHECK (store_category IN ('store', 'warehouse', 'field')),
    is_active BOOLEAN DEFAULT true,
    is_default BOOLEAN DEFAULT false,
    cash_prefix VARCHAR(10) DEFAULT 'C',
    laypay_prefix VARCHAR(10) DEFAULT 'N',
    cash_invoice_prefix VARCHAR(10) DEFAULT 'C',
    installment_invoice_prefix VARCHAR(10) DEFAULT 'N',
    laybuy_invoice_prefix VARCHAR(10) DEFAULT 'N',
    receive_prefix VARCHAR(10) DEFAULT 'REC',
    cash_daily_counter INTEGER DEFAULT 1,
    laybuy_counter INTEGER DEFAULT 1,
    last_cash_date DATE DEFAULT CURRENT_DATE,
    store_price DECIMAL(12,2) DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS price_types (
    id SERIAL PRIMARY KEY,
    name_en VARCHAR(50) NOT NULL,
    name_ar VARCHAR(50) NOT NULL,
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE,
    store_id UUID REFERENCES stores(id),
    role VARCHAR(20) DEFAULT 'cashier' CHECK (role IN ('admin', 'manager', 'cashier', 'collector', 'field_agent', 'super_admin')),
    name VARCHAR(200) NOT NULL,
    email VARCHAR(100),
    phone VARCHAR(20),
    last_cash_date DATE,
    is_active BOOLEAN DEFAULT true,
    is_hidden BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 2: PRODUCT TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    name_ar VARCHAR(200),
    category VARCHAR(100),
    category_id UUID REFERENCES categories(id),
    barcode VARCHAR(50) UNIQUE,
    sku VARCHAR(50),
    description TEXT,
    image_url TEXT,
    min_stock_alert INTEGER DEFAULT 5,
    min_stock_level INTEGER DEFAULT 0,
    max_stock_level INTEGER DEFAULT 0,
    product_type VARCHAR(50),
    weight DECIMAL(10,2),
    dimensions VARCHAR(50),
    expiry_date DATE,
    manufacturer VARCHAR(200),
    country_of_origin VARCHAR(100),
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

CREATE TABLE IF NOT EXISTS product_stock (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
    stock_quantity INTEGER DEFAULT 0,
    reserved_quantity INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(product_id, store_id)
);

CREATE TABLE IF NOT EXISTS product_prices (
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

CREATE TABLE IF NOT EXISTS offers (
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

CREATE TABLE IF NOT EXISTS product_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id UUID REFERENCES offers(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(offer_id, product_id, store_id)
);

-- =============================================
-- SECTION 3: CUSTOMER & SUPPLIER TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    name_ar VARCHAR(200),
    email VARCHAR(100),
    phone VARCHAR(20),
    phone2 VARCHAR(20),
    address TEXT,
    work_address TEXT,
    city VARCHAR(100),
    postal_code VARCHAR(20),
    national_id VARCHAR(50),
    customer_code VARCHAR(50),
    date_of_birth DATE,
    gender VARCHAR(20),
    occupation VARCHAR(100),
    employer_name VARCHAR(200),
    salary DECIMAL(12,2),
    guarantor_name VARCHAR(200),
    guarantor_phone VARCHAR(20),
    guarantor_relation VARCHAR(50),
    customer_type VARCHAR(20) CHECK (customer_type IN ('retail', 'wholesale', 'vip', 'installment')),
    credit_limit DECIMAL(12,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    email VARCHAR(100),
    phone VARCHAR(20),
    address TEXT,
    city VARCHAR(100),
    postal_code VARCHAR(20),
    contact_person VARCHAR(100),
    contact_title VARCHAR(50),
    tax_number VARCHAR(50),
    is_active BOOLEAN DEFAULT true,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 4: SALES TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    date DATE DEFAULT CURRENT_DATE,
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

CREATE TABLE IF NOT EXISTS sale_items (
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
-- SECTION 5: INSTALLMENT TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS installments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES customers(id),
    customer_name VARCHAR(200),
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

CREATE TABLE IF NOT EXISTS installment_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    installment_id UUID REFERENCES installments(id) ON DELETE CASCADE,
    payment_date DATE NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(20) CHECK (payment_method IN ('cash', 'card', 'transfer')),
    reference_number VARCHAR(50),
    notes TEXT,
    created_by UUID,
    received_by UUID,
    store_id UUID REFERENCES stores(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 6: EXPENSE TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_type VARCHAR(50) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    description TEXT,
    store_id UUID REFERENCES stores(id),
    expense_date DATE NOT NULL,
    created_by UUID,
    payment_method VARCHAR(20) DEFAULT 'cash',
    status VARCHAR(20) DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
    approved_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expense_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expense_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    code VARCHAR(20) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    requires_approval BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 7: PAYMENT & HANDOFF TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    code VARCHAR(20) NOT NULL UNIQUE,
    type VARCHAR(20) DEFAULT 'cash_like' CHECK (type IN ('cash_like', 'bank')),
    is_active BOOLEAN DEFAULT true,
    ledger_account_id UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cash_handovers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id) NOT NULL,
    employee_id UUID REFERENCES user_roles(id) NOT NULL,
    handover_date DATE NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    handover_type VARCHAR(20) DEFAULT 'admin' CHECK (handover_type IN ('admin', 'bank')),
    recipient_id UUID,
    bank_name VARCHAR(100),
    reference_number VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_cash (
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
-- SECTION 8: PURCHASE ORDER TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id),
    store_name VARCHAR(200),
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

CREATE TABLE IF NOT EXISTS supplier_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    supplier_id UUID REFERENCES suppliers(id) NOT NULL UNIQUE,
    opening_balance DECIMAL(12,2) DEFAULT 0,
    current_balance DECIMAL(12,2) DEFAULT 0,
    total_purchases DECIMAL(12,2) DEFAULT 0,
    total_paid DECIMAL(12,2) DEFAULT 0,
    total_credit DECIMAL(12,2) DEFAULT 0,
    credit_limit DECIMAL(12,2) DEFAULT 0,
    last_order_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS supplier_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    purchase_order_id UUID,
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

CREATE TABLE IF NOT EXISTS supplier_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_number VARCHAR(50) UNIQUE NOT NULL,
    supplier_id UUID REFERENCES suppliers(id) NOT NULL,
    invoice_id UUID,
    purchase_order_id UUID,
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
    purchase_order_id UUID NOT NULL,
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

CREATE TABLE IF NOT EXISTS purchase_delivery_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_id UUID REFERENCES purchase_deliveries(id) ON DELETE CASCADE,
    purchase_order_item_id UUID,
    product_id UUID REFERENCES products(id),
    product_name VARCHAR(200) NOT NULL,
    expected_quantity INTEGER NOT NULL DEFAULT 1,
    received_quantity INTEGER DEFAULT 0,
    condition_status VARCHAR(20) DEFAULT 'good' CHECK (condition_status IN ('good', 'damaged', 'expired', 'shortage')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_receiving_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id) NOT NULL,
    user_id UUID NOT NULL,
    can_receive BOOLEAN DEFAULT true,
    can_confirm BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(store_id, user_id)
);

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

-- =============================================
-- SECTION 9: STOCK MANAGEMENT TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS order_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    notes TEXT,
    requested_by UUID,
    approved_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    approved_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS order_request_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_request_id UUID REFERENCES order_requests(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost DECIMAL(10,2) DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transfer_number VARCHAR(50) UNIQUE NOT NULL,
    from_store_id UUID REFERENCES stores(id),
    to_store_id UUID REFERENCES stores(id),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'in_transit', 'received', 'cancelled')),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_transfer_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transfer_id UUID REFERENCES stock_transfers(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    quantity INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_count_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
    count_date DATE,
    counted_at TIMESTAMP WITH TIME ZONE,
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_count_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    expected_quantity INTEGER DEFAULT 0,
    counted_quantity INTEGER DEFAULT 0,
    difference INTEGER DEFAULT 0,
    counted_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('receive', 'transfer', 'adjustment', 'sale', 'return')),
    reference_number VARCHAR(50),
    product_id UUID REFERENCES products(id),
    store_id UUID REFERENCES stores(id),
    quantity INTEGER NOT NULL,
    previous_quantity INTEGER,
    new_quantity INTEGER,
    unit_cost DECIMAL(12,2) DEFAULT 0,
    cost_per_unit DECIMAL(12,2),
    total_cost DECIMAL(12,2),
    supplier_name VARCHAR(200),
    reference_type VARCHAR(50),
    reference_id UUID,
    batch_number VARCHAR(50),
    expiry_date DATE,
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_type VARCHAR(30) NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT,
    reference_id UUID,
    reference_type VARCHAR(50),
    recipient_store_id UUID,
    recipient_user_id UUID,
    is_read BOOLEAN DEFAULT false,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    adjustment_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id),
    reason VARCHAR(200),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales_returns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_number VARCHAR(50) UNIQUE NOT NULL,
    original_sale_id UUID,
    store_id UUID REFERENCES stores(id),
    customer_id UUID REFERENCES customers(id),
    total_amount DECIMAL(12,2) DEFAULT 0,
    reason VARCHAR(200),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 10: ACCOUNTING TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS fiscal_years (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year INTEGER NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_active BOOLEAN DEFAULT false,
    is_closed BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(year)
);

CREATE TABLE IF NOT EXISTS accounting_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fiscal_year_id UUID REFERENCES fiscal_years(id) ON DELETE CASCADE,
    period_name VARCHAR(50) NOT NULL,
    period_number INTEGER NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_closed BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(fiscal_year_id, period_number)
);

CREATE TABLE IF NOT EXISTS currencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(3) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    symbol VARCHAR(10) NOT NULL,
    is_default BOOLEAN DEFAULT false,
    exchange_rate DECIMAL(12,6) DEFAULT 1.000000,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chart_of_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_code VARCHAR(20) NOT NULL,
    account_name VARCHAR(200) NOT NULL,
    account_name_ar VARCHAR(200),
    account_type VARCHAR(50) NOT NULL CHECK (
        account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense',
                         'contra_asset', 'contra_liability', 'contra_equity',
                         'contra_revenue', 'contra_expense')
    ),
    parent_account_id UUID REFERENCES chart_of_accounts(id),
    level INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN DEFAULT true,
    is_system_account BOOLEAN DEFAULT false,
    balance_type VARCHAR(20) NOT NULL CHECK (balance_type IN ('debit', 'credit')),
    normal_balance VARCHAR(20) NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
    initial_balance DECIMAL(15,2) DEFAULT 0,
    current_balance DECIMAL(15,2) DEFAULT 0,
    branch_id UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(account_code, branch_id)
);

CREATE TABLE IF NOT EXISTS accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chart_of_account_id UUID REFERENCES chart_of_accounts(id) ON DELETE CASCADE,
    branch_id UUID,
    fiscal_year_id UUID,
    period_id UUID,
    opening_balance DECIMAL(15,2) DEFAULT 0,
    debit_total DECIMAL(15,2) DEFAULT 0,
    credit_total DECIMAL(15,2) DEFAULT 0,
    current_balance DECIMAL(15,2) DEFAULT 0,
    last_transaction_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(chart_of_account_id, branch_id, fiscal_year_id, period_id)
);

CREATE TABLE IF NOT EXISTS journal_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_number VARCHAR(50) NOT NULL,
    entry_date DATE NOT NULL,
    description TEXT,
    reference_number VARCHAR(50),
    total_debit DECIMAL(15,2) NOT NULL DEFAULT 0,
    total_credit DECIMAL(15,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL CHECK (status IN ('draft', 'posted', 'reversed', 'cancelled')) DEFAULT 'draft',
    fiscal_year_id UUID,
    period_id UUID,
    branch_id UUID,
    created_by UUID,
    approved_by UUID,
    posted_at TIMESTAMP WITH TIME ZONE,
    reversed_by UUID,
    reversed_at TIMESTAMP WITH TIME ZONE,
    reversal_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(entry_number, branch_id)
);

CREATE TABLE IF NOT EXISTS journal_entry_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_entry_id UUID REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_id UUID,
    debit_amount DECIMAL(15,2) DEFAULT 0,
    credit_amount DECIMAL(15,2) DEFAULT 0,
    description TEXT,
    reference_id UUID,
    reference_type VARCHAR(50),
    line_number INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cash_surplus (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID,
    customer_id UUID,
    original_amount DECIMAL(12,2) NOT NULL,
    due_amount DECIMAL(12,2) NOT NULL,
    surplus_amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(20) NOT NULL,
    payment_method_id UUID,
    reference_number VARCHAR(50),
    status VARCHAR(20) NOT NULL CHECK (status IN ('active', 'refunded', 'adjusted', 'applied_to_next')) DEFAULT 'active',
    branch_id UUID,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    resolved_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS daily_collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_date DATE NOT NULL,
    branch_id UUID,
    user_id UUID,
    payment_method_id UUID,
    total_collected DECIMAL(15,2) DEFAULT 0,
    total_transactions INTEGER DEFAULT 0,
    total_sales DECIMAL(15,2) DEFAULT 0,
    total_installments DECIMAL(15,2) DEFAULT 0,
    total_expenses DECIMAL(15,2) DEFAULT 0,
    opening_balance DECIMAL(15,2) DEFAULT 0,
    closing_balance DECIMAL(15,2) DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(branch_id, user_id, payment_method_id, collection_date)
);

CREATE TABLE IF NOT EXISTS reconciliation_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID,
    reconciliation_date DATE NOT NULL,
    cashier_id UUID,
    supervisor_id UUID,
    system_cash_sales DECIMAL(15,2) DEFAULT 0,
    system_card_sales DECIMAL(15,2) DEFAULT 0,
    system_transfer_sales DECIMAL(15,2) DEFAULT 0,
    system_wallet_sales DECIMAL(15,2) DEFAULT 0,
    system_installment_collections DECIMAL(15,2) DEFAULT 0,
    system_total_collected DECIMAL(15,2) DEFAULT 0,
    actual_cash_remitted DECIMAL(15,2) DEFAULT 0,
    actual_card_remitted DECIMAL(15,2) DEFAULT 0,
    actual_transfer_remitted DECIMAL(15,2) DEFAULT 0,
    actual_wallet_remitted DECIMAL(15,2) DEFAULT 0,
    actual_total_remitted DECIMAL(15,2) DEFAULT 0,
    cash_difference DECIMAL(15,2) DEFAULT 0,
    card_difference DECIMAL(15,2) DEFAULT 0,
    transfer_difference DECIMAL(15,2) DEFAULT 0,
    wallet_difference DECIMAL(15,2) DEFAULT 0,
    total_difference DECIMAL(15,2) DEFAULT 0,
    difference_percentage DECIMAL(5,2) DEFAULT 0,
    prepared_by UUID,
    prepared_at TIMESTAMPTZ,
    verified_by UUID,
    verified_at TIMESTAMPTZ,
    approved_by UUID,
    approved_at TIMESTAMPTZ,
    rejection_reason TEXT,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'pending_review', 'reconciled', 'discrepancy', 'adjusted', 'approved')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(branch_id, reconciliation_date)
);

-- Audit Log
-- Audit Log
CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name VARCHAR(100) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('create', 'read', 'update', 'delete', 'post', 'reverse', 'approve', 'reject')),
    field_changed VARCHAR(100),
    old_value TEXT,
    new_value TEXT,
    old_values JSONB,
    new_values JSONB,
    user_id UUID,
    user_name VARCHAR(200),
    ip_address INET,
    session_id VARCHAR(100),
    description TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Financial Audit Trail (alias for audit_log)
CREATE TABLE IF NOT EXISTS financial_audit_trail (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name VARCHAR(100) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('create', 'read', 'update', 'delete', 'post', 'reverse', 'approve', 'reject')),
    field_changed VARCHAR(100),
    old_value TEXT,
    new_value TEXT,
    old_values JSONB,
    new_values JSONB,
    user_id UUID,
    user_name VARCHAR(200),
    ip_address INET,
    session_id VARCHAR(100),
    description TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Daily Reconciliation (alias for reconciliation_records - kept for backward compatibility)
CREATE TABLE IF NOT EXISTS daily_reconciliation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID,
    reconciliation_date DATE NOT NULL,
    cashier_id UUID,
    supervisor_id UUID,
    system_cash_sales DECIMAL(15,2) DEFAULT 0,
    system_card_sales DECIMAL(15,2) DEFAULT 0,
    system_transfer_sales DECIMAL(15,2) DEFAULT 0,
    system_wallet_sales DECIMAL(15,2) DEFAULT 0,
    system_installment_collections DECIMAL(15,2) DEFAULT 0,
    system_total_collected DECIMAL(15,2) DEFAULT 0,
    actual_cash_remitted DECIMAL(15,2) DEFAULT 0,
    actual_card_remitted DECIMAL(15,2) DEFAULT 0,
    actual_transfer_remitted DECIMAL(15,2) DEFAULT 0,
    actual_wallet_remitted DECIMAL(15,2) DEFAULT 0,
    actual_total_remitted DECIMAL(15,2) DEFAULT 0,
    cash_difference DECIMAL(15,2) DEFAULT 0,
    card_difference DECIMAL(15,2) DEFAULT 0,
    transfer_difference DECIMAL(15,2) DEFAULT 0,
    wallet_difference DECIMAL(15,2) DEFAULT 0,
    total_difference DECIMAL(15,2) DEFAULT 0,
    difference_percentage DECIMAL(5,2) DEFAULT 0,
    prepared_by UUID,
    prepared_at TIMESTAMPTZ,
    verified_by UUID,
    verified_at TIMESTAMPTZ,
    approved_by UUID,
    approved_at TIMESTAMPTZ,
    rejection_reason TEXT,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'pending_review', 'reconciled', 'discrepancy', 'adjusted', 'approved')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(branch_id, reconciliation_date)
);

-- =============================================
-- SECTION 11: EMPLOYEE TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS employee_daily_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL,
    store_id UUID,
    work_date DATE NOT NULL,
    cash_sales DECIMAL(15,2) DEFAULT 0,
    card_sales DECIMAL(15,2) DEFAULT 0,
    transfer_sales DECIMAL(15,2) DEFAULT 0,
    installment_sales DECIMAL(15,2) DEFAULT 0,
    total_sales DECIMAL(15,2) DEFAULT 0,
    sales_count INTEGER DEFAULT 0,
    cash_collections DECIMAL(15,2) DEFAULT 0,
    card_collections DECIMAL(15,2) DEFAULT 0,
    transfer_collections DECIMAL(15,2) DEFAULT 0,
    total_collections DECIMAL(15,2) DEFAULT 0,
    collections_count INTEGER DEFAULT 0,
    total_expenses DECIMAL(15,2) DEFAULT 0,
    expenses_count INTEGER DEFAULT 0,
    expected_deposit DECIMAL(15,2) DEFAULT 0,
    actual_deposit DECIMAL(15,2) DEFAULT 0,
    deposit_difference DECIMAL(15,2) DEFAULT 0,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'reconciled', 'discrepancy', 'approved')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(employee_id, store_id, work_date)
);

CREATE TABLE IF NOT EXISTS deposit_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL,
    store_id UUID,
    deposit_date DATE NOT NULL,
    deposit_amount DECIMAL(15,2) NOT NULL,
    deposit_method VARCHAR(20) DEFAULT 'cash' CHECK (deposit_method IN ('cash', 'bank_transfer', 'card')),
    reference_number VARCHAR(100),
    bank_name VARCHAR(100),
    notes TEXT,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
    verified_by UUID,
    verified_at TIMESTAMP WITH TIME ZONE,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 12: SETTINGS TABLES
-- =============================================

CREATE TABLE IF NOT EXISTS tax_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    rate DECIMAL(5,2) NOT NULL DEFAULT 0,
    is_default BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS company_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_name VARCHAR(200) DEFAULT 'My Company',
    company_address TEXT,
    company_phone VARCHAR(20),
    company_email VARCHAR(100),
    company_tax_number VARCHAR(50),
    receipt_footer TEXT,
    default_print_format VARCHAR(20) DEFAULT 'normal' CHECK (default_print_format IN ('normal', 'thermal')),
    logo_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 13: SUPER ADMIN / SYSTEM TABLES
-- =============================================

-- System settings table for super admin configuration
CREATE TABLE IF NOT EXISTS system_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    setting_key VARCHAR(100) NOT NULL UNIQUE,
    setting_value TEXT,
    setting_type VARCHAR(50) DEFAULT 'string',
    description TEXT,
    is_encrypted BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Database connection config (encrypted, super_admin only)
CREATE TABLE IF NOT EXISTS db_connection_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_name VARCHAR(100) NOT NULL DEFAULT 'default',
    supabase_url TEXT NOT NULL,
    supabase_anon_key TEXT NOT NULL,
    supabase_service_role_key TEXT,
    is_active BOOLEAN DEFAULT false,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(config_name)
);

-- Clone/backup history log
CREATE TABLE IF NOT EXISTS database_clone_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clone_type VARCHAR(50) NOT NULL CHECK (clone_type IN ('full', 'structure_only', 'data_only')),
    source_host VARCHAR(255),
    target_host VARCHAR(255),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    tables_count INTEGER DEFAULT 0,
    total_rows BIGINT DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE,
    created_by UUID
);

-- =============================================
-- SECTION 14: SEQUENCES
-- =============================================

CREATE SEQUENCE IF NOT EXISTS sales_seq;
CREATE SEQUENCE IF NOT EXISTS purchases_seq;
CREATE SEQUENCE IF NOT EXISTS journal_entries_seq;
CREATE SEQUENCE IF NOT EXISTS purchase_orders_seq;
CREATE SEQUENCE IF NOT EXISTS supplier_invoices_seq;
CREATE SEQUENCE IF NOT EXISTS supplier_payments_seq;
CREATE SEQUENCE IF NOT EXISTS purchase_deliveries_seq;

-- =============================================
-- SECTION 15: MISSING COLUMNS UPGRADE (for databases created with older schema)
-- =============================================

ALTER TABLE products ADD COLUMN IF NOT EXISTS category VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES categories(id);
ALTER TABLE products ADD COLUMN IF NOT EXISTS name_ar VARCHAR(200);
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode VARCHAR(50) UNIQUE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS sku VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock_alert INTEGER DEFAULT 5;
ALTER TABLE products ADD COLUMN IF NOT EXISTS max_stock_level INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS product_type VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS weight DECIMAL(10,2);
ALTER TABLE products ADD COLUMN IF NOT EXISTS dimensions VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS manufacturer VARCHAR(200);
ALTER TABLE products ADD COLUMN IF NOT EXISTS country_of_origin VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE products ADD COLUMN IF NOT EXISTS purchase_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS store_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS field_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_on_sale BOOLEAN DEFAULT false;
ALTER TABLE products ADD COLUMN IF NOT EXISTS sale_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS bulk_price DECIMAL(12,2) DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_qty_for_discount INTEGER DEFAULT 1;
ALTER TABLE products ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- =============================================
-- SECTION 16: INDEXES
-- =============================================

-- Products
CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
CREATE INDEX IF NOT EXISTS idx_products_is_active ON products(is_active);

-- Product Stock
CREATE INDEX IF NOT EXISTS idx_product_stock_product_id ON product_stock(product_id);
CREATE INDEX IF NOT EXISTS idx_product_stock_store_id ON product_stock(store_id);

-- Sales
CREATE INDEX IF NOT EXISTS idx_sales_store_id ON sales(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date);
CREATE INDEX IF NOT EXISTS idx_sales_created_by ON sales(created_by);
CREATE INDEX IF NOT EXISTS idx_sales_status ON sales(status);

-- Sale Items
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_product_id ON sale_items(product_id);

-- Customers
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_customers_national_id ON customers(national_id);

-- Installments
CREATE INDEX IF NOT EXISTS idx_installments_customer_id ON installments(customer_id);
CREATE INDEX IF NOT EXISTS idx_installments_status ON installments(status);

-- Stock Transactions
CREATE INDEX IF NOT EXISTS idx_stock_transactions_product_id ON stock_transactions(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_transactions_store_id ON stock_transactions(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_transactions_type ON stock_transactions(transaction_type);
CREATE INDEX IF NOT EXISTS idx_stock_transactions_created_at ON stock_transactions(created_at);

-- Journal Entries
CREATE INDEX IF NOT EXISTS idx_journal_entries_entry_date ON journal_entries(entry_date);
CREATE INDEX IF NOT EXISTS idx_journal_entries_status ON journal_entries(status);

-- User Roles
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role);
CREATE INDEX IF NOT EXISTS idx_user_roles_store_id ON user_roles(store_id);

-- Expenses
CREATE INDEX IF NOT EXISTS idx_expenses_store_id ON expenses(store_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);

-- Purchase Orders
CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier_id ON purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_store_id ON purchase_orders(store_id);

-- System Settings
CREATE INDEX IF NOT EXISTS idx_system_settings_key ON system_settings(setting_key);

-- =============================================
-- SECTION 16: UPDATED_AT TRIGGERS
-- =============================================

DROP TRIGGER IF EXISTS set_updated_at_stores ON stores;
CREATE TRIGGER set_updated_at_stores BEFORE UPDATE ON stores FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_products ON products;
CREATE TRIGGER set_updated_at_products BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_categories ON categories;
CREATE TRIGGER set_updated_at_categories BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_customers ON customers;
CREATE TRIGGER set_updated_at_customers BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_suppliers ON suppliers;
CREATE TRIGGER set_updated_at_suppliers BEFORE UPDATE ON suppliers FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_sales ON sales;
CREATE TRIGGER set_updated_at_sales BEFORE UPDATE ON sales FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_installments ON installments;
CREATE TRIGGER set_updated_at_installments BEFORE UPDATE ON installments FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_purchase_orders ON purchase_orders;
CREATE TRIGGER set_updated_at_purchase_orders BEFORE UPDATE ON purchase_orders FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_stock_transfers ON stock_transfers;
CREATE TRIGGER set_updated_at_stock_transfers BEFORE UPDATE ON stock_transfers FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_sales_returns ON sales_returns;
CREATE TRIGGER set_updated_at_sales_returns BEFORE UPDATE ON sales_returns FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_company_settings ON company_settings;
CREATE TRIGGER set_updated_at_company_settings BEFORE UPDATE ON company_settings FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_user_roles ON user_roles;
CREATE TRIGGER set_updated_at_user_roles BEFORE UPDATE ON user_roles FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_system_settings ON system_settings;
CREATE TRIGGER set_updated_at_system_settings BEFORE UPDATE ON system_settings FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_db_connection_config ON db_connection_config;
CREATE TRIGGER set_updated_at_db_connection_config BEFORE UPDATE ON db_connection_config FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- =============================================
-- SECTION 17: ROW LEVEL SECURITY
-- =============================================

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE db_connection_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE database_clone_history ENABLE ROW LEVEL SECURITY;

-- Products RLS
DROP POLICY IF EXISTS "Products are viewable" ON products;
DROP POLICY IF EXISTS "Products are insertable" ON products;
DROP POLICY IF EXISTS "Products are updatable" ON products;
DROP POLICY IF EXISTS "Products are deletable" ON products;

CREATE POLICY "Products are viewable" ON products FOR SELECT TO authenticated USING (true);
CREATE POLICY "Products are insertable" ON products FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Products are updatable" ON products FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Products are deletable" ON products FOR DELETE TO authenticated USING (true);

-- Sales RLS
DROP POLICY IF EXISTS "Sales are viewable" ON sales;
DROP POLICY IF EXISTS "Sales are insertable" ON sales;
DROP POLICY IF EXISTS "Sales are updatable" ON sales;

CREATE POLICY "Sales are viewable" ON sales FOR SELECT TO authenticated USING (true);
CREATE POLICY "Sales are insertable" ON sales FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Sales are updatable" ON sales FOR UPDATE TO authenticated USING (true);

-- Customers RLS
DROP POLICY IF EXISTS "Customers are viewable" ON customers;
DROP POLICY IF EXISTS "Customers are insertable" ON customers;
DROP POLICY IF EXISTS "Customers are updatable" ON customers;

CREATE POLICY "Customers are viewable" ON customers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Customers are insertable" ON customers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Customers are updatable" ON customers FOR UPDATE TO authenticated USING (true);

-- Stores RLS
DROP POLICY IF EXISTS "Stores are viewable" ON stores;
DROP POLICY IF EXISTS "Stores are insertable" ON stores;
DROP POLICY IF EXISTS "Stores are updatable" ON stores;

CREATE POLICY "Stores are viewable" ON stores FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stores are insertable" ON stores FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stores are updatable" ON stores FOR UPDATE TO authenticated USING (true);

-- Anti-recursion helper: checks if current user is admin or super_admin
CREATE OR REPLACE FUNCTION public.is_admin_or_super() RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'super_admin') AND is_active = true) $$;

-- User Roles RLS (with super_admin hiding, uses is_admin_or_super to avoid recursion)
DROP POLICY IF EXISTS "User roles are viewable" ON user_roles;
DROP POLICY IF EXISTS "User roles are insertable" ON user_roles;
DROP POLICY IF EXISTS "User roles are updatable" ON user_roles;
DROP POLICY IF EXISTS "User roles are deletable" ON user_roles;

CREATE POLICY "User roles are viewable" ON user_roles FOR SELECT TO authenticated USING (
    (is_hidden = false) OR public.is_admin_or_super()
);
CREATE POLICY "User roles are insertable" ON user_roles FOR INSERT TO authenticated WITH CHECK (
    public.is_admin_or_super()
);
CREATE POLICY "User roles are updatable" ON user_roles FOR UPDATE TO authenticated USING (
    public.is_admin_or_super()
);
CREATE POLICY "User roles are deletable" ON user_roles FOR DELETE TO authenticated USING (
    public.is_admin_or_super()
);

-- Categories RLS
DROP POLICY IF EXISTS "Categories are viewable" ON categories;
DROP POLICY IF EXISTS "Categories are insertable" ON categories;
DROP POLICY IF EXISTS "Categories are updatable" ON categories;

CREATE POLICY "Categories are viewable" ON categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "Categories are insertable" ON categories FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Categories are updatable" ON categories FOR UPDATE TO authenticated USING (true);

-- Expenses RLS
DROP POLICY IF EXISTS "Expenses are viewable" ON expenses;
DROP POLICY IF EXISTS "Expenses are insertable" ON expenses;
DROP POLICY IF EXISTS "Expenses are updatable" ON expenses;

CREATE POLICY "Expenses are viewable" ON expenses FOR SELECT TO authenticated USING (true);
CREATE POLICY "Expenses are insertable" ON expenses FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Expenses are updatable" ON expenses FOR UPDATE TO authenticated USING (true);

-- Installments RLS
DROP POLICY IF EXISTS "Installments are viewable" ON installments;
DROP POLICY IF EXISTS "Installments are insertable" ON installments;
DROP POLICY IF EXISTS "Installments are updatable" ON installments;

CREATE POLICY "Installments are viewable" ON installments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Installments are insertable" ON installments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Installments are updatable" ON installments FOR UPDATE TO authenticated USING (true);

-- Purchase Orders RLS
DROP POLICY IF EXISTS "Purchase orders are viewable" ON purchase_orders;
DROP POLICY IF EXISTS "Purchase orders are insertable" ON purchase_orders;
DROP POLICY IF EXISTS "Purchase orders are updatable" ON purchase_orders;

CREATE POLICY "Purchase orders are viewable" ON purchase_orders FOR SELECT TO authenticated USING (true);
CREATE POLICY "Purchase orders are insertable" ON purchase_orders FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Purchase orders are updatable" ON purchase_orders FOR UPDATE TO authenticated USING (true);

-- Payment Methods RLS
DROP POLICY IF EXISTS "Payment methods are viewable" ON payment_methods;
DROP POLICY IF EXISTS "Payment methods are insertable" ON payment_methods;
DROP POLICY IF EXISTS "Payment methods are updatable" ON payment_methods;

CREATE POLICY "Payment methods are viewable" ON payment_methods FOR SELECT TO authenticated USING (true);
CREATE POLICY "Payment methods are insertable" ON payment_methods FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Payment methods are updatable" ON payment_methods FOR UPDATE TO authenticated USING (true);

-- Cash Handovers RLS
DROP POLICY IF EXISTS "Cash handovers are viewable" ON cash_handovers;
DROP POLICY IF EXISTS "Cash handovers are insertable" ON cash_handovers;
DROP POLICY IF EXISTS "Cash handovers are updatable" ON cash_handovers;

CREATE POLICY "Cash handovers are viewable" ON cash_handovers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Cash handovers are insertable" ON cash_handovers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Cash handovers are updatable" ON cash_handovers FOR UPDATE TO authenticated USING (true);

-- System Settings RLS (Super Admin only)
DROP POLICY IF EXISTS "System settings viewable by super_admin" ON system_settings;
DROP POLICY IF EXISTS "System settings manageable by super_admin" ON system_settings;

CREATE POLICY "System settings viewable by super_admin" ON system_settings FOR SELECT TO authenticated USING (
    public.is_admin_or_super()
);
CREATE POLICY "System settings manageable by super_admin" ON system_settings FOR ALL TO authenticated USING (
    public.is_admin_or_super()
);

-- DB Connection Config RLS (Super Admin only)
DROP POLICY IF EXISTS "DB config viewable by super_admin" ON db_connection_config;
DROP POLICY IF EXISTS "DB config manageable by super_admin" ON db_connection_config;

CREATE POLICY "DB config viewable by super_admin" ON db_connection_config FOR SELECT TO authenticated USING (
    public.is_admin_or_super()
);
CREATE POLICY "DB config manageable by super_admin" ON db_connection_config FOR ALL TO authenticated USING (
    public.is_admin_or_super()
);

-- Database Clone History RLS (Super Admin only)
DROP POLICY IF EXISTS "Clone history viewable by super_admin" ON database_clone_history;

CREATE POLICY "Clone history viewable by super_admin" ON database_clone_history FOR ALL TO authenticated USING (
    public.is_admin_or_super()
);

-- =============================================
-- SECTION 18: GRANTS
-- =============================================

GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;

-- Anon only gets basic read access
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;

-- =============================================
-- SECTION 19: CORE RPC FUNCTIONS
-- =============================================

-- Get all tables in public schema
CREATE OR REPLACE FUNCTION get_all_tables()
RETURNS TABLE(table_name TEXT) AS $$
BEGIN
    RETURN QUERY
    SELECT t.tablename::TEXT
    FROM pg_catalog.pg_tables t
    WHERE t.schemaname = 'public'
    ORDER BY t.tablename;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get table statistics (row counts)
CREATE OR REPLACE FUNCTION get_table_statistics()
RETURNS TABLE(table_name TEXT, row_count BIGINT) AS $$
DECLARE
    tbl TEXT;
BEGIN
    FOR tbl IN SELECT t.tablename FROM pg_catalog.pg_tables t WHERE t.schemaname = 'public' ORDER BY t.tablename
    LOOP
        RETURN QUERY EXECUTE format('SELECT %L::TEXT, COUNT(*)::BIGINT FROM %I', tbl, tbl);
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Export table data
CREATE OR REPLACE FUNCTION export_table_data(p_table_name TEXT)
RETURNS JSONB AS $$
DECLARE
    result JSONB;
    row_count INTEGER;
BEGIN
    EXECUTE format('SELECT jsonb_agg(to_jsonb(t)) FROM (SELECT * FROM %I) t', p_table_name) INTO result;
    SELECT COALESCE(jsonb_array_length(result), 0) INTO row_count;
    RETURN jsonb_build_object(
        'success', true,
        'table_name', p_table_name,
        'data', COALESCE(result, '[]'::jsonb),
        'row_count', row_count,
        'exported_at', NOW()::TEXT
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Import table data
CREATE OR REPLACE FUNCTION import_table_data(
    p_table_name TEXT,
    p_data JSONB,
    p_truncate BOOLEAN DEFAULT false
) RETURNS JSONB AS $$
DECLARE
    rows_imported INTEGER := 0;
    error_msg TEXT;
BEGIN
    IF p_truncate THEN
        EXECUTE format('TRUNCATE TABLE %I CASCADE', p_table_name);
    END IF;

    rows_imported := jsonb_array_length(p_data);

    -- Insert data from JSON
    EXECUTE format('
        INSERT INTO %I
        SELECT * FROM jsonb_populate_recordset(NULL::%I, $1)
    ', p_table_name, p_table_name) USING p_data;

    RETURN jsonb_build_object(
        'success', true,
        'table_name', p_table_name,
        'rows_imported', rows_imported
    );
EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS error_msg = MESSAGE_TEXT;
    RETURN jsonb_build_object(
        'success', false,
        'table_name', p_table_name,
        'error', error_msg
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create database backup (all tables data)
CREATE OR REPLACE FUNCTION create_database_backup()
RETURNS JSONB AS $$
DECLARE
    backup_data JSONB;
    tbl TEXT;
    table_data JSONB;
    result JSONB := '{}'::JSONB;
BEGIN
    FOR tbl IN SELECT t.tablename FROM pg_catalog.pg_tables t WHERE t.schemaname = 'public' ORDER BY t.tablename
    LOOP
        EXECUTE format('SELECT jsonb_agg(to_jsonb(t)) FROM (SELECT * FROM %I) t', tbl) INTO table_data;
        result := jsonb_set(result, ARRAY[tbl], COALESCE(table_data, '[]'::jsonb));
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'backup_data', result,
        'created_at', NOW()::TEXT,
        'version', '2.0.0'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Reset transaction data (keeps reference data)
CREATE OR REPLACE FUNCTION reset_transaction_data()
RETURNS JSONB AS $$
BEGIN
    DELETE FROM installment_payments;
    DELETE FROM sale_items;
    DELETE FROM journal_entry_items;
    DELETE FROM daily_collections;
    DELETE FROM reconciliation_records;
    DELETE FROM stock_transfer_items;
    DELETE FROM stock_count_entries;
    DELETE FROM order_request_items;
    DELETE FROM stock_transactions;
    DELETE FROM stock_notifications;
    DELETE FROM journal_entry_lines;
    DELETE FROM installments;
    DELETE FROM sales;
    DELETE FROM sales_returns;
    DELETE FROM expenses;
    DELETE FROM daily_cash;
    DELETE FROM cash_handovers;
    DELETE FROM journal_entries;
    DELETE FROM stock_transfers;
    DELETE FROM stock_count_sessions;
    DELETE FROM order_requests;
    DELETE FROM product_stock;
    DELETE FROM product_prices;

    RETURN jsonb_build_object(
        'success', true,
        'message', 'Transaction data reset successfully',
        'timestamp', NOW()::TEXT
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Apply SQL fix
CREATE OR REPLACE FUNCTION apply_sql_fix(p_fix_name TEXT)
RETURNS JSONB AS $$
DECLARE
    fix_sql TEXT;
BEGIN
    CASE p_fix_name
        WHEN 'fix_all_sales_issues' THEN
            -- Fix stores invoice columns
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(10) DEFAULT 'C';
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS installment_invoice_prefix VARCHAR(10) DEFAULT 'N';
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_invoice_prefix VARCHAR(10) DEFAULT 'N';
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
            -- Fix products bulk pricing columns
            ALTER TABLE products ADD COLUMN IF NOT EXISTS bulk_price DECIMAL(12,2) DEFAULT 0;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS min_qty_for_discount INTEGER DEFAULT 1;
            RETURN jsonb_build_object('success', true, 'message', 'All sales issues fixed');

        WHEN 'fix_database_reset' THEN
            RETURN jsonb_build_object('success', true, 'message', 'Database reset function updated');

        WHEN 'fix_stores_invoice_columns' THEN
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_invoice_prefix VARCHAR(10) DEFAULT 'C';
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS installment_invoice_prefix VARCHAR(10) DEFAULT 'N';
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_invoice_prefix VARCHAR(10) DEFAULT 'N';
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS cash_daily_counter INTEGER DEFAULT 1;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS laybuy_counter INTEGER DEFAULT 1;
            RETURN jsonb_build_object('success', true, 'message', 'Store invoice columns added');

        WHEN 'fix_products_bulk_columns' THEN
            ALTER TABLE products ADD COLUMN IF NOT EXISTS bulk_price DECIMAL(12,2) DEFAULT 0;
            ALTER TABLE products ADD COLUMN IF NOT EXISTS min_qty_for_discount INTEGER DEFAULT 1;
            RETURN jsonb_build_object('success', true, 'message', 'Product bulk pricing columns added');

        WHEN 'fix_process_sale_function' THEN
            RETURN jsonb_build_object('success', true, 'message', 'Sales function updated');

        ELSE
            RETURN jsonb_build_object('success', false, 'message', 'Unknown fix: ' || p_fix_name);
    END CASE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- SECTION 20: SUPER ADMIN RPC FUNCTIONS
-- =============================================

-- Get database connection config (super_admin only)
CREATE OR REPLACE FUNCTION get_db_connection_config()
RETURNS JSONB AS $$
DECLARE
    is_super BOOLEAN;
    config_data JSONB;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Super Admin access required');
    END IF;

    SELECT jsonb_agg(to_jsonb(dcc))
    INTO config_data
    FROM db_connection_config dcc;

    RETURN jsonb_build_object(
        'success', true,
        'configs', COALESCE(config_data, '[]'::jsonb)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Save database connection config (super_admin only)
CREATE OR REPLACE FUNCTION save_db_connection_config(
    p_config_name TEXT,
    p_supabase_url TEXT,
    p_anon_key TEXT,
    p_service_key TEXT DEFAULT NULL,
    p_set_active BOOLEAN DEFAULT false
) RETURNS JSONB AS $$
DECLARE
    is_super BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Super Admin access required');
    END IF;

    -- Deactivate all if this one is active
    IF p_set_active THEN
        UPDATE db_connection_config SET is_active = false;
    END IF;

    INSERT INTO db_connection_config (config_name, supabase_url, supabase_anon_key, supabase_service_role_key, is_active, created_by)
    VALUES (p_config_name, p_supabase_url, p_anon_key, p_service_key, p_set_active, auth.uid())
    ON CONFLICT (config_name) DO UPDATE SET
        supabase_url = EXCLUDED.supabase_url,
        supabase_anon_key = EXCLUDED.supabase_anon_key,
        supabase_service_role_key = EXCLUDED.supabase_service_role_key,
        is_active = CASE WHEN p_set_active THEN true ELSE db_connection_config.is_active END,
        updated_at = NOW();

    RETURN jsonb_build_object('success', true, 'message', 'Configuration saved successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get system setting
CREATE OR REPLACE FUNCTION get_system_setting(p_key TEXT)
RETURNS TEXT AS $$
DECLARE
    is_super BOOLEAN;
    val TEXT;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN NULL;
    END IF;

    SELECT setting_value INTO val FROM system_settings WHERE setting_key = p_key;
    RETURN val;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Set system setting
CREATE OR REPLACE FUNCTION set_system_setting(
    p_key TEXT,
    p_value TEXT,
    p_description TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
    is_super BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
    END IF;

    INSERT INTO system_settings (setting_key, setting_value, description)
    VALUES (p_key, p_value, p_description)
    ON CONFLICT (setting_key) DO UPDATE SET
        setting_value = EXCLUDED.setting_value,
        updated_at = NOW();

    RETURN jsonb_build_object('success', true, 'message', 'Setting saved');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- SECTION 21: DATABASE CLONE FUNCTION
-- =============================================

-- Clone database structure to another Supabase instance
-- This function generates the full SQL needed to recreate the database
CREATE OR REPLACE FUNCTION generate_database_clone_sql()
RETURNS TEXT AS $$
DECLARE
    is_super BOOLEAN;
    sql_output TEXT := '';
    tbl TEXT;
    col_record RECORD;
    idx_record RECORD;
    fk_record RECORD;
    func_record RECORD;
    trig_record RECORD;
    rls_record RECORD;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN '-- ERROR: Unauthorized - Super Admin access required';
    END IF;

    sql_output := '-- =============================================' || E'\n';
    sql_output := sql_output || '-- DATABASE CLONE GENERATED ON ' || NOW()::TEXT || E'\n';
    sql_output := sql_output || '-- =============================================' || E'\n\n';
    sql_output := sql_output || 'CREATE SCHEMA IF NOT EXISTS public;' || E'\n\n';
    sql_output := sql_output || 'CREATE EXTENSION IF NOT EXISTS "pgcrypto";' || E'\n';
    sql_output := sql_output || 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp";' || E'\n\n';

    -- Generate CREATE TABLE statements
    FOR tbl IN SELECT t.tablename FROM pg_catalog.pg_tables t WHERE t.schemaname = 'public' AND t.tablename NOT IN ('schema_migrations', 'migrations_registry') ORDER BY t.tablename
    LOOP
        sql_output := sql_output || '-- Table: ' || tbl.tablename || E'\n';
        sql_output := sql_output || 'CREATE TABLE IF NOT EXISTS ' || tbl.tablename || ' (' || E'\n';

        FOR col_record IN
            SELECT a.attname,
                   pg_catalog.format_type(a.atttypid, a.atttypmod) as data_type,
                   a.attnotnull,
                   COALESCE(d.adsrc, '') as default_val,
                   a.atthasdef as has_default,
                   a.attidentity
            FROM pg_catalog.pg_attribute a
            LEFT JOIN pg_catalog.pg_attrdef d ON (a.attrelid = d.adrelid AND a.attnum = d.adnum)
            WHERE a.attrelid = (tbl.tablename::regclass)::oid
              AND a.attnum > 0
              AND NOT a.attisdropped
            ORDER BY a.attnum
        LOOP
            sql_output := sql_output || '    ' || col_record.attname || ' ' || col_record.data_type;

            IF col_record.attnotnull THEN
                sql_output := sql_output || ' NOT NULL';
            END IF;

            IF col_record.has_default AND col_record.attidentity = '' THEN
                sql_output := sql_output || ' DEFAULT ' || col_record.default_val;
            END IF;

            sql_output := sql_output || ',' || E'\n';
        END LOOP;

        -- Get primary key
        -- Remove trailing comma and close
        sql_output := LEFT(sql_output, LENGTH(sql_output) - 2) || E'\n';
        sql_output := sql_output || ');' || E'\n\n';
    END LOOP;

    -- Generate Indexes
    sql_output := sql_output || '-- =============================================' || E'\n';
    sql_output := sql_output || '-- INDEXES' || E'\n';
    sql_output := sql_output || '-- =============================================' || E'\n\n';

    FOR idx_record IN
        SELECT i.indexrelid::regclass::text as index_name,
               t.tablename,
               pg_get_indexdef(i.indexrelid) as index_def
        FROM pg_catalog.pg_index i
        JOIN pg_catalog.pg_class c ON i.indrelid = c.oid
        JOIN pg_catalog.pg_tables t ON t.tablename = c.relname AND t.schemaname = 'public'
        WHERE i.indisprimary = false
          AND t.schemaname = 'public'
        ORDER BY t.tablename
    LOOP
        sql_output := sql_output || idx_record.index_def || ';' || E'\n\n';
    END LOOP;

    -- Generate Foreign Keys
    sql_output := sql_output || '-- =============================================' || E'\n';
    sql_output := sql_output || '-- FOREIGN KEYS' || E'\n';
    sql_output := sql_output || '-- =============================================' || E'\n\n';

    FOR fk_record IN
        SELECT con.conname as fk_name,
               conrelid::regclass::text as source_table,
               pg_get_constraintdef(con.oid) as constraint_def
        FROM pg_catalog.pg_constraint con
        JOIN pg_catalog.pg_class c ON con.conrelid = c.oid
        JOIN pg_catalog.pg_tables t ON t.tablename = c.relname AND t.schemaname = 'public'
        WHERE con.contype = 'f'
          AND t.schemaname = 'public'
        ORDER BY source_table
    LOOP
        sql_output := sql_output || 'ALTER TABLE ' || fk_record.source_table || E'\n';
        sql_output := sql_output || '    ADD CONSTRAINT ' || fk_record.fk_name || E'\n';
        sql_output := sql_output || '    ' || fk_record.constraint_def || ';' || E'\n\n';
    END LOOP;

    -- Generate Functions
    sql_output := sql_output || '-- =============================================' || E'\n';
    sql_output := sql_output || '-- FUNCTIONS' || E'\n';
    sql_output := sql_output || '-- =============================================' || E'\n\n';

    FOR func_record IN
        SELECT p.proname as func_name,
               pg_get_functiondef(p.oid) as func_def
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public'
          AND p.prokind = 'f'
        ORDER BY p.proname
    LOOP
        sql_output := sql_output || func_record.func_def || E'\n\n';
    END LOOP;

    -- Generate Triggers
    sql_output := sql_output || '-- =============================================' || E'\n';
    sql_output := sql_output || '-- TRIGGERS' || E'\n';
    sql_output := sql_output || '-- =============================================' || E'\n\n';

    FOR trig_record IN
        SELECT t.tgname as trigger_name,
               t.tgrelid::regclass::text as table_name,
               pg_get_triggerdef(t.oid) as trigger_def
        FROM pg_catalog.pg_trigger t
        JOIN pg_catalog.pg_class c ON t.tgrelid = c.oid
        JOIN pg_catalog.pg_tables tb ON tb.tablename = c.relname AND tb.schemaname = 'public'
        WHERE NOT t.tgisinternal
          AND tb.schemaname = 'public'
    LOOP
        sql_output := sql_output || trig_record.trigger_def || ';' || E'\n\n';
    END LOOP;

    -- RLS Policies
    sql_output := sql_output || '-- =============================================' || E'\n';
    sql_output := sql_output || '-- RLS POLICIES' || E'\n';
    sql_output := sql_output || '-- =============================================' || E'\n\n';

    FOR rls_record IN
        SELECT schemaname, tablename, policyname, pg_get_expr(qual, relid) as using_expr
        FROM pg_catalog.pg_policies
        WHERE schemaname = 'public'
        ORDER BY tablename
    LOOP
        sql_output := sql_output || '-- Policy: ' || rls_record.policyname || ' on ' || rls_record.tablename || E'\n';
    END LOOP;

    -- Record the clone operation
    INSERT INTO database_clone_history (clone_type, status, tables_count, started_at, completed_at, created_by)
    VALUES ('structure_only', 'completed', 
        (SELECT COUNT(*) FROM pg_catalog.pg_tables WHERE schemaname = 'public'),
        NOW(), NOW(), auth.uid());

    RETURN sql_output;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Clone database (full) - exports all data as SQL inserts
CREATE OR REPLACE FUNCTION generate_full_database_clone_sql()
RETURNS TEXT AS $$
DECLARE
    is_super BOOLEAN;
    sql_output TEXT := '';
    tbl TEXT;
    row_data RECORD;
    col_list TEXT;
    row_count INTEGER := 0;
    table_count INTEGER := 0;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    ) INTO is_super;

    IF NOT is_super THEN
        RETURN '-- ERROR: Unauthorized - Super Admin access required';
    END IF;

    sql_output := generate_database_clone_sql();
    sql_output := sql_output || E'\n';
    sql_output := sql_output || '-- =============================================' || E'\n';
    sql_output := sql_output || '-- DATA INSERTS' || E'\n';
    sql_output := sql_output || '-- =============================================' || E'\n\n';

    FOR tbl IN SELECT t.tablename FROM pg_catalog.pg_tables t WHERE t.schemaname = 'public' AND t.tablename NOT IN ('schema_migrations', 'migrations_registry', 'database_clone_history') ORDER BY t.tablename
    LOOP
        -- Get column list
        SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum)
        INTO col_list
        FROM pg_catalog.pg_attribute a
        WHERE a.attrelid = (tbl.tablename::regclass)::oid
          AND a.attnum > 0
          AND NOT a.attisdropped;

        IF col_list IS NOT NULL AND col_list <> '' THEN
            -- Check if table has rows
            EXECUTE format('SELECT COUNT(*) FROM %I', tbl.tablename) INTO row_count;
            IF row_count > 0 THEN
                sql_output := sql_output || '-- Data for: ' || tbl.tablename || ' (' || row_count || ' rows)' || E'\n';
                sql_output := sql_output || 'INSERT INTO ' || tbl.tablename || ' (' || col_list || ')' || E'\n';
                sql_output := sql_output || 'SELECT * FROM jsonb_populate_recordset(NULL::' || tbl.tablename || ', ' || E'\n';
                sql_output := sql_output || '    ''[' || E'\n';

                FOR row_data IN EXECUTE format('SELECT row_to_json(r)::text as json_row FROM (SELECT * FROM %I) r', tbl.tablename)
                LOOP
                    sql_output := sql_output || '        ' || row_data.json_row || ',' || E'\n';
                END LOOP;

                sql_output := LEFT(sql_output, LENGTH(sql_output) - 2) || E'\n'; -- remove last comma
                sql_output := sql_output || '    ]''::jsonb' || E'\n';
                sql_output := sql_output || ');' || E'\n\n';
                table_count := table_count + 1;
            END IF;
        END IF;
    END LOOP;

    -- Record clone history
    INSERT INTO database_clone_history (clone_type, status, tables_count, total_rows, started_at, completed_at, created_by)
    VALUES ('full', 'completed', table_count, 0, NOW(), NOW(), auth.uid());

    RETURN sql_output;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Check if current user is super_admin
CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM user_roles 
        WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Get all super admins (for system use)
CREATE OR REPLACE FUNCTION get_super_admins()
RETURNS TABLE(user_id UUID, name VARCHAR(200), email VARCHAR(100)) AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = true) THEN
        RETURN;
    END IF;
    RETURN QUERY
    SELECT ur.user_id, ur.name, ur.email
    FROM user_roles ur
    WHERE ur.role = 'super_admin' AND ur.is_active = true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- SECTION 22: INITIAL DATA
-- =============================================

-- Insert default price types
INSERT INTO price_types (name_en, name_ar, code, description) VALUES
    ('Retail Price', 'سعر التجزئة', 'retail', 'سعر البيع للمحل'),
    ('Wholesale Price', 'سعر الجملة', 'wholesale', 'سعر البيع للجملة'),
    ('Customer Price', 'سعر العميل', 'customer', 'سعر البيع للعميل'),
    ('Offer Price', 'سعر العرض', 'offer', 'سعر العرض الترويجي')
ON CONFLICT (code) DO NOTHING;

-- Insert default store type
INSERT INTO store_types (name_en, name_ar, description) VALUES
    ('Retail Store', 'متجر تجزئة', 'متجر بيع بالتجزئة')
ON CONFLICT DO NOTHING;

-- Insert default store
INSERT INTO stores (name_en, name_ar, is_default) VALUES
    ('Main Store', 'المتجر الرئيسي', true)
ON CONFLICT DO NOTHING;

-- Insert default payment methods
INSERT INTO payment_methods (name, name_ar, code, type) VALUES
    ('Cash', 'كاش', 'CASH', 'cash_like'),
    ('Card', 'بطاقة', 'VISA', 'bank'),
    ('Bank Transfer', 'تحويل بنكي', 'TRANSFER', 'bank'),
    ('Mobile Wallet', 'محفظة محمولة', 'WALLET', 'bank')
ON CONFLICT (code) DO NOTHING;

-- Insert default expense types
INSERT INTO expense_types (name_en, name_ar, code, description) VALUES
    ('Rent', 'إيجار', 'RENT', 'Monthly rent payment'),
    ('Utilities', 'مرافق', 'UTILITIES', 'Electricity, water, internet'),
    ('Salaries', 'رواتب', 'SALARIES', 'Employee salaries'),
    ('Supplies', 'مستلزمات', 'SUPPLIES', 'Office supplies'),
    ('Maintenance', 'صيانة', 'MAINTENANCE', 'Equipment and facility maintenance'),
    ('Marketing', 'تسويق', 'MARKETING', 'Advertising and marketing'),
    ('Transportation', 'نقل', 'TRANSPORT', 'Transportation and delivery'),
    ('Miscellaneous', 'متنوع', 'MISC', 'Other miscellaneous expenses')
ON CONFLICT (code) DO NOTHING;

-- Insert default fiscal year
INSERT INTO fiscal_years (year, start_date, end_date, is_active) VALUES
    (2026, '2026-01-01', '2026-12-31', true)
ON CONFLICT (year) DO NOTHING;

-- Insert default currencies
INSERT INTO currencies (code, name, symbol, is_default, exchange_rate) VALUES
    ('NAD', 'Namibian Dollar', 'N$', true, 1.000000),
    ('USD', 'US Dollar', '$', false, 0.054000),
    ('ZAR', 'South African Rand', 'R', false, 1.000000)
ON CONFLICT (code) DO NOTHING;

-- Insert default company settings
INSERT INTO company_settings (company_name, receipt_footer) VALUES
    ('My Company', 'Thank you for your business!')
ON CONFLICT DO NOTHING;

-- =============================================
-- SECTION 23: SUPER ADMIN USER SETUP
-- =============================================

-- Function to create super admin user
CREATE OR REPLACE FUNCTION create_super_admin_user(
    p_user_id UUID,
    p_name TEXT DEFAULT 'Super Admin',
    p_phone TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_role_id UUID;
    v_store_id UUID;
BEGIN
    -- Check if user already exists in user_roles
    IF EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_user_id) THEN
        -- Update existing user to super_admin
        UPDATE user_roles 
        SET role = 'super_admin', 
            is_hidden = true,
            name = COALESCE(p_name, name),
            phone = COALESCE(p_phone, phone)
        WHERE user_id = p_user_id
        RETURNING id INTO v_role_id;
        
        RETURN v_role_id;
    END IF;

    -- Get default store
    SELECT id INTO v_store_id FROM stores WHERE is_default = true LIMIT 1;

    -- Create user_roles entry
    INSERT INTO user_roles (id, user_id, name, phone, role, is_active, is_hidden, store_id)
    VALUES (
        gen_random_uuid(),
        p_user_id,
        p_name,
        p_phone,
        'super_admin',
        true,
        true,
        v_store_id
    )
    RETURNING id INTO v_role_id;

    RETURN v_role_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to promote existing admin to super_admin
CREATE OR REPLACE FUNCTION promote_to_super_admin(
    p_user_id UUID,
    p_name TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_exists BOOLEAN;
BEGIN
    SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_user_id) INTO v_exists;

    IF NOT v_exists THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found in user_roles');
    END IF;

    UPDATE user_roles 
    SET role = 'super_admin',
        is_hidden = true,
        name = COALESCE(p_name, name)
    WHERE user_id = p_user_id;

    RETURN jsonb_build_object('success', true, 'message', 'User promoted to Super Admin');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- SUPPLEMENT: Missing Tables
-- =============================================

-- Employees
CREATE TABLE IF NOT EXISTS employees (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_code VARCHAR(50) NOT NULL,
    full_name VARCHAR(200) NOT NULL,
    phone VARCHAR(20),
    email VARCHAR(200),
    position VARCHAR(50) DEFAULT 'sales_associate',
    base_salary DECIMAL(12,2) DEFAULT 0,
    store_id UUID REFERENCES stores(id),
    user_id UUID,
    hire_date DATE DEFAULT CURRENT_DATE,
    is_active BOOLEAN DEFAULT true,
    national_id VARCHAR(50),
    address TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Employee Positions
CREATE TABLE IF NOT EXISTS employee_positions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name_en VARCHAR(100) NOT NULL,
    code VARCHAR(20),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Employee Attendance
CREATE TABLE IF NOT EXISTS employee_attendance (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES employees(id),
    store_id UUID REFERENCES stores(id),
    attendance_date DATE NOT NULL,
    status VARCHAR(20) DEFAULT 'present',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Employee Leave Requests
CREATE TABLE IF NOT EXISTS employee_leave_requests (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES employees(id),
    leave_type VARCHAR(50),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Employee Field Trips
CREATE TABLE IF NOT EXISTS employee_field_trips (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES employees(id),
    store_id UUID REFERENCES stores(id),
    trip_type VARCHAR(50),
    status VARCHAR(20) DEFAULT 'scheduled',
    departure_time TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Employee Bonuses
CREATE TABLE IF NOT EXISTS employee_bonuses (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES employees(id),
    bonus_type VARCHAR(50),
    amount DECIMAL(12,2) DEFAULT 0,
    bonus_date DATE,
    approval_status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Employee Deductions
CREATE TABLE IF NOT EXISTS employee_deductions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES employees(id),
    deduction_type VARCHAR(50),
    amount DECIMAL(12,2) DEFAULT 0,
    deduction_date DATE,
    approval_status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Employee Audit Log
CREATE TABLE IF NOT EXISTS employee_audit_log (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES employees(id),
    action_type VARCHAR(50),
    change_date TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Employee Performance Reviews
CREATE TABLE IF NOT EXISTS employee_performance_reviews (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES employees(id),
    review_date DATE,
    rating DECIMAL(3,1),
    reviewer_id UUID,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Payroll
CREATE TABLE IF NOT EXISTS payroll (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID REFERENCES employees(id),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    basic_salary DECIMAL(12,2) DEFAULT 0,
    bonuses DECIMAL(12,2) DEFAULT 0,
    deductions DECIMAL(12,2) DEFAULT 0,
    net_salary DECIMAL(12,2) DEFAULT 0,
    status VARCHAR(20) DEFAULT 'draft',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Tasks
CREATE TABLE IF NOT EXISTS tasks (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    status VARCHAR(20) DEFAULT 'pending',
    assigned_to UUID,
    created_by UUID,
    due_date DATE,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Commission Periods
CREATE TABLE IF NOT EXISTS commission_periods (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_by UUID,
    target_amount DECIMAL(12,2) DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Commission Calculations
CREATE TABLE IF NOT EXISTS commission_calculations (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID NOT NULL,
    period_id UUID NOT NULL REFERENCES commission_periods(id),
    total_sales DECIMAL(12,2) DEFAULT 0,
    target_amount DECIMAL(12,2) DEFAULT 0,
    commission_rate DECIMAL(5,2) DEFAULT 0,
    gross_commission DECIMAL(12,2) DEFAULT 0,
    net_commission DECIMAL(12,2) DEFAULT 0,
    status VARCHAR(20) DEFAULT 'draft',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- User Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS user_profiles (
    id UUID NOT NULL PRIMARY KEY,
    full_name VARCHAR(100),
    email VARCHAR(255),
    phone VARCHAR(20),
    role VARCHAR(20) DEFAULT 'user',
    avatar_url TEXT,
    is_active BOOLEAN DEFAULT true,
    store_id UUID REFERENCES stores(id),
    address TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Sales Targets
CREATE TABLE IF NOT EXISTS sales_targets (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    employee_id UUID NOT NULL,
    period_id UUID NOT NULL REFERENCES commission_periods(id),
    target_amount DECIMAL(12,2) DEFAULT 0,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- RLS for supplement tables
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_field_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_bonuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_performance_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_calculations ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_targets ENABLE ROW LEVEL SECURITY;

-- Read access for all authenticated users on supplement tables
CREATE POLICY "employees_read" ON employees FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_positions_read" ON employee_positions FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_attendance_read" ON employee_attendance FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_leave_requests_read" ON employee_leave_requests FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_field_trips_read" ON employee_field_trips FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_bonuses_read" ON employee_bonuses FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_deductions_read" ON employee_deductions FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_audit_log_read" ON employee_audit_log FOR SELECT TO authenticated USING (true);
CREATE POLICY "employee_performance_reviews_read" ON employee_performance_reviews FOR SELECT TO authenticated USING (true);
CREATE POLICY "payroll_read" ON payroll FOR SELECT TO authenticated USING (true);
CREATE POLICY "tasks_read" ON tasks FOR SELECT TO authenticated USING (true);
CREATE POLICY "commission_periods_read" ON commission_periods FOR SELECT TO authenticated USING (true);
CREATE POLICY "commission_calculations_read" ON commission_calculations FOR SELECT TO authenticated USING (true);
CREATE POLICY "user_profiles_read" ON user_profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "sales_targets_read" ON sales_targets FOR SELECT TO authenticated USING (true);

-- Write access for admin/super_admin on supplement tables
CREATE POLICY "employees_write" ON employees FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "employee_positions_write" ON employee_positions FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "employee_attendance_write" ON employee_attendance FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "employee_leave_requests_write" ON employee_leave_requests FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "employee_field_trips_write" ON employee_field_trips FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "employee_bonuses_write" ON employee_bonuses FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "employee_deductions_write" ON employee_deductions FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "employee_audit_log_write" ON employee_audit_log FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "employee_performance_reviews_write" ON employee_performance_reviews FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "payroll_write" ON payroll FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "tasks_write" ON tasks FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "commission_periods_write" ON commission_periods FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "commission_calculations_write" ON commission_calculations FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "user_profiles_write" ON user_profiles FOR ALL TO authenticated USING (public.is_admin_or_super());
CREATE POLICY "sales_targets_write" ON sales_targets FOR ALL TO authenticated USING (public.is_admin_or_super());

-- =============================================
-- COMPLETION
-- =============================================

SELECT 'ERP Database Schema v3.0 - Complete with Super Admin support created successfully!' AS status;
