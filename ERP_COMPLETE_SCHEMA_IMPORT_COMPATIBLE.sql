-- =============================================
-- ERP SYSTEM COMPLETE DATABASE SCHEMA
-- For Supabase PostgreSQL
-- Version: 2.1.0 (Import-Compatible Edition)
-- =============================================

CREATE SCHEMA IF NOT EXISTS public;

-- =============================================
-- MIGRATION REGISTRY TABLES (Required First)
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

CREATE OR REPLACE FUNCTION get_table_statistics()
RETURNS TABLE(table_name TEXT, row_count BIGINT) AS $$
BEGIN
RETURN QUERY
SELECT t.table_name::TEXT, c.reltuples::BIGINT as row_count
FROM information_schema.tables t
JOIN pg_class c ON c.relname = t.table_name
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
ORDER BY t.table_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_table_statistics() TO authenticated;
GRANT EXECUTE ON FUNCTION get_table_statistics() TO anon;
GRANT EXECUTE ON FUNCTION get_table_statistics() TO service_role;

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

CREATE TABLE IF NOT EXISTS user_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID,
    store_id UUID REFERENCES stores(id),
    role VARCHAR(20) DEFAULT 'cashier',
    full_name VARCHAR(200) NOT NULL,
    phone VARCHAR(20),
    address TEXT,
    email VARCHAR(100),
    avatar_url TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE,
    store_id UUID REFERENCES stores(id),
    role VARCHAR(20) DEFAULT 'cashier',
    name VARCHAR(200) NOT NULL,
    email VARCHAR(100),
    phone VARCHAR(20),
    last_cash_date DATE,
    is_active BOOLEAN DEFAULT true,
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
    stock_quantity INTEGER DEFAULT 0,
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
    customer_type VARCHAR(20),
    credit_limit DECIMAL(12,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES stores(id),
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
    due_date DATE,
    store_id UUID REFERENCES stores(id),
    customer_id UUID REFERENCES customers(id),
    customer_name VARCHAR(200),
    sale_type VARCHAR(20) DEFAULT 'cash',
    subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
    discount_type VARCHAR(20),
    discount_value DECIMAL(10,2) DEFAULT 0,
    discount_amount DECIMAL(12,2) DEFAULT 0,
    total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    paid_amount DECIMAL(12,2) DEFAULT 0,
    down_payment DECIMAL(12,2) DEFAULT 0,
    remaining_amount DECIMAL(12,2) DEFAULT 0,
    payment_method VARCHAR(20),
    status VARCHAR(20) DEFAULT 'completed',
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
    status VARCHAR(20) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS installment_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    installment_id UUID REFERENCES installments(id) ON DELETE CASCADE,
    payment_date DATE NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(20),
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
    status VARCHAR(20) DEFAULT 'approved',
    approved_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expense_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200),
    name_en VARCHAR(100) DEFAULT 'Other',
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
    code VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN',
    type VARCHAR(20) DEFAULT 'cash_like',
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
    handover_type VARCHAR(20) DEFAULT 'admin',
    recipient_id UUID,
    bank_name VARCHAR(100),
    reference_number VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending',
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
    supplier_id UUID REFERENCES suppliers(id),
    supplier_name VARCHAR(200),
    due_date DATE,
    order_date DATE NOT NULL DEFAULT CURRENT_DATE,
    expected_date DATE,
    subtotal DECIMAL(12,2) DEFAULT 0,
    discount_amount DECIMAL(12,2) DEFAULT 0,
    total_amount DECIMAL(12,2) DEFAULT 0,
    paid_amount DECIMAL(12,2) DEFAULT 0,
    payment_type VARCHAR(20) DEFAULT 'credit',
    payment_status VARCHAR(20) DEFAULT 'unpaid',
    status VARCHAR(30) DEFAULT 'draft',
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
    payment_status VARCHAR(20) DEFAULT 'unpaid',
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
    payment_method VARCHAR(30) DEFAULT 'cash',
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
    status VARCHAR(20) DEFAULT 'pending',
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
    condition_status VARCHAR(20) DEFAULT 'good',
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
    notification_type VARCHAR(30) NOT NULL,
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
    status VARCHAR(20) DEFAULT 'pending',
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
    status VARCHAR(20) DEFAULT 'pending',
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
    status VARCHAR(20) DEFAULT 'pending',
    count_date DATE,
    counted_at TIMESTAMP WITH TIME ZONE,
    counted_by UUID,
    rejection_reason TEXT,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    reviewed_by UUID,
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
    system_quantity INTEGER DEFAULT 0,
    difference INTEGER DEFAULT 0,
    counted_by UUID,
    is_counted BOOLEAN DEFAULT false,
    notes TEXT,
    counted_notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_type VARCHAR(20) NOT NULL,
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
    status VARCHAR(20) DEFAULT 'pending',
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
    account_type VARCHAR(50) NOT NULL,
    parent_account_id UUID REFERENCES chart_of_accounts(id),
    level INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN DEFAULT true,
    is_system_account BOOLEAN DEFAULT false,
    balance_type VARCHAR(20) NOT NULL,
    normal_balance VARCHAR(20) NOT NULL,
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
    status VARCHAR(20) NOT NULL DEFAULT 'draft',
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

CREATE TABLE IF NOT EXISTS journal_entry_items (
    LIKE journal_entry_lines INCLUDING ALL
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
    status VARCHAR(20) NOT NULL DEFAULT 'active',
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
    status VARCHAR(20) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(branch_id, reconciliation_date)
);

CREATE TABLE IF NOT EXISTS daily_reconciliation (
    LIKE reconciliation_records INCLUDING ALL
);

CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name VARCHAR(100) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL,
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

CREATE TABLE IF NOT EXISTS financial_audit_trail (
    LIKE audit_log INCLUDING ALL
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
    status VARCHAR(20) DEFAULT 'pending',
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
    deposit_method VARCHAR(20) DEFAULT 'cash',
    reference_number VARCHAR(100),
    bank_name VARCHAR(100),
    notes TEXT,
    status VARCHAR(20) DEFAULT 'pending',
    verified_by UUID,
    verified_at TIMESTAMP WITH TIME ZONE,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 12: SETTINGS TABLE
-- =============================================

CREATE TABLE IF NOT EXISTS tax_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    name_ar VARCHAR(100),
    rate DECIMAL(5,2) NOT NULL DEFAULT 0,
    is_default BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    is_inclusive BOOLEAN DEFAULT false,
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
    default_print_format VARCHAR(20) DEFAULT 'normal',
    logo_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SECTION 13: INITIAL DATA
-- =============================================

INSERT INTO price_types (name_en, name_ar, code, description) VALUES
    ('Retail Price', 'سعر التجزئة', 'retail', 'سعر البيع للمحل'),
    ('Wholesale Price', 'سعر الجملة', 'wholesale', 'سعر البيع للجملة'),
    ('Customer Price', 'سعر العميل', 'customer', 'سعر البيع للعميل'),
    ('Offer Price', 'سعر العرض', 'offer', 'سعر العرض الترويجي');


INSERT INTO store_types (name_en, name_ar, description) VALUES
    ('Retail Store', 'متجر تجزئة', 'متجر بيع بالتجزئة');

INSERT INTO stores (name_en, name_ar, is_default) VALUES
    ('Main Store', 'المتجر الرئيسي', true);

INSERT INTO payment_methods (name, name_ar, code, type) VALUES
    ('Cash', 'كاش', 'CASH', 'cash_like'),
    ('Card', 'بطاقة', 'VISA', 'bank'),
    ('Bank Transfer', 'تحويل بنكي', 'TRANSFER', 'bank'),
    ('Mobile Wallet', 'محفظة محمولة', 'WALLET', 'bank');


INSERT INTO expense_types (name_en, name_ar, code, description) VALUES
    ('Rent', 'إيجار', 'RENT', 'Monthly rent payment'),
    ('Utilities', 'مرافق', 'UTILITIES', 'Electricity, water, internet'),
    ('Salaries', 'رواتب', 'SALARIES', 'Employee salaries'),
    ('Supplies', 'مستلزمات', 'SUPPLIES', 'Office supplies'),
    ('Maintenance', 'صيانة', 'MAINTENANCE', 'Equipment and facility maintenance'),
    ('Marketing', 'تسويق', 'MARKETING', 'Advertising and marketing'),
    ('Transportation', 'نقل', 'TRANSPORT', 'Transportation and delivery'),
    ('Miscellaneous', 'متنوع', 'MISC', 'Other miscellaneous expenses');


INSERT INTO fiscal_years (year, start_date, end_date, is_active) VALUES
    (2026, '2026-01-01', '2026-12-31', true);


INSERT INTO currencies (code, name, symbol, is_default, exchange_rate) VALUES
    ('NAD', 'Namibian Dollar', 'N$', true, 1.000000),
    ('USD', 'US Dollar', '$', false, 0.054000),
    ('ZAR', 'South African Rand', 'R', false, 1.000000);


INSERT INTO company_settings (company_name, receipt_footer) VALUES
    ('My Company', 'Thank you for your business!');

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
-- SECTION 15: GRANTS
-- =============================================

GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO authenticated, anon, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO authenticated, anon, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, anon, service_role;

-- =============================================
-- SECTION 16: FUNCTION TO SETUP ADMIN USER
-- =============================================

CREATE OR REPLACE FUNCTION create_admin_user_role(
    p_user_id UUID,
    p_name TEXT,
    p_phone TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_role_id UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_user_id) THEN
        RAISE WARNING 'User already has a role assigned';
        RETURN NULL;
    END IF;

    INSERT INTO user_roles (id, user_id, name, phone, role, is_active, store_id)
    VALUES (
        gen_random_uuid(),
        p_user_id,
        p_name,
        p_phone,
        'super_admin',
        true,
        (SELECT id FROM stores WHERE is_default = true LIMIT 1)
    )
    RETURNING id INTO v_role_id;

    RETURN v_role_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =============================================
-- SECTION 17: SCHEMA CACHE REFRESH
-- =============================================

NOTIFY pgrst, 'reload schema';

-- =============================================
-- COMPLETION MESSAGE
-- =============================================

SELECT 'Complete ERP Database Schema v2.1.0 (Import-Compatible) created successfully!' AS status;