-- =============================================
-- Fix Stores Constraint & Complete Setup
-- Run this in Supabase SQL Editor
-- =============================================

-- 1. First drop the old constraint if exists
ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_store_category_check;

-- 2. Add the column if it doesn't exist
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS store_category VARCHAR(20) DEFAULT 'store';

-- 3. Update existing stores to have valid category
UPDATE public.stores SET store_category = 'store' WHERE store_category IS NULL OR store_category = '';
UPDATE public.stores SET store_category = 'store' WHERE store_category NOT IN ('store', 'warehouse', 'field');

-- 4. Add the new constraint
ALTER TABLE public.stores ADD CONSTRAINT stores_store_category_check 
CHECK (store_category IN ('store', 'warehouse', 'field'));

-- 5. Add prefix columns
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS cash_prefix VARCHAR(10);
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS laypay_prefix VARCHAR(10);

-- 6. Create Categories table
CREATE TABLE IF NOT EXISTS public.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 7. Create User Roles table
CREATE TABLE IF NOT EXISTS public.user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    store_id UUID REFERENCES public.stores(id),
    role VARCHAR(20) CHECK (role IN ('admin', 'manager', 'cashier', 'field_agent')) DEFAULT 'cashier',
    name VARCHAR(200),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id)
);

-- 8. Enable RLS
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;

-- 9. Create RLS policies (simplified to avoid recursion)
DROP POLICY IF EXISTS "user_roles_select" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_insert" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_update" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_delete" ON public.user_roles;

CREATE POLICY "user_roles_select" ON public.user_roles FOR SELECT TO authenticated USING (true);
CREATE POLICY "user_roles_insert" ON public.user_roles FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "user_roles_update" ON public.user_roles FOR UPDATE TO authenticated USING (true);
CREATE POLICY "user_roles_delete" ON public.user_roles FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "Categories are viewable" ON public.categories;
DROP POLICY IF EXISTS "Categories are insertable" ON public.categories;
DROP POLICY IF EXISTS "Categories are updatable" ON public.categories;

CREATE POLICY "Categories are viewable" ON public.categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "Categories are insertable" ON public.categories FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Categories are updatable" ON public.categories FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "Stores are viewable" ON public.stores;
DROP POLICY IF EXISTS "Stores are insertable" ON public.stores;
DROP POLICY IF EXISTS "Stores are updatable" ON public.stores;

CREATE POLICY "Stores are viewable" ON public.stores FOR SELECT TO authenticated USING (true);
CREATE POLICY "Stores are insertable" ON public.stores FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Stores are updatable" ON public.stores FOR UPDATE TO authenticated USING (true);

-- 10. Invoice Numbering Function
DROP FUNCTION IF EXISTS generate_sale_invoice_number();

CREATE OR REPLACE FUNCTION generate_sale_invoice_number()
RETURNS TRIGGER AS $$
DECLARE
    v_cash_prefix VARCHAR;
    v_laypay_prefix VARCHAR;
    v_date_str VARCHAR;
    v_seq_val INTEGER;
    v_seq_name VARCHAR;
BEGIN
    SELECT COALESCE(s.cash_prefix, 'CSH'), COALESCE(s.laypay_prefix, 'LAY')
    INTO v_cash_prefix, v_laypay_prefix
    FROM public.stores s WHERE s.id = NEW.store_id;

    v_cash_prefix := COALESCE(v_cash_prefix, 'CSH');
    v_laypay_prefix := COALESCE(v_laypay_prefix, 'LAY');

    v_seq_name := 'seq_' || REPLACE(COALESCE(NEW.store_id::text, 'default'), '-', '_') || '_' || NEW.sale_type;
    
    EXECUTE format('CREATE SEQUENCE IF NOT EXISTS %I', v_seq_name);
    EXECUTE format('SELECT nextval(%L)', v_seq_name) INTO v_seq_val;

    IF NEW.sale_type = 'installment' THEN
        NEW.invoice_number := v_laypay_prefix || LPAD(v_seq_val::TEXT, 5, '0');
    ELSE
        v_date_str := TO_CHAR(NOW(), 'DDMMYYYY');
        NEW.invoice_number := v_cash_prefix || v_date_str || LPAD(v_seq_val::TEXT, 4, '0');
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 11. Permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

SELECT 'Setup completed!' as status;
