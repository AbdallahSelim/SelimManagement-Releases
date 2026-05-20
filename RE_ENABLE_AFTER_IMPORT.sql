-- =============================================
-- RE-ENABLE CONSTRAINTS AND RLS AFTER IMPORT
-- Run this AFTER importing old database backup
-- =============================================

-- =============================================
-- 1. RE-ENABLE ALL RLS
-- =============================================

ALTER TABLE currencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_surplus ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiscal_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_cash ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_delivery_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE installment_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_handovers ENABLE ROW LEVEL SECURITY;

-- =============================================
-- 2. RE-CREATE FOREIGN KEY CONSTRAINTS
-- =============================================

-- Products -> Categories
ALTER TABLE products ADD CONSTRAINT products_category_id_fkey
    FOREIGN KEY (category_id) REFERENCES categories(id);

-- Customers -> Stores
ALTER TABLE customers ADD CONSTRAINT customers_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);

-- Suppliers -> Stores
ALTER TABLE suppliers ADD CONSTRAINT suppliers_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);

-- Sales -> Stores
ALTER TABLE sales ADD CONSTRAINT sales_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);

-- Sales -> Customers
ALTER TABLE sales ADD CONSTRAINT sales_customer_id_fkey
    FOREIGN KEY (customer_id) REFERENCES customers(id);

-- Sale Items -> Sales
ALTER TABLE sale_items ADD CONSTRAINT sale_items_sale_id_fkey
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE;

-- Sale Items -> Products
ALTER TABLE sale_items ADD CONSTRAINT sale_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id);

-- Product Stock -> Products
ALTER TABLE product_stock ADD CONSTRAINT product_stock_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

-- Product Stock -> Stores
ALTER TABLE product_stock ADD CONSTRAINT product_stock_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE;

-- Stock Transactions -> Products
ALTER TABLE stock_transactions ADD CONSTRAINT stock_transactions_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id);

-- Stock Transactions -> Stores
ALTER TABLE stock_transactions ADD CONSTRAINT stock_transactions_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);

-- Stock Count Sessions -> Stores
ALTER TABLE stock_count_sessions ADD CONSTRAINT stock_count_sessions_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);

-- Stock Count Entries -> Sessions
ALTER TABLE stock_count_entries ADD CONSTRAINT stock_count_entries_session_id_fkey
    FOREIGN KEY (session_id) REFERENCES stock_count_sessions(id) ON DELETE CASCADE;

-- Stock Count Entries -> Products
ALTER TABLE stock_count_entries ADD CONSTRAINT stock_count_entries_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id);

-- Order Requests -> Stores
ALTER TABLE order_requests ADD CONSTRAINT order_requests_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);

-- Order Request Items -> Order Requests
ALTER TABLE order_request_items ADD CONSTRAINT order_request_items_order_request_id_fkey
    FOREIGN KEY (order_request_id) REFERENCES order_requests(id) ON DELETE CASCADE;

-- Order Request Items -> Products
ALTER TABLE order_request_items ADD CONSTRAINT order_request_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id);

-- Purchase Orders -> Suppliers
ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_supplier_id_fkey
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id);

-- Purchase Orders -> Stores
ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_store_id_fkey
    FOREIGN KEY (store_id) REFERENCES stores(id);

-- Purchase Order Items -> Purchase Orders
ALTER TABLE purchase_order_items ADD CONSTRAINT purchase_order_items_purchase_order_id_fkey
    FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE;

-- Purchase Order Items -> Products
ALTER TABLE purchase_order_items ADD CONSTRAINT purchase_order_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id);

-- Purchase Deliveries -> Purchase Orders
ALTER TABLE purchase_deliveries ADD CONSTRAINT purchase_deliveries_purchase_order_id_fkey
    FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id);

-- Purchase Delivery Items -> Purchase Deliveries
ALTER TABLE purchase_delivery_items ADD CONSTRAINT purchase_delivery_items_purchase_delivery_id_fkey
    FOREIGN KEY (purchase_delivery_id) REFERENCES purchase_deliveries(id) ON DELETE CASCADE;

-- Purchase Delivery Items -> Products
ALTER TABLE purchase_delivery_items ADD CONSTRAINT purchase_delivery_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES products(id);

-- =============================================
-- 3. REFRESH SCHEMA
-- =============================================

NOTIFY pgrst, 'reload schema';

SELECT 'All constraints and RLS re-enabled!' AS status;