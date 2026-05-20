import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';

async function dbAdd(table: string, data: any) {
  const entity = { ...createBaseEntity(), ...data, sync_status: 'pending_create' as const };
  await db.table(table).add(entity);
  await syncQueue.enqueue(table, 'create', entity.id, entity);
  return entity.id;
}

async function dbUpdate(table: string, id: string, data: any) {
  const existing = await db.table(table).get(id);
  if (!existing) { console.warn(`dbUpdate: ${table}/${id} not found`); return; }
  const updated = markUpdated(existing);
  await db.table(table).update(id, { ...data, sync_status: 'pending_update' as const, version: updated.version, updated_at: updated.updated_at });
  await syncQueue.enqueue(table, 'update', id, { ...existing, ...data });
}

async function dbSoftDelete(table: string, id: string) {
  const existing = await db.table(table).get(id);
  if (!existing) return;
  const deleted = markDeleted(existing);
  await db.table(table).update(id, { deleted_at: deleted.deleted_at, sync_status: 'pending_delete' as const, version: deleted.version, updated_at: deleted.updated_at });
  await syncQueue.enqueue(table, 'delete', id, { id });
}
import {
  Search, Plus, Trash2, Edit, Loader2, AlertTriangle,
  Users, Package, CreditCard, Calendar, FileText, Send,
  X, Check, ShoppingCart, ArrowRight, DollarSign, Truck,
  Eye, MoreVertical, ChevronDown, ChevronUp
} from 'lucide-react';

interface CartItem {
  id: string;
  product_id: string;
  product_name: string;
  product_sku: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

interface PurchaseOrder {
  id: string;
  order_number: string;
  supplier_id: string;
  supplier_name: string;
  store_id: string;
  store_name: string;
  order_date: string;
  expected_date: string;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  payment_type: 'cash' | 'credit' | 'partial';
  payment_status: 'unpaid' | 'partial' | 'paid' | 'overdue';
  status: 'draft' | 'sent' | 'partially_received' | 'received' | 'cancelled';
  item_count: number;
  total_quantity: number;
  created_at: string;
}

interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  email: string;
  phone: string;
}

interface Product {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  store_price: number;
  unit_price: number;
  purchase_price: number;
  stock_quantity: number;
}

interface Store {
  id: string;
  name_en: string;
}

export default function Purchases() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Cart state
  const [showCart, setShowCart] = useState(false);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [selectedStore, setSelectedStore] = useState<Store | null>(null);
  const [orderDate, setOrderDate] = useState(new Date().toISOString().split('T')[0]);
  const [expectedDate, setExpectedDate] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [paymentType, setPaymentType] = useState<'cash' | 'credit' | 'partial'>('credit');
  const [notes, setNotes] = useState('');

  // Product selection
  const [showProductSelect, setShowProductSelect] = useState(false);
  const [productSearch, setProductSearch] = useState('');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');

  // View/Edit modal
  const [viewingOrder, setViewingOrder] = useState<PurchaseOrder | null>(null);
  const [orderItems, setOrderItems] = useState<CartItem[]>([]);

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  const fetchOrders = async () => {
    try {
      setLoading(true);

      // Fetch all orders
      let ordersData = await db.purchase_orders
        .filter((o: any) => !o.deleted_at)
        .reverse()
        .sortBy('created_at') as any;
      ordersData = ordersData.reverse();

      // Store scoping for non-admin users
      if (!isAdmin && userProfile?.store_id) {
        ordersData = ordersData.filter((o: any) => o.store_id === userProfile.store_id);
      }

      // Get supplier IDs and order IDs
      const supplierIds = [...new Set(ordersData?.map((o: any) => o.supplier_id) || [])];
      const orderIds = ordersData?.map((o: any) => o.id) || [];

      // Fetch suppliers
      let suppliersData: any[] = [];
      if (supplierIds.length > 0) {
        suppliersData = await db.suppliers
          .where('id')
          .anyOf(supplierIds)
          .toArray() as any;
      }

      const supplierMap: Record<string, string> = {};
      suppliersData?.forEach((s: any) => { supplierMap[s.id] = s.name; });

      // Fetch order items for item counts
      let itemsData: any[] = [];
      if (orderIds.length > 0) {
        itemsData = await db.purchase_order_items
          .where('purchase_order_id')
          .anyOf(orderIds)
          .toArray() as any;
      }

      // Calculate item counts per order
      const orderItemCounts: Record<string, { count: number; qty: number }> = {};
      itemsData?.forEach((item: any) => {
        if (!orderItemCounts[item.purchase_order_id]) {
          orderItemCounts[item.purchase_order_id] = { count: 0, qty: 0 };
        }
        orderItemCounts[item.purchase_order_id].count += 1;
        orderItemCounts[item.purchase_order_id].qty += item.quantity;
      });

      const ordersWithMeta = ordersData?.map((order: any) => ({
        ...order,
        supplier_name: supplierMap[order.supplier_id] || order.supplier_name || 'Unknown',
        item_count: orderItemCounts[order.id]?.count || 0,
        total_quantity: orderItemCounts[order.id]?.qty || 0
      })) || [];

      setOrders(ordersWithMeta);
    } catch (err) {
      console.error('Error fetching orders:', err);
      setError('Failed to load purchase invoices');
    } finally {
      setLoading(false);
    }
  };

  const fetchSuppliers = async () => {
    try {
      const data = await db.suppliers.orderBy('name').toArray() as any;
      setSuppliers(data || []);
    } catch (err) {
      console.error('Error fetching suppliers:', err);
    }
  };

  const fetchProducts = async () => {
    try {
      console.log('Fetching products...');
      const allProducts = await db.products.orderBy('name').toArray() as any[];

      console.log('Products fetched:', allProducts.length, 'items');

      if (allProducts.length === 0) {
        console.log('No products found in database');
        setProducts([]);
        return;
      }

      // Transform data to match our interface
      const productsWithPrice = allProducts.map(p => ({
        id: p.id,
        name: p.name || 'Unknown',
        sku: p.barcode || '',
        barcode: p.barcode || '',
        store_price: p.store_price || 0,
        unit_price: p.purchase_price || p.store_price || 0,
        purchase_price: p.purchase_price || 0,
        stock_quantity: p.stock_quantity || 0
      }));

      console.log('Products transformed:', productsWithPrice.length, 'items');
      setProducts(productsWithPrice);
    } catch (err) {
      console.error('Error fetching products:', err);
      setProducts([]);
    }
  };

  const fetchStores = async () => {
    try {
      const data = await db.stores.orderBy('name_en').toArray() as any;
      setStores(data || []);
    } catch (err) {
      console.error('Error fetching stores:', err);
    }
  };

  const fetchOrderItems = async (orderId: string) => {
    try {
      const data = await db.purchase_order_items
        .where('purchase_order_id')
        .equals(orderId)
        .toArray() as any[];

      setOrderItems(data?.map(item => ({
        id: item.id,
        product_id: item.product_id,
        product_name: item.product_name,
        product_sku: item.product_sku,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total_price: item.total_price
      })) || []);
    } catch (err) {
      console.error('Error fetching order items:', err);
    }
  };

  useEffect(() => {
    fetchOrders();
    fetchSuppliers();
    fetchProducts();
    fetchStores();
  }, []);

  const addToCart = (product: Product) => {
    const existingItem = cartItems.find(item => item.product_id === product.id);

    // Get purchase price (not store price which is for sales)
    const bestPrice = product.purchase_price || product.unit_price || product.store_price || 0;

    if (existingItem) {
      setCartItems(items =>
        items.map(item =>
          item.product_id === product.id
            ? {
                ...item,
                quantity: item.quantity + 1,
                total_price: (item.quantity + 1) * item.unit_price
              }
            : item
        )
      );
    } else {
      const newItem: CartItem = {
        id: Date.now().toString(),
        product_id: product.id,
        product_name: product.name,
        product_sku: product.sku || '',
        quantity: 1,
        unit_price: bestPrice,
        total_price: bestPrice
      };
      setCartItems([...cartItems, newItem]);
    }
  };

  const updateCartItemQuantity = (id: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(id);
      return;
    }
    setCartItems(items =>
      items.map(item =>
        item.id === id
          ? { ...item, quantity, total_price: quantity * item.unit_price }
          : item
      )
    );
  };

  const removeFromCart = (id: string) => {
    setCartItems(items => items.filter(item => item.id !== id));
  };

  const clearCart = () => {
    setCartItems([]);
    setSelectedSupplier(null);
    setSelectedStore(null);
    setOrderDate(new Date().toISOString().split('T')[0]);
    setExpectedDate('');
    setDiscountAmount(0);
    setPaymentType('credit');
    setNotes('');
  };

  const subtotal = cartItems.reduce((sum, item) => sum + item.total_price, 0);
  const totalAmount = subtotal - discountAmount;

  const generateOrderNumber = async () => {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const prefix = `PO${day}${month}${year}`;

    const allOrders = await db.purchase_orders.toArray() as any[];
    const matchingOrders = allOrders
      .filter((o: any) => o.order_number?.startsWith(prefix))
      .sort((a: any, b: any) => (b.order_number || '').localeCompare(a.order_number || ''));
    const data = matchingOrders.slice(0, 1);

    let sequence = 1;
    if (data && data.length > 0) {
      const lastNumber = data[0].order_number;
      const lastSeq = parseInt(lastNumber.replace(prefix, ''), 10);
      if (!isNaN(lastSeq)) {
        sequence = lastSeq + 1;
      }
    }

    return `${prefix}${String(sequence).padStart(4, '0')}`;
  };

  const createPurchaseOrder = async () => {
    if (!selectedSupplier || cartItems.length === 0) {
      alert('Please select a supplier and add items to cart');
      return;
    }

    try {
      // Generate order number with format PODDMMYYYYXXXX
      const orderNumber = await generateOrderNumber();
      const orderId = crypto.randomUUID();

      // Create purchase order
      const order = {
        id: orderId,
        order_number: orderNumber,
        supplier_id: selectedSupplier.id,
        store_id: selectedStore?.id,
        order_date: orderDate,
        expected_date: expectedDate || null,
        subtotal: subtotal,
        discount_amount: discountAmount,
        total_amount: totalAmount,
        paid_amount: paymentType === 'cash' ? totalAmount : 0,
        payment_type: paymentType,
        payment_status: paymentType === 'cash' ? 'paid' : 'unpaid',
        status: 'draft',
        notes: notes,
        created_by: null
      };
      await dbAdd('purchase_orders', order);

      // Create order items
      const orderItemsToInsert = cartItems.map(item => ({
        id: crypto.randomUUID(),
        purchase_order_id: orderId,
        product_id: item.product_id,
        product_name: item.product_name,
        product_sku: item.product_sku,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total_price: item.total_price
      }));

      for (const item of orderItemsToInsert) {
        await dbAdd('purchase_order_items', item);
      }

      // Clear cart and refresh orders
      clearCart();
      setShowCart(false);
      fetchOrders();
      alert('Purchase invoice created successfully!');
    } catch (err) {
      console.error('Error creating purchase order:', err);
      alert('Failed to create purchase invoice');
    }
  };

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    try {
      await dbUpdate('purchase_orders', orderId, { status: newStatus });
      fetchOrders();
    } catch (err) {
      console.error('Error updating order status:', err);
    }
  };

  const exportToWarehouse = async (orderId: string) => {
    try {
      // Create delivery record
      const deliveryNumber = `DEL-${Date.now()}`;
      const order = orders.find(o => o.id === orderId);
      const deliveryId = crypto.randomUUID();

      const delivery = {
        id: deliveryId,
        delivery_number: deliveryNumber,
        purchase_order_id: orderId,
        store_id: order?.store_id,
        supplier_id: order?.supplier_id,
        status: 'sent_to_warehouse'
      };
      await dbAdd('purchase_deliveries', delivery);

      // Create delivery items from order items
      const items = orderItems.length > 0 ? orderItems : cartItems;

      const deliveryItems = items.map(item => ({
        id: crypto.randomUUID(),
        delivery_id: deliveryId,
        purchase_order_item_id: item.id,
        product_id: item.product_id,
        product_name: item.product_name,
        expected_quantity: item.quantity,
        received_quantity: 0
      }));

      for (const item of deliveryItems) {
        await dbAdd('purchase_delivery_items', item);
      }

      // Create notification for warehouse
      await dbAdd('purchase_notifications', {
        id: crypto.randomUUID(),
        notification_type: 'delivery_pending',
        title: 'New Delivery Pending',
        message: `Purchase order ${order?.order_number} has been exported for delivery`,
        reference_id: deliveryId,
        reference_type: 'delivery',
        recipient_store_id: order?.store_id
      });

      // Update order status to sent
      await updateOrderStatus(orderId, 'sent');

      alert('Exported to warehouse successfully! Warehouse staff will be notified.');
    } catch (err) {
      console.error('Error exporting to warehouse:', err);
      alert('Failed to export to warehouse');
    }
  };

  const handleViewOrder = async (order: PurchaseOrder) => {
    setViewingOrder(order);
    await fetchOrderItems(order.id);
  };

  const filteredOrders = orders.filter(order => {
    const matchesSearch =
      order.order_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const cartItemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-96">
          <Loader2 className="w-12 h-12 animate-spin text-indigo-600" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="glass p-3 rounded-xl">
            <ShoppingCart className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Purchase Invoices</h1>
            <p className="text-sm text-gray-500">Manage purchase invoices from suppliers</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowCart(true)}
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-all"
          >
            <Plus className="w-4 h-4" />
            New Purchase Invoice
            {cartItemCount > 0 && (
              <span className="bg-white text-primary-600 rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold">
                {cartItemCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <div className="glass rounded-xl p-4">
          <p className="text-2xl font-bold text-slate-900">{orders.length}</p>
          <p className="text-sm text-slate-500">Total Orders</p>
        </div>
        <div className="glass rounded-xl p-4">
          <p className="text-2xl font-bold text-amber-600">
            {formatCurrency(orders.filter(o => o.status === 'draft' || o.status === 'sent').reduce((sum, o) => sum + o.total_amount, 0))}
          </p>
          <p className="text-sm text-slate-500">Pending</p>
        </div>
        <div className="glass rounded-xl p-4">
          <p className="text-2xl font-bold text-emerald-600">
            {formatCurrency(orders.filter(o => o.payment_status === 'unpaid' || o.payment_status === 'partial').reduce((sum, o) => sum + (o.total_amount - o.paid_amount), 0))}
          </p>
          <p className="text-sm text-slate-500">Outstanding</p>
        </div>
        <div className="glass rounded-xl p-4">
          <p className="text-2xl font-bold text-blue-600">
            {formatCurrency(orders.reduce((sum, o) => sum + o.total_amount, 0))}
          </p>
          <p className="text-sm text-slate-500">Total Value</p>
        </div>
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-4 h-4 text-gray-500" />
            <input
              type="text"
              placeholder="Search by order number or supplier..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="flex-1 px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
          >
            <option value="all">All Status</option>
            <option value="draft">Draft</option>
            <option value="sent">Sent</option>
            <option value="partially_received">Partially Received</option>
            <option value="received">Received</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Orders Table */}
      <div className="glass rounded-2xl border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Invoice #</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Supplier</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Items</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Total</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Payment</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Date</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                    No purchase orders found
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4">
                      <p className="font-mono font-medium text-gray-900">{order.order_number}</p>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-slate-400" />
                        <span className="font-medium text-gray-900">{order.supplier_name || 'Unknown'}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-sm text-gray-900">{order.item_count} items</p>
                      <p className="text-xs text-slate-500">Qty: {order.total_quantity}</p>
                    </td>
                    <td className="px-6 py-4">
                      <p className="font-semibold text-gray-900">{formatCurrency(order.total_amount)}</p>
                      {order.discount_amount > 0 && (
                        <p className="text-xs text-emerald-600">- {formatCurrency(order.discount_amount)}</p>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${
                        order.payment_type === 'cash' ? 'bg-emerald-100 text-emerald-800' :
                        order.payment_type === 'partial' ? 'bg-amber-100 text-amber-800' :
                        'bg-slate-100 text-slate-800'
                      }`}>
                        {order.payment_type}
                      </span>
                      <p className="text-xs text-slate-500 mt-1">
                        {order.payment_status === 'paid' ? 'Paid' : `Due: ${formatCurrency(order.total_amount - order.paid_amount)}`}
                      </p>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${
                        order.status === 'draft' ? 'bg-slate-100 text-slate-800' :
                        order.status === 'sent' ? 'bg-blue-100 text-blue-800' :
                        order.status === 'partially_received' ? 'bg-amber-100 text-amber-800' :
                        order.status === 'received' ? 'bg-emerald-100 text-emerald-800' :
                        'bg-red-100 text-red-800'
                      }`}>
                        {order.status?.replace('_', ' ') || 'unknown'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {new Date(order.order_date).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center gap-1 justify-end">
                        <button
                          onClick={() => handleViewOrder(order)}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"
                          title="View"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {order.status === 'draft' && (
                          <>
                            <button
                              onClick={() => exportToWarehouse(order.id)}
                              className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg"
                              title="Export to Warehouse"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => updateOrderStatus(order.id, 'cancelled')}
                              className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                              title="Cancel"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cart Modal */}
      {showCart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-6xl max-h-[95vh] overflow-y-auto bg-white rounded-2xl shadow-xl m-4">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">New Purchase Invoice</h2>
              <button onClick={() => setShowCart(false)} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left: Order Details & Items */}
                <div className="lg:col-span-2 space-y-6">
                  {/* Order Details */}
                  <div className="glass rounded-xl p-4">
                    <h3 className="font-semibold text-gray-900 mb-4">Order Details</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Supplier *</label>
                        <select
                          value={selectedSupplier?.id || ''}
                          onChange={(e) => {
                            const supplier = suppliers.find(s => s.id === e.target.value);
                            setSelectedSupplier(supplier || null);
                          }}
                          className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                        >
                          <option value="">Select Supplier</option>
                          {suppliers.map(s => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Store (Destination)</label>
                        <select
                          value={selectedStore?.id || ''}
                          onChange={(e) => {
                            const store = stores.find(s => s.id === e.target.value);
                            setSelectedStore(store || null);
                          }}
                          className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                        >
                          <option value="">Select Store</option>
                          {stores.map(s => (
                            <option key={s.id} value={s.id}>{s.name_en}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Order Date</label>
                        <input
                          type="date"
                          value={orderDate}
                          onChange={(e) => setOrderDate(e.target.value)}
                          className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Expected Date</label>
                        <input
                          type="date"
                          value={expectedDate}
                          onChange={(e) => setExpectedDate(e.target.value)}
                          className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Payment Type</label>
                        <select
                          value={paymentType}
                          onChange={(e) => setPaymentType(e.target.value as any)}
                          className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                        >
                          <option value="credit">Credit (Later)</option>
                          <option value="cash">Cash (Pay Now)</option>
                          <option value="partial">Partial Payment</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
                        <textarea
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          rows={2}
                          className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                          placeholder="Additional notes..."
                        />
                      </div>
                    </div>
                  </div>

                  {/* Cart Items */}
                  <div className="glass rounded-xl p-4">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-semibold text-gray-900">Order Items</h3>
                      <button
                        onClick={() => setShowProductSelect(true)}
                        className="flex items-center gap-2 px-3 py-1.5 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700"
                      >
                        <Plus className="w-4 h-4" />
                        Add Product
                      </button>
                    </div>

                    {cartItems.length === 0 ? (
                      <div className="text-center py-8 text-gray-500">
                        <Package className="w-12 h-12 mx-auto mb-2 text-slate-300" />
                        <p>No items in cart</p>
                        <p className="text-sm">Click "Add Product" to add items</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {cartItems.map(item => (
                          <div key={item.id} className="flex items-center gap-4 p-3 bg-slate-50 rounded-lg">
                            <div className="flex-1">
                              <p className="font-medium text-gray-900">{item.product_name}</p>
                              <p className="text-xs text-slate-500">SKU: {item.product_sku}</p>
                              <p className="text-sm text-gray-600">{formatCurrency(item.unit_price)} each</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => updateCartItemQuantity(item.id, item.quantity - 1)}
                                className="w-8 h-8 bg-white border rounded-lg hover:bg-slate-100"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                value={item.quantity}
                                onChange={(e) => updateCartItemQuantity(item.id, parseInt(e.target.value) || 1)}
                                className="w-16 px-2 py-1 border text-center rounded"
                              />
                              <button
                                onClick={() => updateCartItemQuantity(item.id, item.quantity + 1)}
                                className="w-8 h-8 bg-white border rounded-lg hover:bg-slate-100"
                              >
                                +
                              </button>
                            </div>
                            <div className="text-right w-28">
                              <p className="font-semibold">{formatCurrency(item.total_price)}</p>
                            </div>
                            <button
                              onClick={() => removeFromCart(item.id)}
                              className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Summary */}
                <div className="space-y-6">
                  <div className="glass rounded-xl p-4 sticky top-24">
                    <h3 className="font-semibold text-gray-900 mb-4">Order Summary</h3>

                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-500">Subtotal</span>
                        <span className="font-medium">{formatCurrency(subtotal)}</span>
                      </div>
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-gray-500">Discount</span>
                        <input
                          type="number"
                          value={discountAmount}
                          onChange={(e) => setDiscountAmount(parseFloat(e.target.value) || 0)}
                          className="w-24 px-2 py-1 border text-right rounded"
                          min="0"
                          step="0.01"
                        />
                      </div>
                      <div className="border-t pt-3 flex justify-between">
                        <span className="font-semibold text-gray-900">Total</span>
                        <span className="font-bold text-lg text-primary-600">{formatCurrency(totalAmount)}</span>
                      </div>
                      <div className="pt-3">
                        <p className="text-xs text-slate-500">
                          Payment: {paymentType === 'cash' ? 'Pay now - ' + formatCurrency(totalAmount) : paymentType === 'credit' ? 'Pay later' : 'Credit payment'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 space-y-3">
                      <button
                        onClick={createPurchaseOrder}
                        disabled={!selectedSupplier || cartItems.length === 0}
                        className="w-full py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Create Invoice
                      </button>
                      <button
                        onClick={clearCart}
                        className="w-full py-2 border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        Clear Cart
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Product Selection Modal */}
      {showProductSelect && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-4xl max-h-[80vh] overflow-y-auto bg-white rounded-2xl shadow-xl m-4">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">Select Product</h2>
              <button onClick={() => setShowProductSelect(false)} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              <div className="mb-4">
                <input
                  type="text"
                  placeholder="Search by name, SKU, or barcode..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-96 overflow-y-auto">
                {products.length === 0 ? (
                  <div className="col-span-2 text-center py-8 text-gray-500">
                    No products found. Please add products first.
                  </div>
                ) : (
                  <div className="col-span-2">
                    <div className="text-xs text-gray-400 mb-2">
                      Showing {products.filter(p => {
                        if (!productSearch) return true;
                        const s = productSearch.toLowerCase();
                        const nameMatch = p.name?.toLowerCase().includes(s) ?? false;
                        const skuMatch = p.sku?.toLowerCase().includes(s) ?? false;
                        const barcodeMatch = p.barcode?.toLowerCase().includes(s) ?? false;
                        return nameMatch || skuMatch || barcodeMatch;
                      }).length} of {products.length} products
                    </div>
                    {products
                      .filter(p => {
                        if (!productSearch) return true;
                        const s = productSearch.toLowerCase();
                        const nameMatch = p.name?.toLowerCase().includes(s) ?? false;
                        const skuMatch = p.sku?.toLowerCase().includes(s) ?? false;
                        const barcodeMatch = p.barcode?.toLowerCase().includes(s) ?? false;
                        return nameMatch || skuMatch || barcodeMatch;
                      })
                      .map(product => {
                        const bestPrice = product.purchase_price || product.unit_price || product.store_price || 0;
                        return (
                          <div
                            key={product.id}
                            onClick={() => {
                              addToCart(product);
                              setShowProductSelect(false);
                              setProductSearch('');
                            }}
                            className="p-4 border border-slate-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 cursor-pointer transition-all"
                          >
                            <p className="font-medium text-gray-900">{product.name}</p>
                            <div className="flex gap-4 text-xs text-slate-500">
                              <span>SKU: {product.sku || '-'}</span>
                              <span>Barcode: {product.barcode || '-'}</span>
                            </div>
                            <div className="flex justify-between items-center mt-2">
                              <p className="text-sm text-gray-600">Purchase: {formatCurrency(bestPrice)}</p>
                              <p className="text-xs text-slate-500">Stock: {product.stock_quantity || 0}</p>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* View Order Modal */}
      {viewingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-xl m-4">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Order {viewingOrder.order_number}</h2>
                <p className="text-sm text-slate-500">
                  {new Date(viewingOrder.order_date).toLocaleDateString()} - {viewingOrder.supplier_name}
                </p>
              </div>
              <button onClick={() => setViewingOrder(null)} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                <div className="glass rounded-lg p-3">
                  <p className="text-xs text-slate-500">Status</p>
                  <p className="font-semibold capitalize">{viewingOrder.status?.replace('_', ' ') || 'unknown'}</p>
                </div>
                <div className="glass rounded-lg p-3">
                  <p className="text-xs text-slate-500">Payment</p>
                  <p className="font-semibold capitalize">{viewingOrder.payment_type}</p>
                </div>
                <div className="glass rounded-lg p-3">
                  <p className="text-xs text-slate-500">Total</p>
                  <p className="font-semibold">{formatCurrency(viewingOrder.total_amount)}</p>
                </div>
                <div className="glass rounded-lg p-3">
                  <p className="text-xs text-slate-500">Due</p>
                  <p className="font-semibold text-amber-600">
                    {formatCurrency(viewingOrder.total_amount - viewingOrder.paid_amount)}
                  </p>
                </div>
              </div>

              <h3 className="font-semibold text-gray-900 mb-4">Order Items</h3>
              <div className="border rounded-lg overflow-hidden">
                <table className="min-w-full">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Product</th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Qty</th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Unit Price</th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {orderItems.map(item => (
                      <tr key={item.id}>
                        <td className="px-4 py-2">
                          <p className="font-medium">{item.product_name}</p>
                          <p className="text-xs text-slate-500">{item.product_sku}</p>
                        </td>
                        <td className="px-4 py-2 text-right">{item.quantity}</td>
                        <td className="px-4 py-2 text-right">{formatCurrency(item.unit_price)}</td>
                        <td className="px-4 py-2 text-right font-semibold">{formatCurrency(item.total_price)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50">
                    <tr>
                      <td colSpan={3} className="px-4 py-2 text-right font-semibold">Subtotal</td>
                      <td className="px-4 py-2 text-right">{formatCurrency(viewingOrder.subtotal)}</td>
                    </tr>
                    {viewingOrder.discount_amount > 0 && (
                      <tr>
                        <td colSpan={3} className="px-4 py-2 text-right">Discount</td>
                        <td className="px-4 py-2 text-right text-emerald-600">-{formatCurrency(viewingOrder.discount_amount)}</td>
                      </tr>
                    )}
                    <tr className="font-bold">
                      <td colSpan={3} className="px-4 py-2 text-right">Total</td>
                      <td className="px-4 py-2 text-right text-primary-600">{formatCurrency(viewingOrder.total_amount)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {viewingOrder.status === 'draft' && (
                <div className="mt-6 flex gap-3">
                  <button
                    onClick={() => {
                      exportToWarehouse(viewingOrder.id);
                      setViewingOrder(null);
                    }}
                    className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                  >
                    <Send className="w-4 h-4" />
                    Export to Warehouse
                  </button>
                  <button
                    onClick={() => {
                      updateOrderStatus(viewingOrder.id, 'cancelled');
                      setViewingOrder(null);
                    }}
                    className="px-4 py-2 border border-red-300 text-red-600 rounded-lg hover:bg-red-50"
                  >
                    Cancel Order
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}