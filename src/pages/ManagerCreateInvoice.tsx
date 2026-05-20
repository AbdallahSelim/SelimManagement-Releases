import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, nowISO } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';
import { 
  ShoppingCart, Plus, Trash2, Save, Search, Loader2, 
  User, Calendar, CreditCard, DollarSign, Package,
  X, CheckCircle, AlertCircle, Building2
} from 'lucide-react';

interface Product {
  id: string;
  name: string;
  name_ar?: string;
  barcode?: string;
  store_price: number;
  wholesale_price?: number;
  stock_quantity?: number;
  category?: string;
}

interface Customer {
  id: string;
  name: string;
  name_ar?: string;
  phone?: string;
  customer_type?: string;
}

interface SaleItem {
  product_id: string;
  product_name: string;
  barcode: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

interface Sale {
  items: SaleItem[];
  customer_id?: string;
  customer_name?: string;
  payment_method: string;
  sale_type: string;
  discount_type?: string;
  discount_value?: number;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  notes?: string;
}

export default function ManagerCreateInvoice() {
  const { userProfile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  
  // Products
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [showProductSearch, setShowProductSearch] = useState(false);
  
  // Customers
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerSearch, setShowCustomerSearch] = useState(false);
  
  // Sale data
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [saleType, setSaleType] = useState('cash');
  const [discountType, setDiscountType] = useState('percentage');
  const [discountValue, setDiscountValue] = useState(0);
  const [notes, setNotes] = useState('');
  
  // Store
  const [stores, setStores] = useState<{id: string; name_en: string}[]>([]);
  const [selectedStore, setSelectedStore] = useState('');
  
  // Payment methods
  const [paymentMethods, setPaymentMethods] = useState<{id: string, name: string, type: string}[]>([]);
  
  // Success/Error
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Check if user is manager/admin
  const isManager = userProfile?.role === 'manager' || userProfile?.role === 'admin' || userProfile?.is_super_admin === true;

  useEffect(() => {
    if (!isManager) {
      setErrorMessage('You do not have permission to create invoices. This feature is for managers only.');
    }
  }, [isManager]);

  // Fetch stores
  useEffect(() => {
    const fetchStores = async () => {
      const data = await db.stores.filter(item => item.is_active === true).toArray();
      setStores(data.map(s => ({ id: s.id, name_en: s.name_en })));
      if (data && data.length > 0) {
        setSelectedStore(data[0].id);
      }
    };
    fetchStores();
  }, []);

  // Fetch payment methods
  useEffect(() => {
    const fetchPaymentMethods = async () => {
      let data = await db.payment_methods.filter(item => item.is_active === true).toArray();
      data.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      if (data && data.length > 0) {
        setPaymentMethods(data.map(pm => ({ id: pm.id, name: pm.name, type: (pm as any).type || 'cash_like' })));
        const cashMethod = data.find((m: any) => m.name.toLowerCase() === 'cash');
        setPaymentMethod(cashMethod ? cashMethod.name : data[0].name);
      }
    };
    fetchPaymentMethods();
  }, []);

  // Fetch products
  const fetchProducts = async (search: string) => {
    try {
      let data = await db.products.filter(item => item.is_active === true).toArray();
      data.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

      if (search) {
        const s = search.toLowerCase();
        data = data.filter(p => (p.name || '').toLowerCase().includes(s) || (p.barcode || '').toLowerCase().includes(s));
      }

      data = data.slice(0, 20);

      // Fetch per-store stock quantities
      let stockMap: Record<string, number> = {};
      if (selectedStore) {
        const stocks = await db.product_stock.where({ store_id: selectedStore }).toArray();

        if (stocks) {
          stocks.forEach(s => { stockMap[s.product_id] = s.stock_quantity; });
        }
      }

      const productsWithStock = (data || []).map(p => ({
        id: p.id,
        name: p.name,
        name_ar: p.name_ar,
        barcode: p.barcode,
        store_price: p.store_price,
        wholesale_price: p.wholesale_price,
        category: p.category,
        stock_quantity: stockMap[p.id] ?? p.stock_quantity ?? 0,
      }));

      setProducts(productsWithStock);
    } catch (err) {
      console.error('Error fetching products:', err);
    }
  };

  // Fetch customers
  const fetchCustomers = async (search: string) => {
    try {
      let data = await db.customers.filter(item => item.is_active === true).toArray();
      data.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

      if (search) {
        const s = search.toLowerCase();
        data = data.filter(c => (c.name || '').toLowerCase().includes(s) || (c.phone || '').toLowerCase().includes(s));
      }

      data = data.slice(0, 20);
      setCustomers(data || []);
    } catch (err) {
      console.error('Error fetching customers:', err);
    }
  };

  // Initialize product search
  useEffect(() => {
    if (showProductSearch) {
      fetchProducts(productSearch);
    }
  }, [showProductSearch, productSearch, selectedStore]);

  // Initialize customer search
  useEffect(() => {
    if (showCustomerSearch) {
      fetchCustomers(customerSearch);
    }
  }, [showCustomerSearch, customerSearch]);

  // Calculate totals
  const calculateTotals = () => {
    const subtotal = saleItems.reduce((sum, item) => sum + item.total_price, 0);
    let discountAmount = 0;
    
    if (discountType === 'percentage') {
      discountAmount = subtotal * (discountValue / 100);
    } else {
      discountAmount = discountValue;
    }
    
    const total = subtotal - discountAmount;
    
    return { subtotal, discountAmount, total };
  };

  const { subtotal, discountAmount, total } = calculateTotals();

  // Add product to sale
  const addProduct = (product: Product) => {
    const stockQty = product.stock_quantity || 0;
    if (stockQty <= 0) {
      setErrorMessage(`${product.name} is out of stock at this store`);
      return;
    }

    const existingIndex = saleItems.findIndex(item => item.product_id === product.id);
    
    if (existingIndex >= 0) {
      const currentQty = saleItems[existingIndex].quantity;
      if (currentQty + 1 > stockQty) {
        setErrorMessage(`Only ${stockQty} items available in stock for ${product.name}`);
        return;
      }
      // Update quantity
      const updated = [...saleItems];
      updated[existingIndex].quantity += 1;
      updated[existingIndex].total_price = updated[existingIndex].quantity * updated[existingIndex].unit_price;
      setSaleItems(updated);
    } else {
      // Add new item
      const newItem: SaleItem = {
        product_id: product.id,
        product_name: product.name,
        barcode: product.barcode || '',
        quantity: 1,
        unit_price: product.store_price || 0,
        total_price: product.store_price || 0
      };
      setSaleItems([...saleItems, newItem]);
    }
    
    setShowProductSearch(false);
    setProductSearch('');
    setSelectedProduct(null);
    setErrorMessage('');
  };

  // Remove product from sale
  const removeProduct = (index: number) => {
    const updated = [...saleItems];
    updated.splice(index, 1);
    setSaleItems(updated);
  };

  // Update item quantity
  const updateQuantity = (index: number, quantity: number) => {
    if (quantity < 1) return;

    // Check stock for this product
    const product = products.find(p => p.id === saleItems[index].product_id);
    const stockQty = product?.stock_quantity ?? 0;
    if (quantity > stockQty) {
      setErrorMessage(`Only ${stockQty} items available in stock for ${saleItems[index].product_name}`);
      return;
    }
    
    const updated = [...saleItems];
    updated[index].quantity = quantity;
    updated[index].total_price = quantity * updated[index].unit_price;
    setSaleItems(updated);
    setErrorMessage('');
  };

  // Update item price
  const updatePrice = (index: number, price: number) => {
    const updated = [...saleItems];
    updated[index].unit_price = price;
    updated[index].total_price = price * updated[index].quantity;
    setSaleItems(updated);
  };

  // Select customer
  const selectCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setShowCustomerSearch(false);
    setCustomerSearch('');
  };

  // Ensure stock is updated after sale
  const ensureStockUpdated = async (storeId: string, items: SaleItem[], invoiceRef: string) => {
    for (const item of items) {
      try {
        const stockData = await db.product_stock
          .where({ product_id: item.product_id, store_id: storeId } as any)
          .first();

        const currentQty = (stockData as any)?.stock_quantity ?? 0;
        const newQty = Math.max(0, currentQty - item.quantity);

        if (stockData) {
          await db.product_stock.update((stockData as any).id, { stock_quantity: newQty, sync_status: 'pending_update', updated_at: nowISO() } as any);
          await syncQueue.enqueue('product_stock', 'UPDATE', (stockData as any).id, { stock_quantity: newQty }, { id: (stockData as any).id });
        } else {
          await db.product_stock.add({
            ...createBaseEntity(),
            product_id: item.product_id,
            store_id: storeId,
            stock_quantity: newQty,
          } as any);
        }

        const productData = await db.products.get(item.product_id);
        const currentProductQty = (productData as any)?.stock_quantity ?? 0;
        await db.products.update(item.product_id, { stock_quantity: Math.max(0, currentProductQty - item.quantity), sync_status: 'pending_update', updated_at: nowISO() } as any);
        await syncQueue.enqueue('products', 'UPDATE', item.product_id, { stock_quantity: Math.max(0, currentProductQty - item.quantity) }, { id: item.product_id });

        await db.stock_transactions.add({
          ...createBaseEntity(),
          product_id: item.product_id,
          store_id: storeId,
          transaction_type: 'sale',
          quantity: -item.quantity,
          previous_quantity: currentQty,
          new_quantity: newQty,
          unit_cost: item.unit_price || 0,
          total_cost: item.quantity * item.unit_price,
          reference_number: invoiceRef,
          supplier_name: '',
          notes: `Sale deduction - ${invoiceRef}`,
          created_by: null,
        } as any);
      } catch (err: any) {
        console.error(`Failed to update stock for ${item.product_name}:`, err);
      }
    }
  };

  // Generate invoice number
  const generateInvoiceNumber = async () => {
    const date = new Date();
    const dateStr = date.toISOString().split('T')[0].replace(/-/g, '');
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `INV-${dateStr}-${random}`;
  };

  // Save sale
  const saveSale = async () => {
    if (saleItems.length === 0) {
      setErrorMessage('Please add at least one product');
      return;
    }

    setProcessing(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const invoiceNumber = await generateInvoiceNumber();

      // Create sale record locally
      const saleEntity = {
        ...createBaseEntity(),
        invoice_number: invoiceNumber,
        sale_type: saleType,
        customer_id: selectedCustomer?.id || null,
        customer_name: selectedCustomer?.name || 'Manager Sale',
        total_amount: total,
        paid_amount: saleType === 'cash' ? total : 0,
        remaining_amount: saleType === 'cash' ? 0 : total,
        down_payment: saleType === 'installment' ? 0 : total,
        status: saleType === 'cash' ? 'completed' : 'pending',
        store_id: selectedStore,
        created_by: userProfile?.id || null,
        employee_id: null,
        payment_method: paymentMethod,
        notes: notes || '',
        returned: false,
        discount_amount: discountAmount,
        discount_type: discountType,
        subtotal: subtotal,
      };
      const saleId = await db.sales.add(saleEntity as any);

      // Create sale items
      const saleItemEntities = saleItems.map(item => ({
        ...createBaseEntity(),
        sale_id: saleId as unknown as string,
        product_id: item.product_id,
        product_name: item.product_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total_price: item.total_price,
        store_id: selectedStore,
      }));
      await db.sale_items.bulkAdd(saleItemEntities as any);

      // If installment, create installment record
      if (saleType === 'installment' && selectedCustomer) {
        const remaining = total;
        const monthlyAmt = remaining / 1;
        const dueDate = new Date();
        dueDate.setMonth(dueDate.getMonth() + 1);
        await db.installments.add({
          ...createBaseEntity(),
          sale_id: saleId as unknown as string,
          customer_id: selectedCustomer.id,
          customer_name: selectedCustomer.name,
          total_amount: total,
          paid_amount: 0,
          remaining_amount: remaining,
          installment_amount: monthlyAmt,
          number_of_months: 1,
          months_paid: 0,
          down_payment: 0,
          due_day: dueDate.getDate(),
          start_date: new Date().toISOString(),
          end_date: dueDate.toISOString(),
          next_due_date: dueDate.toISOString(),
          last_payment_date: new Date().toISOString(),
          status: 'pending',
          store_id: selectedStore,
          created_by: userProfile?.id || null,
        } as any);
      }

      // Deduct stock after sale
      await ensureStockUpdated(selectedStore, saleItems, `Manager Invoice ${saleId}`);

      setSuccessMessage(`Invoice created successfully!`);
      
      // Reset form
      setSaleItems([]);
      setSelectedCustomer(null);
      setDiscountValue(0);
      setNotes('');
      
    } catch (err: any) {
      console.error('Error saving sale:', err);
      setErrorMessage(err.message || 'Failed to save invoice');
    } finally {
      setProcessing(false);
    }
  };

  // Format currency
  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  if (!isManager) {
    return (
      <div className="p-6">
        <div className="glass rounded-xl p-12 text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
          <h3 className="text-lg font-semibold text-gray-900">Access Denied</h3>
          <p className="text-gray-500 mt-2">{errorMessage}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <ShoppingCart className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Manager Create Invoice</h1>
            <p className="text-sm text-gray-500">Create sales invoice directly (Manager Only)</p>
          </div>
        </div>
      </div>

      {/* Success/Error Messages */}
      {successMessage && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-xl flex items-center gap-2">
          <CheckCircle className="w-5 h-5" />
          {successMessage}
        </div>
      )}

      {errorMessage && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl flex items-center gap-2">
          <AlertCircle className="w-5 h-5" />
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Product Selection */}
        <div className="lg:col-span-2 space-y-4">
          {/* Add Product */}
          <div className="glass rounded-xl p-4">
            <div className="flex items-center gap-4 mb-4">
              <Package className="w-5 h-5 text-gray-400" />
              <h3 className="font-semibold text-gray-900">Add Products</h3>
            </div>
            
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search products by name or barcode..."
                value={productSearch}
                onChange={(e) => {
                  setProductSearch(e.target.value);
                  setShowProductSearch(true);
                }}
                onFocus={() => setShowProductSearch(true)}
                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg"
              />
              
              {/* Product Search Results */}
              {showProductSearch && products.length > 0 && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                  {products.map(product => (
                    <button
                      key={product.id}
                      onClick={() => addProduct(product)}
                      className="w-full px-4 py-2 text-left hover:bg-gray-50 flex items-center justify-between"
                    >
                      <div>
                        <p className="font-medium text-gray-900">{product.name}</p>
                        <p className="text-sm text-gray-500">{product.barcode || 'No barcode'}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-green-600">{formatCurrency(product.store_price)}</p>
                        <p className="text-xs text-gray-500">{product.category}</p>
                        <p className={`text-xs ${(product.stock_quantity || 0) > 0 ? 'text-green-600' : 'text-red-500'}`}>
                          Stock: {product.stock_quantity ?? 0}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sale Items Table */}
          <div className="glass rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Product</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Price</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600">Qty</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600">Total</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {saleItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                        No products added yet
                      </td>
                    </tr>
                  ) : (
                    saleItems.map((item, index) => (
                      <tr key={index} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div>
                            <p className="font-medium text-gray-900">{item.product_name}</p>
                            <p className="text-xs text-gray-500">{item.barcode}</p>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            value={item.unit_price}
                            onChange={(e) => updatePrice(index, parseFloat(e.target.value) || 0)}
                            className="w-24 px-2 py-1 border border-gray-200 rounded text-right"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            value={item.quantity}
                            onChange={(e) => updateQuantity(index, parseInt(e.target.value) || 1)}
                            min="1"
                            className="w-16 px-2 py-1 border border-gray-200 rounded text-center"
                          />
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-gray-900">
                          {formatCurrency(item.total_price)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => removeProduct(index)}
                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right: Summary and Details */}
        <div className="space-y-4">
          {/* Store Selection */}
          <div className="glass rounded-xl p-4">
            <div className="flex items-center gap-3 mb-3">
              <Building2 className="w-5 h-5 text-gray-400" />
              <h3 className="font-semibold text-gray-900">Store</h3>
            </div>
            <select
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg"
            >
              {stores.map(store => (
                <option key={store.id} value={store.id}>{store.name_en}</option>
              ))}
            </select>
          </div>

          {/* Customer Selection */}
          <div className="glass rounded-xl p-4">
            <div className="flex items-center gap-3 mb-3">
              <User className="w-5 h-5 text-gray-400" />
              <h3 className="font-semibold text-gray-900">Customer (Optional)</h3>
            </div>
            <div className="relative">
              <input
                type="text"
                placeholder="Search customers..."
                value={customerSearch}
                onChange={(e) => {
                  setCustomerSearch(e.target.value);
                  setShowCustomerSearch(true);
                }}
                onFocus={() => setShowCustomerSearch(true)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg"
              />
              
              {showCustomerSearch && customers.length > 0 && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-40 overflow-y-auto">
                  {customers.map(customer => (
                    <button
                      key={customer.id}
                      onClick={() => selectCustomer(customer)}
                      className="w-full px-4 py-2 text-left hover:bg-gray-50"
                    >
                      <p className="font-medium text-gray-900">{customer.name}</p>
                      <p className="text-xs text-gray-500">{customer.phone || 'No phone'}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
            
            {selectedCustomer && (
              <div className="mt-3 p-2 bg-blue-50 rounded-lg flex items-center justify-between">
                <div>
                  <p className="font-medium text-blue-900">{selectedCustomer.name}</p>
                  <p className="text-xs text-blue-600">{selectedCustomer.phone || 'No phone'}</p>
                </div>
                <button
                  onClick={() => setSelectedCustomer(null)}
                  className="p-1 text-blue-600 hover:bg-blue-100 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Sale Type & Payment */}
          <div className="glass rounded-xl p-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm text-gray-600 mb-1">Sale Type</label>
                <select
                  value={saleType}
                  onChange={(e) => setSaleType(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                >
                  <option value="cash">Cash</option>
                  <option value="installment">Installment</option>
                  <option value="wholesale">Wholesale</option>
                </select>
              </div>
              <div>
                <label className="block text-sm text-gray-600 mb-1">Payment</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                >
                  {paymentMethods.length > 0 ? (
                    paymentMethods.map(pm => (
                      <option key={pm.id} value={pm.name}>{pm.name}</option>
                    ))
                  ) : (
                    <>
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="transfer">Transfer</option>
                    </>
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Discount */}
          <div className="glass rounded-xl p-4">
            <h3 className="font-semibold text-gray-900 mb-3">Discount</h3>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value)}
                className="px-3 py-2 border border-gray-200 rounded-lg"
              >
                <option value="percentage">Percentage %</option>
                <option value="fixed">Fixed Amount</option>
              </select>
              <input
                type="number"
                value={discountValue}
                onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                min="0"
                className="px-3 py-2 border border-gray-200 rounded-lg"
                placeholder="Value"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="glass rounded-xl p-4">
            <h3 className="font-semibold text-gray-900 mb-3">Notes</h3>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg"
              rows={2}
              placeholder="Optional notes..."
            />
          </div>

          {/* Summary */}
          <div className="glass rounded-xl p-4">
            <h3 className="font-semibold text-gray-900 mb-3">Summary</h3>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Subtotal</span>
                <span className="font-medium text-gray-900">{formatCurrency(subtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Discount</span>
                  <span className="font-medium text-red-600">-{formatCurrency(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-lg font-bold pt-2 border-t">
                <span className="text-gray-900">Total</span>
                <span className="text-green-600">{formatCurrency(total)}</span>
              </div>
            </div>
          </div>

          {/* Save Button */}
          <button
            onClick={saveSale}
            disabled={processing || saleItems.length === 0}
            className="w-full flex items-center justify-center gap-2 bg-primary-600 text-white py-3 rounded-xl font-semibold hover:bg-primary-700 disabled:opacity-50"
          >
            {processing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Save className="w-5 h-5" />
            )}
            {processing ? 'Creating Invoice...' : 'Create Invoice'}
          </button>
        </div>
      </div>
    </div>
  );
}