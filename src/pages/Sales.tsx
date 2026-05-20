import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Search, Plus, Minus, Trash2, Banknote,
  Loader2, Calendar, Building2, Receipt, CheckCircle, ArrowLeft,
  X, Eye, Warehouse, DollarSign, UserPlus, Users, Printer, CreditCard, UserCheck, Download,
  ShoppingCart, Package, AlertCircle, XCircle, WifiOff
} from 'lucide-react';
import { saleRepository, productRepository, customerRepository, installmentRepository, useDatabase } from '../db';
import { getNextInvoiceNumber } from '../db/services/invoiceNumber';
import { db } from '../db/database';

interface PaymentMethodOption {
  id: string;
  name: string;
  type: 'cash_like' | 'bank';
}

interface Product {
  id: string;
  name: string;
  name_ar: string;
  category: string;
  barcode: string;
  purchase_price: number;
  sale_price: number;
  store_price: number;
  field_price: number;
  is_on_sale: boolean;
  image_url: string;
  stock_quantity: number;
  min_qty_for_discount?: number;
  bulk_price?: number;
}

interface Store {
  id: string;
  name_en: string;
  store_category: string;
  cash_prefix?: string;
  laypay_prefix?: string;
}

interface CartItem {
  product: Product;
  qty: number;
  unitPrice: number;
  totalPrice: number;
  isBulkPrice?: boolean;
}

interface Customer {
  id: string;
  name: string;
  phone: string;
  national_id?: string;
  work_address?: string;
}

interface Sale {
  id: string;
  invoice_number: string;
  created_at: string;
  customer_name: string;
  sale_type: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  returned: boolean;
  status: string;
  store_name?: string;
  payment_method?: string;
}

interface SaleDetail {
  id: string;
  invoice_number: string;
  created_at: string;
  customer_name: string;
  sale_type: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  down_payment: number;
  payment_method?: string;
  status: string;
  notes: string;
  employee_name?: string;
  items: SaleItem[];
}

interface SaleItem {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

interface StoreStock {
  store_id: string;
  store_name: string;
  stock_quantity: number;
}

type ViewMode = 'list' | 'type-select' | 'cash-form' | 'installment-form' | 'detail' | 'print';

interface PrintableInvoice {
  invoice_number: string;
  created_at: string;
  customer_name: string;
  customer_phone?: string;
  employee_name?: string;
  sale_type: string;
  total_amount: number;
  paid_amount: number;
  amount_received: number;
  remaining_amount: number;
  down_payment: number;
  payment_method?: string;
  items: { product_name: string; quantity: number; unit_price: number; total_price: number }[];
  store_name: string;
}

export default function Sales() {
  const { userProfile } = useAuth();
  const { isOnline } = useDatabase();
  const [view, setView] = useState<ViewMode>('list');
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const [employees, setEmployees] = useState<{ id: string; full_name: string; position: string }[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');

  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>([]);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('cash');

  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [filterSearch, setFilterSearch] = useState<string>('');
  const [processing, setProcessing] = useState(false);
  const [selectedStore, setSelectedStore] = useState<Store | null>(null);

  const [amountReceived, setAmountReceived] = useState('');

  const [saleType, setSaleType] = useState<'cash' | 'installment'>('cash');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newNationalId, setNewNationalId] = useState('');
  const [newWorkAddress, setNewWorkAddress] = useState('');
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [downPayment, setDownPayment] = useState('0');
  const [months, setMonths] = useState('1');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [installmentDueDate, setInstallmentDueDate] = useState(() => {
    const today = new Date();
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    return nextMonth.toISOString().split('T')[0];
  });

  const [invoicePreview, setInvoicePreview] = useState<string>('');

  const [saleDetail, setSaleDetail] = useState<SaleDetail | null>(null);
  const [detailInstallmentPayments, setDetailInstallmentPayments] = useState<any[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [printInvoice, setPrintInvoice] = useState<PrintableInvoice | null>(null);
  const [companySettings, setCompanySettings] = useState<any>(null);
  const [printFormat, setPrintFormat] = useState<'normal' | 'thermal'>('normal');

  const [showStockModal, setShowStockModal] = useState(false);
  const [stockCheckProduct, setStockCheckProduct] = useState<Product | null>(null);
  const [storeStocks, setStoreStocks] = useState<StoreStock[]>([]);
  const [loadingStock, setLoadingStock] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  const [storePrefix, setStorePrefix] = useState('');

  const fetchStores = async () => {
    try {
      const allStores = await db.table('stores').filter((item: any) => item.is_active === true).toArray();
      let mapped = allStores.map((s: any) => ({ id: s.id, name_en: s.name_en, store_category: s.store_category, cash_prefix: s.cash_prefix, laypay_prefix: s.laypay_prefix }));
      if (!isAdmin && userProfile?.store_id) {
        mapped = mapped.filter(s => s.id === userProfile.store_id);
      }
      setStores(mapped);
    } catch (err) { console.error('Error fetching stores:', err); }
  };

  const fetchPaymentMethods = async () => {
    try {
      const allMethods = await db.table('payment_methods').filter((item: any) => item.is_active === true).toArray();
      setPaymentMethods(allMethods.map((m: any) => ({ id: m.id, name: m.name, type: m.type })));
    } catch (err) { console.error('Error fetching payment methods:', err); }
  };

  const fetchEmployees = async () => {
    try {
      const allEmps = await db.table('employees').filter((item: any) => item.is_active === true).toArray();
      setEmployees(allEmps.map((e: any) => ({ id: e.id, full_name: e.full_name, position: e.position })));
    } catch (err) { console.error('Error fetching employees:', err); }
  };

  const fetchAllData = async () => {
    try {
      const [allSales, allProducts, allCustomers] = await Promise.all([
        saleRepository.findAll({ orderBy: { field: 'created_at' as any, direction: 'desc' }, limit: 500 }),
        productRepository.findActive(),
        customerRepository.findAll({ filter: { is_active: true } as any }),
      ]);

      let stockMap: Record<string, number> = {};
      if (selectedStore) {
        const stocks = await db.table('product_stock').where('store_id').equals(selectedStore.id).toArray();
        stocks.forEach((s: any) => { stockMap[s.product_id] = s.stock_quantity; });
      }

      // Store-scoping: non-admin users only see their own store's sales
      const storeFilteredSales = (!isAdmin && userProfile?.store_id)
        ? allSales.filter((s: any) => s.store_id === userProfile.store_id)
        : allSales;

      setProducts(allProducts.map(p => ({
        ...p,
        stock_quantity: stockMap[p.id] ?? p.stock_quantity ?? 0,
      })));

      setSales(storeFilteredSales.map((s: any) => ({
        id: s.id,
        invoice_number: s.invoice_number || s.id?.slice(0, 8).toUpperCase(),
        created_at: s.created_at,
        customer_name: s.customer_name || 'Cash Customer',
        sale_type: s.sale_type,
        total_amount: s.total_amount,
        paid_amount: s.paid_amount,
        remaining_amount: s.remaining_amount,
        returned: s.returned || false,
        status: s.status,
        store_name: '',
        payment_method: s.payment_method,
      })));

      setCustomers(allCustomers.map((c: any) => ({
        id: c.id, name: c.name, phone: c.phone,
        national_id: c.national_id, work_address: c.work_address,
      })));

      if (allProducts.length > 0) {
        const pref = allProducts.length > 0 ? 'STORE' : '';
        setStorePrefix(pref);
      }
    } catch (err) { console.error('Error fetching data:', err); }
    finally { setLoading(false); }
  };

  const fetchCompanySettings = async () => {
    try {
      const settingsArr = await db.table('company_settings').toArray();
      const settings = settingsArr[0];
      if (settings) {
        setCompanySettings(settings);
        setPrintFormat((settings as any).default_print_format || 'normal');
      }
    } catch (err) { console.error('Error fetching company settings:', err); }
  };

  useEffect(() => { if (view === 'print' && printInvoice) fetchCompanySettings(); }, [view, printInvoice]);

  const getStorePrefix = (type: 'cash' | 'installment') => {
    const storeId = selectedStore?.id || userProfile?.store_id || '';
    const store = stores.find(s => s.id === storeId);
    if (!store) return type === 'cash' ? 'STO' : 'LYP';
    return type === 'cash' ? (store.cash_prefix || 'STO') : (store.laypay_prefix || 'LYP');
  };

  const generateInvoicePreview = async (type: 'cash' | 'installment') => {
    const prefix = getStorePrefix(type);
    const storeId = selectedStore?.id || userProfile?.store_id || undefined;
    try {
      const num = await getNextInvoiceNumber(prefix, type, true, storeId);
      setInvoicePreview(num);
      return num;
    } catch {
      return `TEMP-${Date.now()}`;
    }
  };

  useEffect(() => {
    if (view === 'cash-form' || view === 'installment-form') {
      generateInvoicePreview(saleType);
    }
  }, [view, saleType, selectedStore]);

  useEffect(() => { fetchStores(); fetchCustomers(); fetchPaymentMethods(); fetchEmployees(); }, []);
  useEffect(() => {
    if (stores.length > 0 && !selectedStore) {
      if (userProfile?.store_id) {
        const s = stores.find(st => st.id === userProfile.store_id);
        if (s) setSelectedStore(s);
      } else {
        setSelectedStore(stores[0]);
      }
    }
  }, [stores, userProfile?.store_id]);
  useEffect(() => { fetchAllData(); }, [selectedStore, userProfile?.store_id]);

  const filteredProducts = products.filter(p =>
    p.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.name_ar?.includes(searchQuery) ||
    p.barcode?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const fetchCustomers = async () => {
    try {
      const all = await customerRepository.findAll({ filter: { is_active: true } as any });
      setCustomers(all.map((c: any) => ({ id: c.id, name: c.name, phone: c.phone, national_id: c.national_id, work_address: c.work_address })));
    } catch (err) { console.error('Error fetching customers:', err); }
  };

  const checkStockAllStores = async (product: Product) => {
    setStockCheckProduct(product);
    setShowStockModal(true);
    setLoadingStock(true);
    try {
      const stocks = await db.table('product_stock').where('product_id').equals(product.id).toArray();
      const mapped: StoreStock[] = stocks.map((s: any) => ({
        store_id: s.store_id,
        store_name: stores.find(st => st.id === s.store_id)?.name_en || 'Unknown',
        stock_quantity: s.stock_quantity || 0,
      }));
      setStoreStocks(mapped);
    } catch (err) { console.error('Error checking stock:', err); }
    finally { setLoadingStock(false); }
  };

  const filteredSales = sales.filter(sale => {
    if (filterSearch) {
      const search = filterSearch.toLowerCase();
      if (!sale.invoice_number?.toLowerCase().includes(search) && !sale.customer_name?.toLowerCase().includes(search)) return false;
    }
    if (filterStatus) {
      if (filterStatus === 'returned') { if (!sale.returned) return false; }
      else { if (sale.status !== filterStatus) return false; }
    }
    if (filterDateFrom) {
      const saleDate = new Date(sale.created_at);
      const fromDate = new Date(filterDateFrom);
      fromDate.setHours(0, 0, 0, 0);
      if (saleDate < fromDate) return false;
    }
    if (filterDateTo) {
      const saleDate = new Date(sale.created_at);
      const toDate = new Date(filterDateTo);
      toDate.setHours(23, 59, 59, 999);
      if (saleDate > toDate) return false;
    }
    return true;
  });

  const filteredCustomers = customers.filter(c => {
    if (!customerSearch) return true;
    const search = customerSearch.toLowerCase();
    return c.name?.toLowerCase().includes(search) || c.phone?.toLowerCase().includes(search) ||
      c.national_id?.toLowerCase().includes(search) || c.work_address?.toLowerCase().includes(search);
  });

  const addToCart = (product: Product, quantity: number = 1) => {
    let price = 0;
    let basePrice = 0;
    if (product.is_on_sale && product.sale_price && product.sale_price > 0) {
      basePrice = product.sale_price;
    } else if (selectedStore?.store_category === 'field') {
      basePrice = product.field_price || product.store_price || product.sale_price || 0;
    } else {
      basePrice = product.store_price || product.sale_price || 0;
    }
    const minQtyForDiscount = product.min_qty_for_discount || 1;
    let isBulkPrice = false;
    if (quantity >= minQtyForDiscount && product.bulk_price && product.bulk_price > 0) {
      price = product.bulk_price;
      isBulkPrice = true;
    } else {
      price = basePrice;
    }
    const stockQty = product.stock_quantity || 0;
    const existing = cart.find(c => c.product.id === product.id);
    if (existing) {
      const newQty = existing.qty + quantity;
      if (stockQty > 0 && newQty > stockQty) return;
      let newUnitPrice = basePrice;
      let newIsBulkPrice = false;
      if (newQty >= minQtyForDiscount && product.bulk_price && product.bulk_price > 0) {
        newUnitPrice = product.bulk_price;
        newIsBulkPrice = true;
      }
      setCart(cart.map(c => c.product.id === product.id ? {
        ...c, qty: newQty, unitPrice: newUnitPrice, totalPrice: newQty * newUnitPrice, isBulkPrice: newIsBulkPrice
      } : c));
    } else {
      if (stockQty <= 0) { setError(`${product.name} is out of stock at this store`); setTimeout(() => setError(null), 3000); return; }
      if (quantity > stockQty) { setError(`Only ${stockQty} items available in stock`); setTimeout(() => setError(null), 3000); return; }
      setCart([...cart, { product, qty: quantity, unitPrice: price, totalPrice: price * quantity, isBulkPrice }]);
    }
    setSearchQuery('');
  };

  const updateQty = (productId: string, qty: number) => {
    if (qty < 1) { setCart(cart.filter(c => c.product.id !== productId)); return; }
    const item = cart.find(c => c.product.id === productId);
    if (item) {
      const stockQty = item.product.stock_quantity || 0;
      if (stockQty > 0 && qty > stockQty) return;
      let basePrice = 0;
      if (item.product.is_on_sale && item.product.sale_price && item.product.sale_price > 0) {
        basePrice = item.product.sale_price;
      } else if (selectedStore?.store_category === 'field') {
        basePrice = item.product.field_price || item.product.store_price || item.product.sale_price || 0;
      } else {
        basePrice = item.product.store_price || item.product.sale_price || 0;
      }
      let newUnitPrice = basePrice;
      let newIsBulkPrice = false;
      const minQtyForDiscount = item.product.min_qty_for_discount || 1;
      if (qty >= minQtyForDiscount && item.product.bulk_price && item.product.bulk_price > 0) {
        newUnitPrice = item.product.bulk_price;
        newIsBulkPrice = true;
      }
      setCart(cart.map(c => c.product.id === productId ? {
        ...c, qty, unitPrice: newUnitPrice, totalPrice: qty * newUnitPrice, isBulkPrice: newIsBulkPrice
      } : c));
    }
  };

  const removeFromCart = (productId: string) => setCart(cart.filter(c => c.product.id !== productId));

  const subtotal = cart.reduce((sum, item) => sum + item.totalPrice, 0);
  const receivedAmount = parseFloat(amountReceived) || 0;
  const cashChange = Math.max(0, receivedAmount - subtotal);
  const cashRemaining = Math.max(0, subtotal - receivedAmount);
  const downPaymentAmount = parseFloat(downPayment) || 0;
  const installmentRemaining = Math.max(0, subtotal - downPaymentAmount);
  const monthlyPayment = saleType === 'installment' && parseInt(months) > 0 ? installmentRemaining / parseInt(months) : 0;

  const handleCreateSale = async () => {
    if (processingRef.current) return;
    if (cart.length === 0) { setError('Your cart is empty. Please add at least one product.'); return; }

    if (saleType === 'cash') {
      if (!amountReceived || parseFloat(amountReceived) < subtotal) {
        setError(`Insufficient payment. Total is NAD ${subtotal.toFixed(2)}, but only NAD ${parseFloat(amountReceived || '0').toFixed(2)} was entered.`);
        return;
      }
    }

    if (saleType === 'installment') {
      if (!selectedCustomer && !showNewCustomerForm) { setError('Please select an existing customer or create a new one for installment sales.'); return; }
      if (showNewCustomerForm) {
        if (!newCustomerName.trim()) { setError('Customer name is mandatory for new installment accounts.'); return; }
        if (!newCustomerPhone.trim()) { setError('Mobile number is required for follow-up on installments.'); return; }
        if (!newNationalId.trim()) { setError('National ID / ID Number is required for installment legal security.'); return; }
        if (!newWorkAddress.trim()) { setError('Home/Work address is required for installment records.'); return; }
      } else if (!selectedCustomer) { setError('Please select a customer from the list.'); return; }
      if (parseFloat(months) <= 0) { setError('Number of months must be at least 1.'); return; }
      if (parseFloat(downPayment) < 0) { setError('Down payment cannot be negative.'); return; }
      if (parseFloat(downPayment) >= subtotal) { setError('Down payment is equal to or greater than total. Please use Cash Sale instead.'); return; }
    }

    const storeId = selectedStore?.id || userProfile?.store_id || null;
    if (!storeId) {
      setError('No store selected. Please select a store before creating a sale.');
      processingRef.current = false;
      setProcessing(false);
      return;
    }

    processingRef.current = true;
    setProcessing(true);
    setError(null);

    try {
      const prefix = getStorePrefix(saleType);

      let customerId: string | null = null;
      let customerName = 'Cash Customer';
      let customerPhone = '';

      if (saleType === 'installment') {
        if (selectedCustomer) {
          customerId = selectedCustomer.id;
          customerName = selectedCustomer.name;
          customerPhone = selectedCustomer.phone || '';
        } else if (newCustomerName.trim()) {
          try {
            const newCust = await customerRepository.create({ name: newCustomerName.trim(), phone: newCustomerPhone.trim(), national_id: newNationalId.trim(), work_address: newWorkAddress.trim(), is_active: true, customer_type: 'installment' } as any);
            customerId = newCust.id;
            customerName = newCust.name;
            customerPhone = newCust.phone || newCustomerPhone.trim();
          } catch { setError('Failed to create customer'); setProcessing(false); return; }
        }
      } else if (selectedCustomer) {
        customerId = selectedCustomer.id;
        customerName = selectedCustomer.name;
        customerPhone = selectedCustomer.phone || '';
      }

      const itemsJson = cart.map(item => ({
        product_id: item.product.id,
        product_name: item.product.name,
        qty: item.qty,
        price: item.unitPrice,
        subtotal: item.totalPrice,
      }));

      const invoiceNum = await getNextInvoiceNumber(prefix, saleType, false, storeId || undefined);

      const result = await saleRepository.processCompleteSale({
        saleType: saleType,
        totalAmount: subtotal,
        downPayment: downPaymentAmount,
        amountReceived: receivedAmount || subtotal,
        customerId: customerId,
        customerName: customerName,
        storeId: storeId,
        items: itemsJson,
        paymentMethod: selectedPaymentMethod,
        createdBy: userProfile?.id || null,
        employeeId: selectedEmployeeId || null,
        dueDate: saleType === 'installment' ? installmentDueDate : undefined,
        months: saleType === 'installment' ? parseInt(months) : undefined,
        notes: notes || '',
        invoiceNumber: invoiceNum,
      });

      for (const item of cart) {
        await productRepository.deductStock(
          item.product.id,
          storeId!,
          item.qty,
          invoiceNum,
          userProfile?.id
        );
      }

      let employeeName: string | undefined;
      if (selectedEmployeeId) {
        const emp = employees.find(e => e.id === selectedEmployeeId);
        employeeName = emp?.full_name;
      }
      if (!employeeName) {
        employeeName = userProfile?.full_name || userProfile?.name || 'Cashier';
      }

      const storeName = stores.find(s => s.id === storeId)?.name_en || 'Store';
      setPrintInvoice({
        invoice_number: invoiceNum,
        created_at: new Date().toISOString(),
        customer_name: customerName,
        customer_phone: customerPhone,
        employee_name: employeeName,
        sale_type: saleType,
        total_amount: subtotal,
        paid_amount: saleType === 'cash' ? subtotal : downPaymentAmount,
        amount_received: receivedAmount || (saleType === 'cash' ? subtotal : downPaymentAmount),
        remaining_amount: saleType === 'cash' ? 0 : installmentRemaining,
        down_payment: saleType === 'installment' ? downPaymentAmount : subtotal,
        payment_method: selectedPaymentMethod || 'cash',
        items: cart.map(c => ({ product_name: c.product.name, quantity: c.qty, unit_price: c.unitPrice, total_price: c.totalPrice })),
        store_name: storeName,
      });

      const successMsg = saleType === 'cash'
        ? `Sale completed! Invoice #: ${invoiceNum}\nChange: NAD ${cashChange.toFixed(2)}`
        : `Installment sale created!\nInvoice #: ${invoiceNum}`;
      alert(successMsg + '\n\nClick OK to print the invoice.');

      setView('print');
      setCart([]);
      setAmountReceived('');
      setDownPayment('0');
      setMonths('1');
      setSelectedCustomer(null);
      setShowNewCustomerForm(false);
      setNewCustomerName('');
      setNewCustomerPhone('');
      setNewNationalId('');
      setNewWorkAddress('');
      setNotes('');
      setSelectedEmployeeId('');
      setInvoicePreview('');
      fetchAllData();
    } catch (err: any) {
      console.error('Error:', err);
      setError('Error: ' + (err.message || 'Unknown error'));
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  };

  const viewSaleDetail = async (sale: Sale) => {
    setLoadingDetail(true);
    setView('detail');
    try {
      const { sale: saleData, items: itemsData } = await saleRepository.getSaleWithItems(sale.id);

      let employeeName: string | undefined;
      if (saleData?.employee_id) {
        const empArr = await db.table('employees').where('id').equals(saleData.employee_id).toArray();
        employeeName = (empArr[0] as any)?.full_name;
      }

      setSaleDetail({
        id: saleData?.id || sale.id,
        invoice_number: saleData?.invoice_number || sale.invoice_number,
        created_at: saleData?.created_at || sale.created_at,
        customer_name: saleData?.customer_name || sale.customer_name,
        sale_type: saleData?.sale_type || sale.sale_type,
        total_amount: saleData?.total_amount || sale.total_amount,
        paid_amount: saleData?.paid_amount || sale.paid_amount,
        remaining_amount: saleData?.remaining_amount || sale.remaining_amount,
        down_payment: saleData?.down_payment || 0,
        payment_method: saleData?.payment_method || 'cash',
        status: saleData?.status || sale.status,
        notes: saleData?.notes || '',
        employee_name: employeeName,
        items: (itemsData || []).map((i: any) => ({
          id: i.id,
          product_name: i.product_name,
          quantity: i.quantity,
          unit_price: i.unit_price,
          total_price: i.total_price,
        })),
      });

      const saleTypeData = saleData?.sale_type || sale.sale_type;
      if (saleTypeData === 'installment') {
        const inst = await installmentRepository.findBySale(sale.id);
        if (inst) {
          const payments = await installmentRepository.getPayments(inst.id);
          setDetailInstallmentPayments(payments);
        } else {
          setDetailInstallmentPayments([]);
        }
      } else {
        setDetailInstallmentPayments([]);
      }
    } catch (err) { console.error('Error loading detail:', err); }
    finally { setLoadingDetail(false); }
  };

  const printInvoiceFromList = async (sale: Sale) => {
    try {
      const { sale: saleData, items: itemsData } = await saleRepository.getSaleWithItems(sale.id);
      const storeName = stores.find(s => s.id === saleData?.store_id)?.name_en || 'Store';
      const customer = saleData?.customer_id
        ? await db.table('customers').where('id').equals(saleData.customer_id).first()
        : null;
      const employee = saleData?.employee_id
        ? await db.table('employees').where('id').equals(saleData.employee_id).first()
        : null;
      setPrintInvoice({
        invoice_number: saleData?.invoice_number || sale.invoice_number,
        created_at: saleData?.created_at || sale.created_at,
        customer_name: saleData?.customer_name || 'Cash Customer',
        customer_phone: customer?.phone || '',
        employee_name: employee?.full_name || undefined,
        sale_type: saleData?.sale_type || sale.sale_type,
        total_amount: saleData?.total_amount || sale.total_amount,
        paid_amount: saleData?.paid_amount || sale.paid_amount,
        amount_received: saleData?.paid_amount || sale.paid_amount,
        remaining_amount: saleData?.remaining_amount || sale.remaining_amount,
        down_payment: saleData?.down_payment || 0,
        payment_method: saleData?.payment_method || sale.payment_method || 'cash',
        items: (itemsData || []).map((i: any) => ({ product_name: i.product_name, quantity: i.quantity, unit_price: i.unit_price, total_price: i.total_price })),
        store_name: storeName,
      });
      await fetchCompanySettings();
      setView('print');
    } catch (err) { console.error('Error loading invoice for print:', err); }
  };

  const downloadInvoicePDF = async (sale: Sale) => {
    try {
      const { sale: saleData, items: itemsData } = await saleRepository.getSaleWithItems(sale.id);
      const settingsArr = await db.table('company_settings').toArray();
      const settings = settingsArr[0] as any || {};

      const companyName = settings?.company_name || 'Selim ERP';
      const companyAddress = settings?.company_address || '';
      const companyPhone = settings?.company_phone || '';
      const companyTaxNumber = settings?.company_tax_number || '';
      const companyLogo = settings?.logo_url || '';
      const receiptFooter = settings?.receipt_footer || 'Thank you for your business!';
      const invoiceNumber = saleData?.invoice_number || sale.invoice_number || 'N/A';
      const paymentMethod = sale.payment_method || saleData?.payment_method || 'cash';
      const customer = saleData?.customer_id
        ? await db.table('customers').where('id').equals(saleData.customer_id).first()
        : null;
      const employee = saleData?.employee_id
        ? await db.table('employees').where('id').equals(saleData.employee_id).first()
        : null;

      let instPayments: any[] = [];
      if ((sale.sale_type || saleData?.sale_type) === 'installment') {
        const inst = await installmentRepository.findBySale(sale.id);
        if (inst) {
          instPayments = await installmentRepository.getPayments(inst.id);
        }
      }

      const itemsHtml = (itemsData || []).map((item: any, i: number) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${i + 1}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${item.product_name}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">NAD ${Number(item.unit_price).toFixed(2)}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">NAD ${Number(item.total_price).toFixed(2)}</td>
        </tr>
      `).join('');

      const saleTypeData = sale.sale_type || saleData?.sale_type || 'cash';
      const downPay = saleData?.down_payment || sale.down_payment || 0;
      const paidAmount = saleData?.paid_amount || sale.paid_amount || 0;

      const paymentHtml = saleTypeData === 'cash'
        ? `<div class="payment-section">
            <h3 style="font-size:14px;color:#4f46e5;margin:0 0 8px 0;border-bottom:1px solid #e5e7eb;padding-bottom:6px;">Payment Details</h3>
            <div class="payment-row"><span class="pay-label">Method</span><span class="pay-value capitalize">${paymentMethod}</span></div>
            <div class="payment-row"><span class="pay-label">Amount</span><span class="pay-value">NAD ${Number(paidAmount).toFixed(2)}</span></div>
            <div class="payment-row"><span class="pay-label">Date</span><span class="pay-value">${new Date(sale.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
          </div>`
        : `<div class="payment-section">
            <h3 style="font-size:14px;color:#4f46e5;margin:0 0 8px 0;border-bottom:1px solid #e5e7eb;padding-bottom:6px;">Payment Details</h3>
            <div class="sub-payment" style="background:#eef2ff;border-radius:6px;padding:8px;margin-bottom:8px;">
              <p style="margin:0 0 4px 0;font-size:12px;color:#4f46e5;font-weight:600;">Down Payment</p>
              <div class="payment-row"><span class="pay-label">Method</span><span class="pay-value capitalize">${paymentMethod}</span></div>
              <div class="payment-row"><span class="pay-label">Amount</span><span class="pay-value">NAD ${Number(downPay).toFixed(2)}</span></div>
              <div class="payment-row"><span class="pay-label">Date</span><span class="pay-value">${new Date(sale.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
            </div>
            ${instPayments.length > 0 ? `
            <div style="background:#faf5ff;border-radius:6px;padding:8px;margin-bottom:8px;">
              <p style="margin:0 0 4px 0;font-size:12px;color:#9333ea;font-weight:600;">Installment Payments</p>
              ${instPayments.map((p: any) => `
                <div class="payment-row" style="border-bottom:1px dashed #e9d5ff;padding:4px 0;">
                  <span class="pay-label"><span class="capitalize">${p.payment_method || 'Cash'}</span> — ${new Date(p.payment_date).toLocaleDateString()}</span>
                  <span class="pay-value">NAD ${Number(p.amount).toFixed(2)}</span>
                </div>
              `).join('')}
            </div>` : ''}
            ${(saleData?.remaining_amount || sale.remaining_amount || 0) > 0 ? `<div style="background:#fffbeb;border-radius:6px;padding:8px;">
              <div class="payment-row"><span style="font-weight:600;color:#d97706;">Remaining Balance</span><span style="font-weight:700;color:#d97706;">NAD ${Number(saleData?.remaining_amount || sale.remaining_amount).toFixed(2)}</span></div>
            </div>` : ''}
          </div>`;

      const downloadHtml = `<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="utf-8"><title>Invoice ${invoiceNumber}</title>
<style>
  @media print { @page { margin: 10mm; } body { -webkit-print-color-adjust: exact; } }
  body { font-family: 'Segoe UI', Arial, sans-serif; margin:0; padding:20px; color:#1f2937; }
  .invoice-box { max-width:800px; margin:0 auto; background:#fff; }
  .header { text-align:center; border-bottom:2px solid #4f46e5; padding-bottom:15px; margin-bottom:20px; }
  .logo { display:block; width:250px; max-width:80%; height:140px; object-fit:contain; margin:0 auto 10px auto; }
  .header h1 { margin:0; color:#4f46e5; font-size:24px; }
  .header p { margin:4px 0; color:#6b7280; font-size:13px; }
  .info-row { display:flex; justify-content:space-between; margin-bottom:20px; }
  .info-box { width:48%; }
  .info-box p { margin:3px 0; font-size:13px; }
  .info-box .label { color:#6b7280; }
  .info-box .value { font-weight:600; color:#1f2937; }
  table { width:100%; border-collapse:collapse; margin-bottom:20px; }
  th { background:#4f46e5; color:#fff; padding:10px 8px; font-size:13px; text-align:left; }
  th:first-child { text-align:center; width:40px; }
  th:nth-child(3) { text-align:center; width:60px; }
  th:nth-child(4) { text-align:right; width:100px; }
  th:nth-child(5) { text-align:right; width:120px; }
  .totals { text-align:right; margin-top:10px; }
  .totals p { margin:4px 0; font-size:14px; }
  .totals .grand { font-size:18px; font-weight:700; color:#4f46e5; }
  .payment-section { margin-top:20px; border-top:1px solid #e5e7eb; padding-top:12px; }
  .payment-row { display:flex; justify-content:space-between; align-items:center; padding:3px 0; font-size:13px; }
  .pay-label { color:#6b7280; }
  .pay-value { font-weight:600; color:#1f2937; }
  .capitalize { text-transform:capitalize; }
  .footer { text-align:center; margin-top:30px; padding-top:15px; border-top:1px solid #e5e7eb; color:#6b7280; font-size:12px; }
  .no-print { text-align:center; margin-bottom:15px; }
  .no-print button { background:#4f46e5; color:#fff; border:none; padding:10px 24px; border-radius:8px; font-size:14px; cursor:pointer; }
  .no-print button:hover { background:#4338ca; }
  @media print { .no-print { display:none; } }
</style></head>
<body>
  <div class="no-print"><button onclick="window.print()">Print Invoice</button></div>
  <div class="invoice-box">
    <div class="header">
      ${companyLogo ? `<img src="${companyLogo}" alt="Company Logo" class="logo" />` : ''}
      <h1>${companyName}</h1>
      <p>${companyAddress}</p>
      <p>Phone: ${companyPhone} ${companyTaxNumber ? '| Tax: ' + companyTaxNumber : ''}</p>
      <p style="margin-top:8px;font-size:14px;font-weight:600;">INVOICE #${invoiceNumber}</p>
    </div>
    <div class="info-row">
      <div class="info-box">
        <p class="label">Customer</p>
        <p class="value">${saleData?.customer_name || 'Cash Customer'}</p>
        ${customer?.phone ? `<p class="label">Phone: <span class="value">${customer.phone}</span></p>` : ''}
        <p class="label">Date: <span class="value">${new Date(sale.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span></p>
      </div>
    </div>
    <table>
      <thead><tr><th>#</th><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div class="totals">
      <p>Subtotal: NAD ${Number(subtotal).toFixed(2)}</p>
      <p class="grand">Total: NAD ${Number(saleData?.total_amount || sale.total_amount).toFixed(2)}</p>
    </div>
    ${paymentHtml}
    <div class="footer">
      ${employee?.full_name ? `<p>Attended by: <strong>${employee.full_name}</strong></p>` : ''}
      <p>${receiptFooter}</p>
    </div>
  </div>
</body></html>`;

      const blob = new Blob([downloadHtml], { type: 'text/html' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Invoice_${invoiceNumber}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) { console.error('Error downloading invoice:', err); }
  };

  const resetForm = () => {
    setCart([]);
    setAmountReceived('');
    setDownPayment('0');
    setMonths('1');
    setSelectedCustomer(null);
    setShowNewCustomerForm(false);
    setNewCustomerName('');
    setNewCustomerPhone('');
    setNewNationalId('');
    setNewWorkAddress('');
    setNotes('');
    setSelectedEmployeeId('');
    setInvoicePreview('');
  };

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const totalPages = Math.ceil(filteredSales.length / itemsPerPage);
  const pagedSales = filteredSales.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            {view === 'list' ? <>
              <Receipt className="w-8 h-8 text-primary-600" />
              Sales & POS
            </> : view === 'type-select' ? <>
              <ArrowLeft className="w-8 h-8 cursor-pointer text-gray-400 hover:text-gray-600" onClick={() => { setView('list'); resetForm(); }} />
              <Receipt className="w-8 h-8 text-primary-600" />
              New Sale
            </> : view === 'cash-form' ? <>
              <ArrowLeft className="w-8 h-8 cursor-pointer text-gray-400 hover:text-gray-600" onClick={() => setView('type-select')} />
              <Banknote className="w-8 h-8 text-green-600" />
              Cash Sale
            </> : view === 'installment-form' ? <>
              <ArrowLeft className="w-8 h-8 cursor-pointer text-gray-400 hover:text-gray-600" onClick={() => setView('type-select')} />
              <CreditCard className="w-8 h-8 text-purple-600" />
              Installment Sale
            </> : view === 'detail' ? <>
              <ArrowLeft className="w-8 h-8 cursor-pointer text-gray-400 hover:text-gray-600" onClick={() => { setView('list'); setSaleDetail(null); }} />
              <Eye className="w-8 h-8 text-primary-600" />
              Sale Details
            </> : <>
              <ArrowLeft className="w-8 h-8 cursor-pointer text-gray-400 hover:text-gray-600" onClick={() => { setView('list'); setPrintInvoice(null); }} />
              <Printer className="w-8 h-8 text-primary-600" />
              Invoice
            </>}
          </h1>
          <p className="text-gray-500 mt-1">
            {view === 'list' ? 'Manage all sales transactions' : ''}
          </p>
        </div>
        {view === 'list' && (
          <button onClick={() => { setView('type-select'); resetForm(); generateInvoicePreview('cash'); }}
            className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 transition-colors shadow-sm">
            <Plus className="w-4 h-4" />
            New Sale
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3">
          <XCircle className="w-5 h-5 text-red-500 mt-0.5" />
          <p className="text-red-700 text-sm flex-1">{error}</p>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
        </div>
      )}

      {!isOnline && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2">
          <WifiOff className="w-4 h-4 text-amber-600" />
          <span className="text-sm text-amber-700">You are offline. Sales will be saved locally and synced when connection is restored.</span>
        </div>
      )}

      <div style={{ display: view === 'list' ? 'block' : 'none' }}>
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50/50 space-y-3">
            <div className="flex flex-wrap gap-3">
              <div className="flex-1 min-w-[200px] relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input type="text" placeholder="Search by invoice or customer..." value={filterSearch}
                  onChange={e => setFilterSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                <option value="">All Status</option>
                <option value="completed">Completed</option>
                <option value="pending">Pending</option>
                <option value="cancelled">Cancelled</option>
                <option value="returned">Returned</option>
              </select>
              <input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              <input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              {(filterSearch || filterStatus || filterDateFrom || filterDateTo) && (
                <button onClick={() => { setFilterSearch(''); setFilterStatus(''); setFilterDateFrom(''); setFilterDateTo(''); }}
                  className="px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-xl">
                  Clear
                </button>
              )}
            </div>
            {selectedStore && (
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Building2 className="w-4 h-4" />
                Store: <span className="font-semibold text-gray-700">{selectedStore.name_en}</span>
              </div>
            )}
          </div>

          {loading ? (
            <div className="flex items-center justify-center p-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="text-left p-4 text-xs font-semibold text-gray-500 uppercase">Invoice #</th>
                    <th className="text-left p-4 text-xs font-semibold text-gray-500 uppercase">Customer</th>
                    <th className="text-left p-4 text-xs font-semibold text-gray-500 uppercase">Type</th>
                    <th className="text-right p-4 text-xs font-semibold text-gray-500 uppercase">Total</th>
                    <th className="text-right p-4 text-xs font-semibold text-gray-500 uppercase">Paid</th>
                    <th className="text-center p-4 text-xs font-semibold text-gray-500 uppercase">Status</th>
                    <th className="text-center p-4 text-xs font-semibold text-gray-500 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedSales.map((sale, index) => (
                    <tr key={sale.id} className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${index % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}`}>
                      <td className="p-4">
                        <span className="font-mono text-sm font-semibold text-primary-600">{sale.invoice_number}</span>
                        <div className="text-xs text-gray-400">{new Date(sale.created_at).toLocaleDateString()}</div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-gray-800">{sale.customer_name}</span>
                      </td>
                      <td className="p-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${sale.sale_type === 'installment' ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800'}`}>
                          {sale.sale_type === 'installment' ? 'Installment' : 'Cash'}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <span className="text-sm font-semibold text-gray-900">NAD {Number(sale.total_amount || 0).toFixed(2)}</span>
                      </td>
                      <td className="p-4 text-right">
                        <span className="text-sm text-gray-700">NAD {Number(sale.paid_amount || 0).toFixed(2)}</span>
                      </td>
                      <td className="p-4 text-center">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${sale.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : sale.status === 'pending' ? 'bg-amber-100 text-amber-800' : sale.status === 'cancelled' ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-800'}`}>
                          {sale.status}
                        </span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => viewSaleDetail(sale)} className="p-2 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors" title="View Details">
                            <Eye className="w-4 h-4" />
                          </button>
                          <button onClick={() => printInvoiceFromList(sale)} className="p-2 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors" title="Print Invoice">
                            <Printer className="w-4 h-4" />
                          </button>
                          <button onClick={() => downloadInvoicePDF(sale)} className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors" title="Download PDF">
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {pagedSales.length === 0 && (
                    <tr><td colSpan={7} className="p-12 text-center text-gray-400">No sales found</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between p-4 border-t border-slate-100">
              <span className="text-sm text-gray-500">Showing {(currentPage - 1) * itemsPerPage + 1} to {Math.min(currentPage * itemsPerPage, filteredSales.length)} of {filteredSales.length}</span>
              <div className="flex items-center gap-2">
                <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">Previous</button>
                <span className="text-sm text-gray-500">Page {currentPage} of {totalPages}</span>
                <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">Next</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: view === 'type-select' ? 'block' : 'none' }}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl mx-auto">
          <button onClick={() => { setSaleType('cash'); setView('cash-form'); generateInvoicePreview('cash'); }}
            className="p-8 bg-white rounded-2xl shadow-sm border-2 border-emerald-100 hover:border-emerald-500 hover:shadow-md transition-all text-center group">
            <Banknote className="w-16 h-16 text-emerald-500 mx-auto mb-4 group-hover:scale-110 transition-transform" />
            <h3 className="text-xl font-bold text-gray-900 mb-2">Cash Sale</h3>
            <p className="text-gray-500 text-sm">Full payment at time of purchase</p>
          </button>
          <button onClick={() => { setSaleType('installment'); setView('installment-form'); generateInvoicePreview('installment'); }}
            className="p-8 bg-white rounded-2xl shadow-sm border-2 border-purple-100 hover:border-purple-500 hover:shadow-md transition-all text-center group">
            <CreditCard className="w-16 h-16 text-purple-500 mx-auto mb-4 group-hover:scale-110 transition-transform" />
            <h3 className="text-xl font-bold text-gray-900 mb-2">Installment Sale</h3>
            <p className="text-gray-500 text-sm">Pay in monthly installments</p>
          </button>
        </div>
      </div>

      <div style={{ display: view === 'cash-form' || view === 'installment-form' ? 'block' : 'none' }}>
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mb-6">
          <div className="p-4 border-b border-slate-100">
            <h3 className="font-semibold text-gray-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-gray-500" />
              Store & Employee
            </h3>
          </div>
          <div className="p-4 flex flex-wrap gap-4 items-end">
            <div className="min-w-[200px] flex-1">
              <label className="block text-xs font-medium text-gray-500 mb-1">Store</label>
              {isAdmin ? (
                <select value={selectedStore?.id || ''} onChange={e => { const s = stores.find(st => st.id === e.target.value); if (s) setSelectedStore(s); }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                  <option value="">Select Store</option>
                  {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                </select>
              ) : (
                <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-gray-700">
                  {selectedStore?.name_en || userProfile?.store_id || 'No store assigned'}
                </div>
              )}
            </div>
            <div className="min-w-[200px] flex-1">
              <label className="block text-xs font-medium text-gray-500 mb-1">Employee</label>
              <select value={selectedEmployeeId} onChange={e => setSelectedEmployeeId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                <option value="">Select Employee (optional)</option>
                {employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}
              </select>
            </div>
            <div className="min-w-[140px]">
              <label className="block text-xs font-medium text-gray-500 mb-1">Invoice #</label>
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-primary-600 font-semibold">
                {invoicePreview || 'Generating...'}
              </div>
            </div>
          </div>
        </div>
        {(view === 'cash-form' || view === 'installment-form') && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mb-6">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-primary-600" />
                Cart ({cart.length})
              </h3>
              {cart.length > 0 && (
                <button onClick={() => setCart([])} className="text-xs text-red-500 hover:text-red-700">Clear All</button>
              )}
            </div>
            <div className="max-h-[300px] overflow-y-auto p-3 space-y-2">
              {cart.map(item => (
                <div key={item.product.id} className="flex items-center gap-2 p-2 bg-slate-50 rounded-xl">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{item.product.name}</p>
                    <p className="text-xs text-gray-400">NAD {Number(item.unitPrice).toFixed(2)} {item.isBulkPrice ? '(Bulk)' : ''}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => updateQty(item.product.id, item.qty - 1)} className="w-7 h-7 flex items-center justify-center bg-white border border-slate-200 rounded-lg hover:bg-slate-100 text-gray-600"><Minus className="w-3 h-3" /></button>
                    <span className="w-8 text-center text-sm font-semibold text-gray-800">{item.qty}</span>
                    <button onClick={() => updateQty(item.product.id, item.qty + 1)} className="w-7 h-7 flex items-center justify-center bg-white border border-slate-200 rounded-lg hover:bg-slate-100 text-gray-600"><Plus className="w-3 h-3" /></button>
                  </div>
                  <span className="text-sm font-semibold text-gray-900 w-20 text-right">NAD {Number(item.totalPrice).toFixed(2)}</span>
                  <button onClick={() => removeFromCart(item.product.id)} className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
              {cart.length === 0 && (
                <div className="p-6 text-center text-gray-400">
                  <ShoppingCart className="w-10 h-10 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">Cart is empty</p>
                  <p className="text-xs">Search and click products to add</p>
                </div>
              )}
            </div>
            {cart.length > 0 && (
              <div className="p-4 border-t border-slate-100 bg-slate-50/50">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm text-gray-600">Subtotal</span>
                  <span className="text-lg font-bold text-gray-900">NAD {subtotal.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input ref={searchInputRef} type="text" placeholder="Search products by name, barcode..." value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)} autoFocus
                    className="w-full pl-9 pr-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div className="max-h-[400px] overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3">
                  {filteredProducts.slice(0, 50).map(product => (
                    <button key={product.id} onClick={() => addToCart(product)}
                      className={`flex items-start gap-3 p-3 rounded-xl border transition-all text-left ${(product.stock_quantity || 0) <= 0 ? 'opacity-50 border-red-200 bg-red-50' : product.is_on_sale ? 'border-amber-200 bg-amber-50 hover:bg-amber-100' : 'border-slate-100 bg-white hover:bg-slate-50 hover:border-primary-200'}`}
                      disabled={(product.stock_quantity || 0) <= 0}>
                      {product.image_url ? (
                        <img src={product.image_url} alt={product.name} className="w-12 h-12 rounded-lg object-cover" />
                      ) : (
                        <div className="w-12 h-12 bg-slate-100 rounded-lg flex items-center justify-center">
                          <Package className="w-6 h-6 text-slate-400" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{product.name}</p>
                        <p className="text-xs text-gray-500 truncate">{product.name_ar}</p>
                        <div className="flex items-center justify-between mt-1">
                          <span className="text-sm font-bold text-primary-600">NAD {product.is_on_sale ? product.sale_price : (selectedStore?.store_category === 'field' ? product.field_price || product.store_price : product.store_price || product.sale_price)}</span>
                          <span className={`text-xs ${(product.stock_quantity || 0) <= 0 ? 'text-red-600' : (product.stock_quantity || 0) <= 5 ? 'text-amber-600' : 'text-gray-400'}`}>
                            Stock: {product.stock_quantity ?? 0}
                          </span>
                        </div>
                        {product.barcode && <span className="text-[10px] text-gray-400">#{product.barcode}</span>}
                      </div>
                    </button>
                  ))}
                  {filteredProducts.length === 0 && (
                    <div className="col-span-2 p-8 text-center text-gray-400">
                      <Package className="w-12 h-12 mx-auto mb-2 opacity-50" />
                      <p>No products found</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {(view === 'cash-form' || view === 'installment-form') && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 border-b border-slate-100">
                  <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-gray-500" />
                    Customer
                  </h3>
                </div>
                <div className="p-4 flex flex-wrap gap-4 items-end">
                  <div className="min-w-[250px] flex-1">
                    <label className="block text-xs font-medium text-gray-500 mb-1">Search Customer</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input type="text" placeholder="Search customer..." value={customerSearch}
                        onChange={e => setCustomerSearch(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-1 mt-2">
                      {filteredCustomers.slice(0, 5).map(c => (
                        <button key={c.id} onClick={() => { setSelectedCustomer(c); setShowNewCustomerForm(false); setCustomerSearch(c.name); }}
                          className={`w-full text-left p-2 rounded-lg text-sm transition-colors ${selectedCustomer?.id === c.id ? 'bg-primary-100 text-primary-800 border border-primary-200' : 'bg-slate-50 hover:bg-slate-100 border border-slate-100'}`}>
                          <span className="font-medium">{c.name}</span>
                          {c.phone && <span className="text-gray-400 ml-2">{c.phone}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="min-w-[200px]">
                    <button onClick={() => { setShowNewCustomerForm(!showNewCustomerForm); setSelectedCustomer(null); setCustomerSearch(''); }}
                      className="flex items-center gap-2 text-sm text-primary-600 hover:text-primary-800 mt-1">
                      <UserPlus className="w-4 h-4" /> {showNewCustomerForm ? 'Cancel' : 'New Customer'}
                    </button>
                    {selectedCustomer && (
                      <div className="p-2 bg-slate-50 rounded-xl border border-slate-200 mt-2">
                        <p className="font-medium text-sm">{selectedCustomer.name}</p>
                        <p className="text-xs text-gray-500">{selectedCustomer.phone}</p>
                      </div>
                    )}
                  </div>
                  {showNewCustomerForm && (
                    <div className="w-full flex flex-wrap gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <input type="text" placeholder="Full Name" value={newCustomerName} onChange={e => setNewCustomerName(e.target.value)}
                        className="flex-1 min-w-[140px] px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                      <input type="text" placeholder="Phone Number" value={newCustomerPhone} onChange={e => setNewCustomerPhone(e.target.value)}
                        className="flex-1 min-w-[140px] px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                      {view === 'installment-form' && (
                        <>
                          <input type="text" placeholder="National ID" value={newNationalId} onChange={e => setNewNationalId(e.target.value)}
                            className="flex-1 min-w-[140px] px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500" />
                          <input type="text" placeholder="Work Address" value={newWorkAddress} onChange={e => setNewWorkAddress(e.target.value)}
                            className="flex-1 min-w-[140px] px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500" />
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {view === 'cash-form' && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 border-b border-slate-100">
                  <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    Cash Payment
                  </h3>
                </div>
                <div className="p-4 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Payment Method</label>
                    <select value={selectedPaymentMethod} onChange={e => setSelectedPaymentMethod(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500">
                      {paymentMethods.map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Amount Received</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400 font-medium">NAD</span>
                      <input type="number" value={amountReceived} onChange={e => setAmountReceived(e.target.value)}
                        className="w-full pl-12 pr-4 py-3 border border-slate-200 rounded-xl text-lg font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                  </div>
                  {receivedAmount > 0 && receivedAmount < subtotal && (
                    <p className="text-amber-600 text-sm flex items-center gap-1">
                      <AlertCircle className="w-4 h-4" />
                      Remaining: NAD {cashRemaining.toFixed(2)}
                    </p>
                  )}
                  {receivedAmount >= subtotal && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                      <p className="text-sm text-emerald-700">Change: <span className="font-bold">NAD {cashChange.toFixed(2)}</span></p>
                    </div>
                  )}
                  {!isOnline && (
                    <p className="text-xs text-amber-600 bg-amber-50 p-2 rounded-lg">
                      <WifiOff className="w-3 h-3 inline mr-1" />Sale will be saved locally and synced when online
                    </p>
                  )}
                  <button onClick={handleCreateSale} disabled={processing || cart.length === 0 || !amountReceived || parseFloat(amountReceived) < subtotal}
                    className="w-full py-3 bg-emerald-600 text-white rounded-xl font-semibold hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2">
                    {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
                    {processing ? 'Processing...' : `Complete Sale - NAD ${subtotal.toFixed(2)}`}
                  </button>
                </div>
              </div>
            )}

            {view === 'installment-form' && cart.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 border-b border-slate-100">
                  <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-purple-600" />
                    Payment Plan
                  </h3>
                </div>
                <div className="p-4 space-y-4">

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Months</label>
                      <input type="number" value={months} onChange={e => setMonths(e.target.value)} min="1"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Down Payment</label>
                      <div className="relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">NAD</span>
                        <input type="number" value={downPayment} onChange={e => setDownPayment(e.target.value)}
                          className="w-full pl-10 pr-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">First Due Date</label>
                    <input type="date" value={installmentDueDate} onChange={e => setInstallmentDueDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500" />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Payment Method</label>
                    <select value={selectedPaymentMethod} onChange={e => setSelectedPaymentMethod(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500">
                      {paymentMethods.map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Notes</label>
                    <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Optional notes..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500" />
                  </div>

                  {downPaymentAmount > 0 && (
                    <div className="p-3 bg-purple-50 rounded-xl space-y-1">
                      <div className="flex justify-between text-sm"><span className="text-gray-600">Total</span><span className="font-semibold">NAD {subtotal.toFixed(2)}</span></div>
                      <div className="flex justify-between text-sm"><span className="text-gray-600">Down Payment</span><span className="font-semibold text-purple-600">NAD {downPaymentAmount.toFixed(2)}</span></div>
                      <div className="flex justify-between text-sm"><span className="text-gray-600">Monthly</span><span className="font-semibold">NAD {monthlyPayment.toFixed(2)}</span></div>
                      <div className="flex justify-between text-sm border-t border-purple-200 pt-1 mt-1"><span className="text-gray-600">Remaining</span><span className="font-bold text-purple-800">NAD {installmentRemaining.toFixed(2)}</span></div>
                    </div>
                  )}

                  {!isOnline && (
                    <p className="text-xs text-amber-600 bg-amber-50 p-2 rounded-lg">
                      <WifiOff className="w-3 h-3 inline mr-1" />Sale will be saved locally and synced when online
                    </p>
                  )}

                  <button onClick={handleCreateSale} disabled={processing || cart.length === 0}
                    className="w-full py-3 bg-purple-600 text-white rounded-xl font-semibold hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2">
                    {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
                    {processing ? 'Processing...' : `Create Installment Sale - NAD ${subtotal.toFixed(2)}`}
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      <div style={{ display: view === 'detail' ? 'block' : 'none' }}>
        {loadingDetail ? (
          <div className="flex items-center justify-center p-12"><Loader2 className="w-8 h-8 animate-spin text-primary-600" /></div>
        ) : saleDetail ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-6 border-b border-slate-100">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Invoice #{saleDetail.invoice_number}</h2>
                  <p className="text-gray-500 text-sm">{new Date(saleDetail.created_at).toLocaleString()}</p>
                </div>
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${saleDetail.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : saleDetail.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>{saleDetail.status}</span>
              </div>
            </div>
            <div className="p-6 grid grid-cols-2 md:grid-cols-4 gap-4 border-b border-slate-100">
              <div><p className="text-xs text-gray-500">Customer</p><p className="font-medium">{saleDetail.customer_name}</p></div>
              <div><p className="text-xs text-gray-500">Type</p><p className="font-medium capitalize">{saleDetail.sale_type}</p></div>
              <div><p className="text-xs text-gray-500">Payment</p><p className="font-medium capitalize">{saleDetail.payment_method}</p></div>
              {saleDetail.employee_name && <div><p className="text-xs text-gray-500">Employee</p><p className="font-medium">{saleDetail.employee_name}</p></div>}
            </div>
            <div className="p-6">
              <h3 className="font-semibold text-gray-900 mb-3">Items</h3>
              <table className="w-full">
                <thead><tr className="bg-slate-50"><th className="text-left p-3 text-xs font-semibold text-gray-500">Product</th><th className="text-center p-3 text-xs font-semibold text-gray-500">Qty</th><th className="text-right p-3 text-xs font-semibold text-gray-500">Price</th><th className="text-right p-3 text-xs font-semibold text-gray-500">Total</th></tr></thead>
                <tbody>
                  {saleDetail.items.map((item, i) => (
                    <tr key={item.id || i} className="border-b border-slate-100"><td className="p-3 text-sm">{item.product_name}</td><td className="p-3 text-center text-sm">{item.quantity}</td><td className="p-3 text-right text-sm">NAD {Number(item.unit_price).toFixed(2)}</td><td className="p-3 text-right text-sm font-medium">NAD {Number(item.total_price).toFixed(2)}</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 flex justify-end">
                <div className="w-64 space-y-1">
                  <div className="flex justify-between text-sm"><span className="text-gray-500">Total</span><span className="font-bold text-lg">NAD {Number(saleDetail.total_amount).toFixed(2)}</span></div>
                  {saleDetail.sale_type === 'installment' ? (
                    <>
                      <div className="flex justify-between text-sm"><span className="text-gray-500">Paid</span><span className="font-semibold text-emerald-600">NAD {Math.max(0, Number(saleDetail.paid_amount) - Number(saleDetail.down_payment)).toFixed(2)}</span></div>
                      <div className="flex justify-between text-sm"><span className="text-gray-500">Down Payment</span><span className="font-semibold">NAD {Number(saleDetail.down_payment).toFixed(2)}</span></div>
                    </>
                  ) : (
                    <div className="flex justify-between text-sm"><span className="text-gray-500">Paid</span><span className="font-semibold text-emerald-600">NAD {Number(saleDetail.paid_amount).toFixed(2)}</span></div>
                  )}
                  {saleDetail.remaining_amount > 0 && <div className="flex justify-between text-sm"><span className="text-gray-500">Remaining</span><span className="font-semibold text-amber-600">NAD {Number(saleDetail.remaining_amount).toFixed(2)}</span></div>}
                </div>
              </div>
            </div>
            {saleDetail.sale_type === 'installment' && detailInstallmentPayments.length > 0 && (
              <div className="p-6 border-t border-slate-100">
                <h3 className="font-semibold text-gray-900 mb-3">Installment Payments</h3>
                <table className="w-full">
                  <thead><tr className="bg-purple-50"><th className="text-left p-3 text-xs font-semibold text-gray-500">Date</th><th className="text-left p-3 text-xs font-semibold text-gray-500">Method</th><th className="text-right p-3 text-xs font-semibold text-gray-500">Amount</th><th className="text-left p-3 text-xs font-semibold text-gray-500">Ref</th></tr></thead>
                  <tbody>
                    {detailInstallmentPayments.map((p: any, i: number) => (
                      <tr key={p.id || i} className="border-b border-slate-100">
                        <td className="p-3 text-sm">{new Date(p.payment_date).toLocaleDateString()}</td>
                        <td className="p-3 text-sm capitalize">{p.payment_method}</td>
                        <td className="p-3 text-right text-sm font-medium">NAD {Number(p.amount).toFixed(2)}</td>
                        <td className="p-3 text-sm text-gray-500">{p.reference_number || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {saleDetail.notes && <div className="p-6 border-t border-slate-100"><p className="text-sm text-gray-500"><span className="font-medium">Notes:</span> {saleDetail.notes}</p></div>}
          </div>
        ) : null}
      </div>

      <div style={{ display: view === 'print' ? 'block' : 'none' }}>
        {printInvoice && (
          <div className={`bg-white shadow-sm border border-slate-200 overflow-hidden mx-auto ${
            printFormat === 'thermal' ? 'max-w-[320px] rounded-lg font-mono text-xs' : 'max-w-3xl rounded-2xl'
          }`} id="print-area">
            <style>{`
              @media print {
                #print-area { box-shadow: none !important; border: 0 !important; }
                .no-print { display: none !important; }
                ${printFormat === 'thermal' ? '@page { size: 80mm auto; margin: 3mm; } body { margin: 0; }' : '@page { margin: 10mm; }'}
              }
            `}</style>
            <div className={printFormat === 'thermal' ? 'p-3' : 'p-6'}>
              <div className={`text-center ${printFormat === 'thermal' ? 'border-b border-dashed border-gray-400 pb-2 mb-3' : 'border-b-2 border-indigo-600 pb-4 mb-6'}`}>
                {companySettings?.logo_url && (
                  <img
                    src={companySettings.logo_url}
                    alt="Company Logo"
                    className={`${printFormat === 'thermal' ? 'w-48 h-24' : 'w-64 h-32'} object-contain mx-auto mb-2`}
                  />
                )}
                <h1 className={`${printFormat === 'thermal' ? 'text-sm text-black' : 'text-2xl text-indigo-600'} font-bold`}>{companySettings?.company_name || 'Selim ERP'}</h1>
                <p className={printFormat === 'thermal' ? 'text-[10px] text-gray-700' : 'text-sm text-gray-500'}>{companySettings?.company_address || ''}</p>
                <p className={printFormat === 'thermal' ? 'text-[10px] text-gray-700' : 'text-sm text-gray-500'}>Phone: {companySettings?.company_phone || ''} {companySettings?.company_tax_number ? '| Tax: ' + companySettings.company_tax_number : ''}</p>
                <p className={`${printFormat === 'thermal' ? 'text-xs' : 'text-lg'} font-bold mt-2`}>INVOICE #{printInvoice.invoice_number}</p>
              </div>

              <div className={`${printFormat === 'thermal' ? 'space-y-1 mb-3' : 'flex justify-between mb-6'}`}>
                <div>
                  <p className="text-xs text-gray-500">Customer</p>
                  <p className="font-semibold">{printInvoice.customer_name}</p>
                  {printInvoice.customer_phone && <p className="text-xs text-gray-500">Phone: <span className="font-semibold text-gray-800">{printInvoice.customer_phone}</span></p>}
                  <p className="text-xs text-gray-500">Date: {new Date(printInvoice.created_at).toLocaleString()}</p>
                </div>
              </div>

              <table className={`w-full ${printFormat === 'thermal' ? 'mb-3 text-[11px]' : 'mb-6'}`}>
                <thead>
                  <tr className={printFormat === 'thermal' ? 'border-y border-dashed border-gray-400' : 'bg-indigo-600 text-white'}>
                    <th className={`${printFormat === 'thermal' ? 'py-1' : 'p-3'} text-left text-xs font-semibold`}>#</th>
                    <th className={`${printFormat === 'thermal' ? 'py-1' : 'p-3'} text-left text-xs font-semibold`}>Item</th>
                    <th className={`${printFormat === 'thermal' ? 'py-1' : 'p-3'} text-center text-xs font-semibold`}>Qty</th>
                    <th className={`${printFormat === 'thermal' ? 'py-1' : 'p-3'} text-right text-xs font-semibold`}>Price</th>
                    <th className={`${printFormat === 'thermal' ? 'py-1' : 'p-3'} text-right text-xs font-semibold`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {printInvoice.items.map((item, i) => (
                    <tr key={i} className="border-b border-gray-200">
                      <td className={`${printFormat === 'thermal' ? 'py-1' : 'p-3 text-sm'} text-center`}>{i + 1}</td>
                      <td className={printFormat === 'thermal' ? 'py-1 max-w-[100px] break-words' : 'p-3 text-sm'}>{item.product_name}</td>
                      <td className={`${printFormat === 'thermal' ? 'py-1' : 'p-3 text-sm'} text-center`}>{item.quantity}</td>
                      <td className={`${printFormat === 'thermal' ? 'py-1' : 'p-3 text-sm'} text-right`}>{Number(item.unit_price).toFixed(2)}</td>
                      <td className={`${printFormat === 'thermal' ? 'py-1' : 'p-3 text-sm'} text-right font-medium`}>{Number(item.total_price).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className={`text-right ${printFormat === 'thermal' ? 'mb-3 border-b border-dashed border-gray-400 pb-2' : 'mb-6'}`}>
                <p className={`${printFormat === 'thermal' ? 'text-sm text-black' : 'text-lg text-indigo-600'} font-bold`}>Total: NAD {Number(printInvoice.total_amount).toFixed(2)}</p>
              </div>

              <div className={printFormat === 'thermal' ? 'pt-1' : 'border-t pt-4'}>
                {printInvoice.sale_type === 'cash' ? (
                  <div>
                    <h3 className={`${printFormat === 'thermal' ? 'text-black' : 'text-indigo-600'} font-semibold mb-2`}>Payment Details</h3>
                    <div className="flex justify-between text-sm"><span className="text-gray-500">Method</span><span className="font-semibold capitalize">{printInvoice.payment_method}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-gray-500">Amount Paid</span><span className="font-semibold">NAD {Number(printInvoice.paid_amount).toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-gray-500">Amount Received</span><span className="font-semibold">NAD {Number(printInvoice.amount_received).toFixed(2)}</span></div>
                    {Number(printInvoice.amount_received) > Number(printInvoice.paid_amount) && (
                      <div className="flex justify-between text-sm"><span className="text-gray-500">Change</span><span className="font-semibold text-emerald-600">NAD {(Number(printInvoice.amount_received) - Number(printInvoice.paid_amount)).toFixed(2)}</span></div>
                    )}
                  </div>
                ) : (
                  <div>
                    <h3 className={`${printFormat === 'thermal' ? 'text-black' : 'text-indigo-600'} font-semibold mb-2`}>Installment Details</h3>
                    <div className="flex justify-between text-sm"><span className="text-gray-500">Down Payment</span><span className="font-semibold">NAD {Number(printInvoice.down_payment).toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-gray-500">Paid Amount</span><span className="font-semibold">NAD {Number(printInvoice.paid_amount).toFixed(2)}</span></div>
                    {Number(printInvoice.remaining_amount) > 0 && (
                      <div className="flex justify-between text-sm"><span className="text-gray-500">Remaining Balance</span><span className="font-semibold text-amber-600">NAD {Number(printInvoice.remaining_amount).toFixed(2)}</span></div>
                    )}
                  </div>
                )}
              </div>

              {printInvoice.employee_name && (
                <div className={`${printFormat === 'thermal' ? 'mt-3 pt-2 border-t border-dashed text-xs' : 'mt-8 pt-4 border-t text-sm'} text-center text-gray-700`}>
                  <p>Attended by: <span className="font-semibold">{printInvoice.employee_name}</span></p>
                </div>
              )}

              <div className={`${printInvoice.employee_name ? 'mt-2' : printFormat === 'thermal' ? 'mt-3 pt-2 border-t border-dashed' : 'mt-8 pt-4 border-t'} ${printFormat === 'thermal' ? 'text-xs' : 'text-sm'} text-center text-gray-500`}>
                <p>{companySettings?.receipt_footer || 'Thank you for your business!'}</p>
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t flex flex-wrap justify-center gap-3 no-print">
              <button onClick={() => setPrintFormat('normal')} className={`px-4 py-2 rounded-xl ${printFormat === 'normal' ? 'bg-primary-600 text-white' : 'bg-white border border-slate-200 text-gray-700 hover:bg-slate-100'}`}>
                Normal
              </button>
              <button onClick={() => setPrintFormat('thermal')} className={`px-4 py-2 rounded-xl ${printFormat === 'thermal' ? 'bg-primary-600 text-white' : 'bg-white border border-slate-200 text-gray-700 hover:bg-slate-100'}`}>
                Thermal
              </button>
              <button onClick={() => window.print()} className="px-6 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 flex items-center gap-2">
                <Printer className="w-4 h-4" /> Print
              </button>
              <button onClick={() => { setView('list'); setPrintInvoice(null); }} className="px-6 py-2.5 border border-slate-200 text-gray-700 rounded-xl hover:bg-slate-100">
                Back to Sales
              </button>
            </div>
          </div>
        )}
      </div>

      {showStockModal && stockCheckProduct && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowStockModal(false)}>
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                <Warehouse className="w-5 h-5 text-primary-600" />
                Stock for {stockCheckProduct.name}
              </h3>
              <button onClick={() => setShowStockModal(false)} className="p-1 text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4">
              {loadingStock ? (
                <div className="flex justify-center p-6"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>
              ) : (
                <div className="space-y-2">
                  {storeStocks.map(s => (
                    <div key={s.store_id} className="flex justify-between items-center p-3 bg-slate-50 rounded-xl">
                      <span className="text-sm font-medium text-gray-700">{s.store_name}</span>
                      <span className={`text-sm font-bold ${s.stock_quantity <= 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        {s.stock_quantity} units
                      </span>
                    </div>
                  ))}
                  {storeStocks.length === 0 && <p className="text-center text-gray-400 py-4">No stock data available</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
