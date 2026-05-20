import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';
import {
  Search, Loader2, AlertTriangle, Truck, Package, Check,
  X, Eye, AlertCircle, FileText, ArrowRight, ChevronDown, ChevronUp
} from 'lucide-react';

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

interface Delivery {
  id: string;
  delivery_number: string;
  purchase_order_id: string;
  order_number: string;
  supplier_id: string;
  supplier_name: string;
  store_id: string;
  store_name: string;
  delivery_date: string;
  received_date: string;
  received_by: string;
  status: 'pending' | 'sent_to_warehouse' | 'received' | 'partial' | 'cancelled';
  item_count: number;
  total_quantity: number;
  created_at: string;
}

interface DeliveryItem {
  id: string;
  delivery_id: string;
  purchase_order_item_id: string;
  product_id: string;
  product_name: string;
  expected_quantity: number;
  received_quantity: number;
  condition_status: 'good' | 'damaged' | 'expired' | 'shortage';
  notes: string;
}

export default function Deliveries() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewingDelivery, setViewingDelivery] = useState<Delivery | null>(null);
  const [deliveryItems, setDeliveryItems] = useState<DeliveryItem[]>([]);
  const [receivingItems, setReceivingItems] = useState<Record<string, { quantity: number; condition: string; notes: string }>>({});
  const [showReceiveModal, setShowReceiveModal] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  const formatCurrency = (amount: number) => `NAD ${(amount || 0).toFixed(2)}`;

  const fetchDeliveries = async () => {
    try {
      setLoading(true);
      let data = await db.purchase_deliveries.filter((d: any) => !d.deleted_at).toArray();
      data.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      if (!isAdmin && userProfile?.store_id) {
        data = data.filter(d => d.store_id === userProfile.store_id);
      }

      // Get related data separately
      const deliveryIds = data?.map(d => d.id) || [];
      const supplierIds = [...new Set(data?.map(d => d.supplier_id) || [])];
      const orderIds = [...new Set(data?.map(d => d.purchase_order_id).filter(Boolean) || [])];

      // Fetch suppliers
      const suppliersData = await db.suppliers.where('id').anyOf(supplierIds).toArray();

      // Fetch orders
      const ordersData = await db.purchase_orders.where('id').anyOf(orderIds).toArray();

      // Fetch delivery items to get item counts
      const deliveryItemsData = await db.purchase_delivery_items.where('delivery_id').anyOf(deliveryIds).toArray();

      const supplierMap: Record<string, string> = {};
      suppliersData?.forEach(s => { supplierMap[s.id] = s.name; });

      const orderMap: Record<string, string> = {};
      ordersData?.forEach(o => { orderMap[o.id] = o.order_number; });

      // Calculate item counts per delivery
      const deliveryItemCounts: Record<string, { count: number; qty: number }> = {};
      deliveryItemsData?.forEach(item => {
        if (!deliveryItemCounts[item.delivery_id]) {
          deliveryItemCounts[item.delivery_id] = { count: 0, qty: 0 };
        }
        deliveryItemCounts[item.delivery_id].count += 1;
        deliveryItemCounts[item.delivery_id].qty += item.received_quantity > 0 ? item.received_quantity : item.expected_quantity;
      });

      const deliveriesWithMeta = data?.map(d => ({
        ...d,
        order_number: orderMap[d.purchase_order_id] || 'N/A',
        supplier_name: supplierMap[d.supplier_id] || 'Unknown',
        store_name: '',
        item_count: deliveryItemCounts[d.id]?.count || 0,
        total_quantity: deliveryItemCounts[d.id]?.qty || 0
      })) || [];

      setDeliveries(deliveriesWithMeta);
    } catch (err) {
      console.error('Error fetching deliveries:', err);
      setError('Failed to load deliveries');
    } finally {
      setLoading(false);
    }
  };

  const fetchDeliveryItems = async (deliveryId: string) => {
    try {
      const data = await db.purchase_delivery_items.where({ delivery_id: deliveryId }).toArray();

      setDeliveryItems(data || []);

      // Initialize receiving items
      const initialReceiving: Record<string, { quantity: number; condition: string; notes: string }> = {};
      data?.forEach(item => {
        initialReceiving[item.id] = {
          quantity: item.expected_quantity,
          condition: 'good',
          notes: ''
        };
      });
      setReceivingItems(initialReceiving);
    } catch (err) {
      console.error('Error fetching delivery items:', err);
    }
  };

  useEffect(() => {
    fetchDeliveries();
  }, []);

  const handleViewDelivery = async (delivery: Delivery) => {
    setViewingDelivery(delivery);
    await fetchDeliveryItems(delivery.id);
  };

  const handleStartReceiving = (delivery: Delivery) => {
    setViewingDelivery(delivery);
    fetchDeliveryItems(delivery.id);
    setShowReceiveModal(true);
  };

  const updateReceivingItem = (itemId: string, field: 'quantity' | 'condition' | 'notes', value: string | number) => {
    setReceivingItems(prev => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        [field]: value
      }
    }));
  };

  const confirmReceiving = async () => {
    if (!viewingDelivery) return;

    try {
      // Get order items to get unit prices
      const orderItems = await db.purchase_order_items.where({ purchase_order_id: viewingDelivery.purchase_order_id }).toArray();

      const orderItemMap: Record<string, { product_id: string; unit_price: number }> = {};
      orderItems?.forEach(item => {
        orderItemMap[item.id] = { product_id: item.product_id, unit_price: item.unit_price };
      });

      const storeId = viewingDelivery.store_id;

      // Update each delivery item and record stock transactions
      for (const item of deliveryItems) {
        const receiving = receivingItems[item.id];

        // Update delivery item status
        await dbUpdate('purchase_delivery_items', item.id, {
          received_quantity: receiving.quantity,
          condition_status: receiving.condition,
          notes: receiving.notes
        });

        // Record stock transaction directly (only for good condition items)
        if (storeId && receiving.condition === 'good' && receiving.quantity > 0) {
          const orderItem = orderItemMap[item.purchase_order_item_id];
          const unitCost = orderItem?.unit_price || 0;
          const totalCost = unitCost * receiving.quantity;

          // Update products table stock_quantity directly
          try {
            const product = await db.products.get(item.product_id);
            const currentQty = product?.stock_quantity || 0;
            await dbUpdate('products', item.product_id, { stock_quantity: currentQty + receiving.quantity });

            const stock = await db.product_stock
              .where({ product_id: item.product_id, store_id: storeId })
              .first();

            if (stock) {
              await dbUpdate('product_stock', stock.id, {
                stock_quantity: (stock.stock_quantity || 0) + receiving.quantity
              });
            } else {
              await dbAdd('product_stock', {
                product_id: item.product_id,
                store_id: storeId,
                stock_quantity: receiving.quantity
              });
            }
          } catch (updateError) {
            console.log('Direct product update failed:', updateError);
          }

          // Insert into stock_transactions (this is the main record for Stock Management)
          await dbAdd('stock_transactions', {
            product_id: item.product_id,
            store_id: storeId,
            transaction_type: 'receive',
            quantity: receiving.quantity,
            unit_cost: unitCost,
            total_cost: totalCost,
            reference_number: viewingDelivery.delivery_number,
            supplier_name: viewingDelivery.supplier_name,
            notes: `Received via delivery ${viewingDelivery.delivery_number}`
          });
        }
      }

      // Update delivery status
      const allFullyReceived = deliveryItems.every(item =>
        receivingItems[item.id]?.quantity >= item.expected_quantity
      );
      const someReceived = deliveryItems.some(item =>
        receivingItems[item.id]?.quantity > 0
      );

      let newStatus: string;
      if (allFullyReceived) {
        newStatus = 'received';
      } else if (someReceived) {
        newStatus = 'partial';
      } else {
        newStatus = 'sent_to_warehouse';
      }

      await dbUpdate('purchase_deliveries', viewingDelivery.id, {
        status: newStatus,
        received_date: new Date().toISOString(),
        received_by: null // Would be current user in real app
      });

      // Update purchase order status
      if (newStatus === 'received') {
        await dbUpdate('purchase_orders', viewingDelivery.purchase_order_id, { status: 'received' });
      } else if (newStatus === 'partial') {
        await dbUpdate('purchase_orders', viewingDelivery.purchase_order_id, { status: 'partially_received' });
      }

      // Create notification for purchase team (using direct insert instead of non-existent RPC)
      await dbAdd('purchase_notifications', {
        notification_type: 'delivery_received',
        title: `Delivery ${viewingDelivery.delivery_number} Confirmed`,
        message: `Delivery has been ${newStatus === 'received' ? 'fully received' : 'partially received'}`,
        reference_id: viewingDelivery.id,
        reference_type: 'delivery'
      });

      alert('Receiving confirmed successfully!');
      setShowReceiveModal(false);
      setViewingDelivery(null);
      fetchDeliveries();
    } catch (err) {
      console.error('Error confirming receiving:', err);
      alert('Failed to confirm receiving');
    }
  };

  const toggleItemExpansion = (itemId: string) => {
    setExpandedItems(prev => ({
      ...prev,
      [itemId]: !prev[itemId]
    }));
  };

  const filteredDeliveries = deliveries.filter(delivery =>
    delivery.delivery_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
    delivery.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    delivery.order_number?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const pendingCount = deliveries.filter(d => d.status === 'pending' || d.status === 'sent_to_warehouse').length;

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
            <Truck className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Warehouse Deliveries</h1>
            <p className="text-sm text-gray-500">Receive and confirm purchase deliveries</p>
          </div>
        </div>
        {pendingCount > 0 && (
          <div className="flex items-center gap-2 px-4 py-2 bg-amber-100 text-amber-800 rounded-lg">
            <AlertCircle className="w-5 h-5" />
            <span className="font-medium">{pendingCount} pending delivery(s)</span>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-4 h-4 text-gray-500" />
            <input
              type="text"
              placeholder="Search by delivery, order or supplier..."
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
            <option value="pending">Pending</option>
            <option value="sent_to_warehouse">Sent to Warehouse</option>
            <option value="received">Received</option>
            <option value="partial">Partial</option>
          </select>
        </div>
      </div>

      {/* Deliveries List */}
      {filteredDeliveries.length === 0 ? (
        <div className="glass rounded-xl p-12 text-center">
          <Package className="w-16 h-16 mx-auto mb-4 text-slate-300" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">No Deliveries Found</h3>
          <p className="text-gray-500">There are no pending deliveries at the moment.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDeliveries.map((delivery) => (
            <div key={delivery.id} className="glass rounded-xl border border-slate-100 overflow-hidden">
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                    delivery.status === 'sent_to_warehouse' ? 'bg-blue-100' :
                    delivery.status === 'pending' ? 'bg-amber-100' :
                    'bg-emerald-100'
                  }`}>
                    <Truck className={`w-6 h-6 ${
                      delivery.status === 'sent_to_warehouse' ? 'text-blue-600' :
                      delivery.status === 'pending' ? 'text-amber-600' :
                      'text-emerald-600'
                    }`} />
                  </div>
                  <div>
                    <p className="font-mono font-semibold text-gray-900">{delivery.delivery_number}</p>
                    <p className="text-sm text-slate-500">
                      Order: {delivery.order_number} | Supplier: {delivery.supplier_name}
                    </p>
                    <p className="text-sm text-slate-500">
                      {delivery.item_count} items | Total Qty: {delivery.total_quantity}
                      {delivery.store_name && ` | Store: ${delivery.store_name}`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                    delivery.status === 'sent_to_warehouse' ? 'bg-blue-100 text-blue-800' :
                    delivery.status === 'pending' ? 'bg-amber-100 text-amber-800' :
                    delivery.status === 'received' ? 'bg-emerald-100 text-emerald-800' :
                    'bg-slate-100 text-slate-800'
                  }`}>
                    {delivery.status.replace('_', ' ')}
                  </span>
                  <button
                    onClick={() => handleViewDelivery(delivery)}
                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  {(delivery.status === 'sent_to_warehouse' || delivery.status === 'pending') && (
                    <button
                      onClick={() => handleStartReceiving(delivery)}
                      className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                    >
                      <Check className="w-4 h-4" />
                      Receive
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View Delivery Modal */}
      {viewingDelivery && !showReceiveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-xl m-4">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Delivery {viewingDelivery.delivery_number}</h2>
                <p className="text-sm text-slate-500">
                  From {viewingDelivery.supplier_name} - {new Date(viewingDelivery.delivery_date).toLocaleString()}
                </p>
              </div>
              <button onClick={() => setViewingDelivery(null)} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              <div className="mb-6">
                <h3 className="font-semibold text-gray-900 mb-4">Expected Items</h3>
                <div className="border rounded-lg overflow-hidden">
                  <table className="min-w-full">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Product</th>
                        <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Expected Qty</th>
                        <th className="px-4 py-2 text-right text-xs font-medium text-slate-500">Received</th>
                        <th className="px-4 py-2 text-left text-xs font-medium text-slate-500">Condition</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {deliveryItems.map(item => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2">
                            <p className="font-medium">{item.product_name}</p>
                          </td>
                          <td className="px-4 py-2 text-right">{item.expected_quantity}</td>
                          <td className="px-4 py-2 text-right">
                            <span className={item.received_quantity > 0 ? 'text-emerald-600 font-medium' : ''}>
                              {item.received_quantity}
                            </span>
                          </td>
                          <td className="px-4 py-2">
                            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                              item.condition_status === 'good' ? 'bg-emerald-100 text-emerald-800' :
                              item.condition_status === 'damaged' ? 'bg-red-100 text-red-800' :
                              item.condition_status === 'expired' ? 'bg-amber-100 text-amber-800' :
                              'bg-slate-100 text-slate-800'
                            }`}>
                              {item.condition_status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {(viewingDelivery.status === 'sent_to_warehouse' || viewingDelivery.status === 'pending') && (
                <button
                  onClick={() => handleStartReceiving(viewingDelivery)}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                >
                  <Check className="w-5 h-5" />
                  Start Receiving
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Receive Modal */}
      {showReceiveModal && viewingDelivery && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="relative w-full max-w-4xl max-h-[95vh] overflow-y-auto bg-white rounded-2xl shadow-xl m-4">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Confirm Receiving</h2>
                <p className="text-sm text-slate-500">
                  Delivery {viewingDelivery.delivery_number} - {deliveryItems.length} items
                </p>
              </div>
              <button onClick={() => { setShowReceiveModal(false); setViewingDelivery(null); }} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              <div className="mb-6 bg-amber-50 border border-amber-200 rounded-lg p-4">
                <p className="text-amber-800 text-sm">
                  <AlertCircle className="w-4 h-4 inline mr-2" />
                  Enter the quantity received for each item. Mark any damaged, expired, or short items.
                </p>
              </div>

              <div className="space-y-4">
                {deliveryItems.map(item => {
                  const receiving = receivingItems[item.id] || { quantity: item.expected_quantity, condition: 'good', notes: '' };
                  const isExpanded = expandedItems[item.id];

                  return (
                    <div key={item.id} className="border border-slate-200 rounded-lg overflow-hidden">
                      <div
                        className="p-4 flex items-center justify-between bg-slate-50 cursor-pointer"
                        onClick={() => toggleItemExpansion(item.id)}
                      >
                        <div>
                          <p className="font-medium text-gray-900">{item.product_name}</p>
                          <p className="text-sm text-slate-500">Expected: {item.expected_quantity}</p>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                            receiving.quantity === item.expected_quantity ? 'bg-emerald-100 text-emerald-800' :
                            receiving.quantity < item.expected_quantity ? 'bg-amber-100 text-amber-800' :
                            'bg-red-100 text-red-800'
                          }`}>
                            {receiving.quantity} / {item.expected_quantity}
                          </span>
                          {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="p-4 space-y-4 border-t">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                Received Quantity *
                              </label>
                              <input
                                type="number"
                                min="0"
                                max={item.expected_quantity * 2}
                                value={receiving.quantity}
                                onChange={(e) => updateReceivingItem(item.id, 'quantity', parseInt(e.target.value) || 0)}
                                className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                Condition
                              </label>
                              <select
                                value={receiving.condition}
                                onChange={(e) => updateReceivingItem(item.id, 'condition', e.target.value)}
                                className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                              >
                                <option value="good">Good</option>
                                <option value="damaged">Damaged</option>
                                <option value="expired">Expired</option>
                                <option value="shortage">Shortage</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                Notes
                              </label>
                              <input
                                type="text"
                                value={receiving.notes}
                                onChange={(e) => updateReceivingItem(item.id, 'notes', e.target.value)}
                                placeholder="Any notes..."
                                className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                              />
                            </div>
                          </div>

                          {receiving.quantity < item.expected_quantity && (
                            <div className="flex items-center gap-2 text-amber-600 text-sm">
                              <AlertCircle className="w-4 h-4" />
                              <span>Shortage: {item.expected_quantity - receiving.quantity} items</span>
                            </div>
                          )}

                          {receiving.condition !== 'good' && (
                            <div className="flex items-center gap-2 text-red-600 text-sm">
                              <AlertCircle className="w-4 h-4" />
                              <span>Condition: {receiving.condition}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  onClick={() => { setShowReceiveModal(false); setViewingDelivery(null); }}
                  className="flex-1 py-3 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmReceiving}
                  className="flex-1 py-3 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                >
                  Confirm Receiving
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
