-- 1. Create Categories Table
CREATE TABLE IF NOT EXISTS public.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Alter Products Table to include specific prices natively
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS purchase_price DECIMAL(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS store_price DECIMAL(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS field_price DECIMAL(12,2) DEFAULT 0;

-- 3. Alter Stores Table to include store types and prefixes
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS store_category VARCHAR(20) CHECK (store_category IN ('store', 'field')) DEFAULT 'store',
  ADD COLUMN IF NOT EXISTS cash_prefix VARCHAR(10),
  ADD COLUMN IF NOT EXISTS laypay_prefix VARCHAR(10);

-- Make prefixes unique across stores (filtering nulls)
CREATE UNIQUE INDEX IF NOT EXISTS stores_cash_prefix_idx ON public.stores(cash_prefix) WHERE cash_prefix IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS stores_laypay_prefix_idx ON public.stores(laypay_prefix) WHERE laypay_prefix IS NOT NULL;

-- 4. Create User Roles Table for Permissions & Store Association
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

-- 5. Set up Supabase Storage for Product Images (Replacing Cloudinary)
INSERT INTO storage.buckets (id, name, public) 
VALUES ('product-images', 'product-images', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public Access to Product Images" 
    ON storage.objects FOR SELECT 
    USING ( bucket_id = 'product-images' );

CREATE POLICY "Authenticated users can upload images" 
    ON storage.objects FOR INSERT 
    WITH CHECK ( bucket_id = 'product-images' AND auth.role() = 'authenticated' );

CREATE POLICY "Authenticated users can update images" 
    ON storage.objects FOR UPDATE 
    USING ( bucket_id = 'product-images' AND auth.role() = 'authenticated' );

-- 6. Trigger to generate Sale Invoice Number Based on Store Prefixes
CREATE OR REPLACE FUNCTION generate_sale_invoice_number_trigger()
RETURNS TRIGGER AS $$
DECLARE
    v_cash_prefix VARCHAR;
    v_laypay_prefix VARCHAR;
    v_date_str VARCHAR;
    v_seq_val INTEGER;
    v_seq_name VARCHAR;
BEGIN
    -- Get Store Prefixes
    SELECT cash_prefix, laypay_prefix INTO v_cash_prefix, v_laypay_prefix
    FROM public.stores WHERE id = NEW.store_id;

    -- Default if prefixes are not set
    v_cash_prefix := COALESCE(v_cash_prefix, 'CSH');
    v_laypay_prefix := COALESCE(v_laypay_prefix, 'LAY');

    -- Build sequence name dynamically based on store and type to avoid collision and keep counters clean
    v_seq_name := 'seq_' || REPLACE(NEW.store_id::text, '-', '_') || '_' || NEW.sale_type;
    
    -- Ensure sequence exists
    EXECUTE format('CREATE SEQUENCE IF NOT EXISTS %I', v_seq_name);
    
    -- Get next sequence value
    EXECUTE format('SELECT nextval(%L)', v_seq_name) INTO v_seq_val;

    IF NEW.sale_type = 'installment' THEN
        -- Laypay Rule: Store LAYPAY Prefix + XXXXX
        NEW.invoice_number := v_laypay_prefix || LPAD(v_seq_val::TEXT, 5, '0');
    ELSE
        -- Cash Rule: Store cash prefix + DDMMYYYY + XXXX
        v_date_str := TO_CHAR(NOW(), 'DDMMYYYY');
        NEW.invoice_number := v_cash_prefix || v_date_str || LPAD(v_seq_val::TEXT, 4, '0');
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_generate_sale_invoice ON public.sales;
CREATE TRIGGER trg_generate_sale_invoice
    BEFORE INSERT ON public.sales
    FOR EACH ROW
    WHEN (NEW.invoice_number IS NULL OR NEW.invoice_number = '')
    EXECUTE FUNCTION generate_sale_invoice_number_trigger();

-- Permissions for new tables
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Categories are viewable" ON public.categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "Categories are insertable" ON public.categories FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Categories are updatable" ON public.categories FOR UPDATE TO authenticated USING (true);

-- Create a secure function to check admin role
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $
DECLARE
  v_role VARCHAR;
BEGIN
  SELECT role INTO v_role FROM public.user_roles WHERE user_id = auth.uid();
  RETURN v_role = 'admin';
END;
$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Simplified policies to avoid infinite recursion
DROP POLICY IF EXISTS "user_roles viewable by admins or self" ON public.user_roles;
CREATE POLICY "user_roles_select" ON public.user_roles 
FOR SELECT TO authenticated 
USING (true);

CREATE POLICY "user_roles insertable by admins" ON public.user_roles 
FOR INSERT TO authenticated 
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() 
    AND role = 'admin' 
    AND is_active = true
  )
);

CREATE POLICY "user_roles updatable by admins" ON public.user_roles 
FOR UPDATE TO authenticated 
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() 
    AND role = 'admin' 
    AND is_active = true
  )
);

CREATE POLICY "user_roles deletable by admins" ON public.user_roles 
FOR DELETE TO authenticated 
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() 
    AND role = 'admin' 
    AND is_active = true
  )
);

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
