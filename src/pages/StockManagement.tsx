import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { db } from '../db/database';
import { stockRepository } from '../db/repositories/StockRepository';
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
  Package, Search, Loader2, Building2, ArrowDownToLine,
  History, ChevronLeft, ChevronRight, CheckCircle, BarChart3,
  Plus, Trash2, X, RefreshCw, Zap, ArrowRightLeft, Edit3,
  AlertTriangle, Bell, Check, XCircle, Eye, EyeOff, Filter,
  ClipboardCheck, FileText, UserCheck, Download, Calendar, FileSpreadsheet
} from 'lucide-react';

interface Product {
  id: string;
  name: string;
  barcode: string;
  category: string;
  stock_quantity: number;
  purchase_price: number;
  store_price: number;
  is_active: boolean;
  min_stock_alert?: number;
}

interface Category {
  id: string;
  name: string;
}

interface Store {
  id: string;
  name_en: string;
  store_category: string;
  receive_prefix: string;
  store_price?: number;
}

interface StockTransaction {
  id: string;
  product_id: string;
  store_id: string;
  transaction_type: string;
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  unit_cost: number;
  total_cost: number;
  reference_number: string;
  supplier_name: string;
  notes: string;
  created_at: string;
  created_by: string | null;
  products?: { name: string; barcode: string };
  stores?: { name_en: string; store_price?: number };
  user_profiles?: { full_name: string; email: string };
}

interface StoreStock {
  product_id: string;
  store_id: string;
  stock_quantity: number;
  product_name?: string;
  product_category?: string;
  store_name?: string;
  min_stock_alert?: number;
}

interface BulkReceiveItem {
  id: string;
  product_id: string;
  product_name: string;
  quantity: string;
  unit_cost: string;
  is_new: boolean;
}

interface BulkReceiveRecord {
  id: string;
  receive_number: string;
  store_id: string;
  store_name?: string;
  supplier_name: string | null;
  notes: string | null;
  item_count: number;
  total_quantity: number;
  total_cost: number;
  created_at: string;
  created_by: string | null;
  user_profiles?: { full_name: string; email: string };
}

interface StockNotification {
  id: string;
  product_id: string;
  store_id: string;
  notification_type: string;
  title: string;
  message: string;
  quantity_before: number;
  quantity_after: number;
  threshold_level: number;
  is_read: boolean;
  is_resolved: boolean;
  created_at: string;
  products?: { name: string };
  stores?: { name_en: string };
}

interface StockTransfer {
  id: string;
  transfer_number: string;
  from_store_id: string;
  to_store_id: string;
  status: string;
  notes: string;
  created_at: string;
  completed_at: string | null;
  from_store?: { name_en: string };
  to_store?: { name_en: string };
  items?: TransferItem[];
  is_reviewed?: boolean;
  reviewed_at?: string;
  reviewed_by?: string;
  review_notes?: string;
}

interface TransferItem {
  id: string;
  product_id: string;
  product_name?: string;
  quantity: number;
  notes?: string;
}

interface StockAdjustment {
  id: string;
  adjustment_number: string;
  product_id: string;
  store_id: string;
  adjustment_type: string;
  quantity_before: number;
  quantity_after: number;
  adjustment_quantity: number;
  reason: string;
  reference_number: string;
  created_at: string;
  products?: { name: string };
  stores?: { name_en: string };
}

// Stock Count Interfaces
interface StockCountSession {
  id: string;
  session_number: string;
  store_id: string;
  status: string;
  notes: string;
  counted_by: string;
  counted_at: string;
  reviewed_by: string;
  reviewed_at: string;
  rejection_reason: string;
  created_at: string;
  stores?: { name_en: string };
}

interface StockCountEntry {
  id: string;
  session_id: string;
  product_id: string;
  system_quantity: number;
  counted_quantity: number | null;
  variance: number | null;
  variance_reason: string;
  is_counted: boolean;
  counted_notes: string;
  products?: { name: string; barcode: string; category: string };
}

interface StockCountSummary {
  total_products: number;
  counted_products: number;
  unmatched_products: number;
  total_system_value: number;
  total_counted_value: number;
  total_variance: number;
  missing_count: number;
  surplus_count: number;
  matched_count: number;
}

interface OrderRequest {
  id: string;
  request_number: string;
  store_id: string;
  status: string;
  notes: string;
  requested_by: string;
  approved_by: string;
  created_at: string;
  approved_at: string | null;
  stores?: { name_en: string };
  user_profiles?: { full_name: string; email: string };
  items?: OrderRequestItem[];
}

interface OrderRequestItem {
  id: string;
  product_id: string;
  quantity: number;
  unit_cost: number;
  products?: { name: string; barcode: string };
}

type ViewMode = 'overview' | 'receive' | 'receive-bulk' | 'receive-history' | 'order-requests' | 'history' | 'transfer' | 'adjustments' | 'notifications' | 'stock-count' | 'item-movement';

export default function StockManagement() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const [view, setView] = useState<ViewMode>('overview');
  const location = useLocation();

  useEffect(() => {
    const path = location.pathname;
    if (path.includes('receive-bulk')) setView('receive-bulk');
    else if (path.includes('order-requests')) setView('order-requests');
    else if (path.includes('receive-history')) setView('receive-history');
    else if (path.includes('stock-count')) setView('stock-count');
    else if (path.includes('stock-transfers')) setView('transfer');
    else if (path.includes('stock')) setView('overview');
  }, [location.pathname]);

  // Auto-select store for non-admins
  useEffect(() => {
    if (!isAdmin && userProfile?.store_id) {
      setSelectedStore(userProfile.store_id);
    }
  }, [isAdmin, userProfile]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [stockOverview, setStockOverview] = useState<StoreStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStore, setSelectedStore] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalTxCount, setTotalTxCount] = useState(0);
  const [realTimeUpdate, setRealTimeUpdate] = useState<number>(0);

  // Notifications
  const [notifications, setNotifications] = useState<StockNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotificationsPanel, setShowNotificationsPanel] = useState(false);

  // Transfers
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferItems, setTransferItems] = useState<TransferItem[]>([]);
  const [transferFromStore, setTransferFromStore] = useState('');
  const [transferToStore, setTransferToStore] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [transferProcessing, setTransferProcessing] = useState(false);

  // Adjustments
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
  const [adjustProduct, setAdjustProduct] = useState('');
  const [adjustStore, setAdjustStore] = useState('');
  const [adjustType, setAdjustType] = useState<'increase' | 'decrease' | 'set'>('increase');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustProcessing, setAdjustProcessing] = useState(false);

  // Stock Counting
  const [stockCountSessions, setStockCountSessions] = useState<StockCountSession[]>([]);
  const [currentSession, setCurrentSession] = useState<StockCountSession | null>(null);
  const [countEntries, setCountEntries] = useState<StockCountEntry[]>([]);
  const [countSummary, setCountSummary] = useState<StockCountSummary | null>(null);
  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [countSearchQuery, setCountSearchQuery] = useState('');
  const [countStore, setCountStore] = useState('');
  const [countNotes, setCountNotes] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [showVarianceReport, setShowVarianceReport] = useState(false);

  // Order Requests
  const [orderRequests, setOrderRequests] = useState<OrderRequest[]>([]);
  const [showOrderRequestModal, setShowOrderRequestModal] = useState(false);
  const [orderRequestItems, setOrderRequestItems] = useState<{id: string; product_id: string; quantity: string; unit_cost: string; product_name: string}[]>([]);
  const [orderRequestStore, setOrderRequestStore] = useState('');
  const [orderRequestCategory, setOrderRequestCategory] = useState('');
  const [orderRequestNotes, setOrderRequestNotes] = useState('');
  const [orderRequestProcessing, setOrderRequestProcessing] = useState(false);
  const [selectedOrderRequest, setSelectedOrderRequest] = useState<OrderRequest | null>(null);
  const [showOrderRequestDetailModal, setShowOrderRequestDetailModal] = useState(false);

  // Single receive stock form
  const [receiveProduct, setReceiveProduct] = useState('');
  const [receiveProductSearch, setReceiveProductSearch] = useState('');
  const [receiveStore, setReceiveStore] = useState('');
  const [receiveQty, setReceiveQty] = useState('');
  const [receiveCost, setReceiveCost] = useState('');
  const [receiveRef, setReceiveRef] = useState('');
  const [receiveSupplier, setReceiveSupplier] = useState('');
  const [receiveNotes, setReceiveNotes] = useState('');
  const [processing, setProcessing] = useState(false);

  // Item Movement Report
  const [movementStore, setMovementStore] = useState('');
  const [movementProduct, setMovementProduct] = useState('');
  const [movementFromDate, setMovementFromDate] = useState('');
  const [movementToDate, setMovementToDate] = useState('');
  const [movementData, setMovementData] = useState<any[]>([]);
  const [movementLoading, setMovementLoading] = useState(false);
  const [openingBalance, setOpeningBalance] = useState(0);

  // Transfer Review (Admin)
  const [selectedTransfer, setSelectedTransfer] = useState<StockTransfer | null>(null);
  const [showTransferReviewModal, setShowTransferReviewModal] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  
  // Transfer Details Modal
  const [showTransferDetailModal, setShowTransferDetailModal] = useState(false);
  const [transferDetailItems, setTransferDetailItems] = useState<TransferItem[]>([]);

  // Helper function to get next transfer number
  const getNextTransferNumber = async (): Promise<string> => {
    const now = new Date();
    const day = now.getDate().toString().padStart(2, '0');
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const year = now.getFullYear();
    const dateStr = `${year}${month}${day}`;
    
    const existingTx = await db.stock_transfers
      .where('transfer_number').startsWith(`TRF${dateStr}`)
      .reverse()
      .toArray();
    
    let nextNum = 1;
    if (existingTx && existingTx.length > 0) {
      const lastRef = existingTx[0].transfer_number;
      const parts = lastRef?.split('-');
      if (parts && parts.length > 1) {
        const lastNum = parseInt(parts[parts.length - 1]);
        if (!isNaN(lastNum)) {
          nextNum = lastNum + 1;
        }
      }
    }
    
    const sequence = nextNum.toString().padStart(3, '0');
    return `TRF${dateStr}-${sequence}`;
  };

  // Helper function to get next receive number
  const getNextReceiveNumber = async (storeId: string): Promise<string> => {
    const store = stores.find(s => s.id === storeId);
    const receivePrefix = store?.receive_prefix || 'REC';
    
    const now = new Date();
    const day = now.getDate().toString().padStart(2, '0');
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const year = now.getFullYear();
    const dateStr = `${day}${month}${year}`;
    
    const allRefs = await db.stock_transactions
      .filter(tx => tx.reference_number?.startsWith(`${receivePrefix}${dateStr}`))
      .toArray();
    allRefs.sort((a: any, b: any) => ((b.reference_number || '') > (a.reference_number || '') ? 1 : -1));
    const existingTx = allRefs;
    
    let nextNum = 1;
    if (existingTx && existingTx.length > 0) {
      const lastRef = existingTx[0].reference_number;
      const parts = lastRef?.split('-');
      if (parts && parts.length > 1) {
        const lastNum = parseInt(parts[parts.length - 1]);
        if (!isNaN(lastNum)) {
          nextNum = lastNum + 1;
        }
      }
    }
    
    const sequence = nextNum.toString().padStart(3, '0');
    return `${receivePrefix}${dateStr}-${sequence}`;
  };

  // Bulk receive
  const [bulkItems, setBulkItems] = useState<BulkReceiveItem[]>([]);
  const [bulkStore, setBulkStore] = useState('');
  const [bulkRef, setBulkRef] = useState('');
  const [bulkSupplier, setBulkSupplier] = useState('');
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkCategory, setBulkCategory] = useState('');
  const [lastReceiveNumber, setLastReceiveNumber] = useState<string>('');

  // Bulk Receive History
  const [bulkReceives, setBulkReceives] = useState<BulkReceiveRecord[]>([]);
  const [showBulkReceiveModal, setShowBulkReceiveModal] = useState(false);
  const [bulkReceiveItems, setBulkReceiveItems] = useState<BulkReceiveItem[]>([]);
  const [bulkReceiveStore, setBulkReceiveStore] = useState('');
  const [bulkReceiveRef, setBulkReceiveRef] = useState('');
  const [bulkReceiveSupplier, setBulkReceiveSupplier] = useState('');
  const [bulkReceiveNotes, setBulkReceiveNotes] = useState('');
  const [bulkReceiveProcessing, setBulkReceiveProcessing] = useState(false);
  const [selectedBulkReceive, setSelectedBulkReceive] = useState<BulkReceiveRecord | null>(null);
  const [showBulkReceiveDetailModal, setShowBulkReceiveDetailModal] = useState(false);
  const [bulkReceiveDetailItems, setBulkReceiveDetailItems] = useState<any[]>([]);
  const [bulkReceiveSearch, setBulkReceiveSearch] = useState('');
  const [bulkReceiveProductSearch, setBulkReceiveProductSearch] = useState('');
  const [isEditingBulkReceive, setIsEditingBulkReceive] = useState(false);
  const [selectedProductForAdd, setSelectedProductForAdd] = useState<{id: string; name: string; barcode: string; purchase_price: number} | null>(null);
  const [selectedProductQty, setSelectedProductQty] = useState('1');

  // New product form
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [newProductName, setNewProductName] = useState('');
  const [newProductBarcode, setNewProductBarcode] = useState('');
  const [newProductCategory, setNewProductCategory] = useState('');
  const [newProductCost, setNewProductCost] = useState('');
  const [newProductPrice, setNewProductPrice] = useState('');
  const [newProductQty, setNewProductQty] = useState('');
  const [newProductMinStock, setNewProductMinStock] = useState('5');
  const [creatingProduct, setCreatingProduct] = useState(false);

  const ITEMS_PER_PAGE = 20;

  const fetchStores = async () => {
    let data = await db.stores.filter(s => s.is_active !== false).toArray();
    
    if (!isAdmin && userProfile?.store_id) {
      data = data.filter(s => s.id === userProfile.store_id);
    }
    
    if (data) {
      setStores(data as any);
      if (!selectedStore && data.length > 0) {
        setSelectedStore(userProfile?.store_id || data[0].id);
        setReceiveStore(userProfile?.store_id || data[0].id);
        setBulkStore(userProfile?.store_id || data[0].id);
        setTransferFromStore(userProfile?.store_id || data[0].id);
        setAdjustStore(userProfile?.store_id || data[0].id);
      }
    }
  };

  const fetchCategories = async () => {
    const data = await db.categories.toArray();
    if (data) setCategories(data);
  };

  const fetchProducts = async () => {
    const allProducts = await db.products.toArray();
    setProducts(allProducts as Product[]);
  };

  const getCanonicalStockRows = (rows: any[]) => {
    const byProductStore = new Map<string, any>();
    rows.forEach(row => {
      if (!row?.product_id || !row?.store_id) return;
      const key = `${row.store_id}::${row.product_id}`;
      const current = byProductStore.get(key);
      const rowTime = new Date(row.updated_at || row.created_at || 0).getTime();
      const currentTime = current ? new Date(current.updated_at || current.created_at || 0).getTime() : -1;
      if (!current || rowTime >= currentTime) {
        byProductStore.set(key, row);
      }
    });
    return Array.from(byProductStore.values());
  };

  const fetchNotifications = async () => {
    try {
      const data = await db.stock_notifications
        .orderBy('created_at')
        .reverse()
        .limit(50)
        .toArray();
      if (data) {
        const enriched = await enrichNotifications(data);
        setNotifications(enriched);
        setUnreadCount(data.filter(n => !n.is_read && !n.is_resolved).length);
      }
    } catch (err) {
      console.log('stock_notifications table not available');
    }
  };

  const enrichNotifications = async (data: any[]) => {
    const productIds = [...new Set(data.map(n => n.product_id).filter(Boolean))];
    const storeIds = [...new Set(data.map(n => n.store_id).filter(Boolean))];
    const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
    const allStores = storeIds.length > 0 ? await db.stores.where('id').anyOf(storeIds).toArray() : [];
    return data.map(n => ({
      ...n,
      products: products.find(p => p.id === n.product_id) || null,
      stores: allStores.find(s => s.id === n.store_id) || null,
    }));
  };

  const fetchTransfers = async () => {
    const data = await db.stock_transfers
      .orderBy('created_at')
      .reverse()
      .limit(50)
      .toArray();
    if (data) {
      const enriched = await enrichTransfers(data);
      setTransfers(enriched as any);
    }
  };

  const enrichTransfers = async (data: any[]) => {
    const storeIds = [...new Set(data.flatMap(t => [t.from_store_id, t.to_store_id].filter(Boolean)))];
    const stores = storeIds.length > 0 ? await db.stores.where('id').anyOf(storeIds).toArray() : [];
    const transferIds = data.map(t => t.id);
    const items = transferIds.length > 0 ? await db.stock_transfer_items.where('transfer_id').anyOf(transferIds).toArray() : [];
    const productIds = [...new Set(items.map(i => i.product_id).filter(Boolean))];
    const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
    return data.map(t => ({
      ...t,
      from_store: stores.find(s => s.id === t.from_store_id) ? { name_en: stores.find(s => s.id === t.from_store_id)!.name_en } : null,
      to_store: stores.find(s => s.id === t.to_store_id) ? { name_en: stores.find(s => s.id === t.to_store_id)!.name_en } : null,
      items: items.filter(i => i.transfer_id === t.id).map(i => ({ ...i, products: products.find(p => p.id === i.product_id) })),
    }));
  };

  const fetchAdjustments = async () => {
    const data = await db.stock_adjustments
      .orderBy('created_at')
      .reverse()
      .limit(50)
      .toArray();
    if (data) {
      const enriched = await enrichAdjustments(data);
      setAdjustments(enriched as any);
    }
  };

  const enrichAdjustments = async (data: any[]) => {
    const productIds = [...new Set(data.map(a => a.product_id).filter(Boolean))];
    const storeIds = [...new Set(data.map(a => a.store_id).filter(Boolean))];
    const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
    const allStores = storeIds.length > 0 ? await db.stores.where('id').anyOf(storeIds).toArray() : [];
    return data.map(a => ({
      ...a,
      products: products.find(p => p.id === a.product_id) || null,
      stores: allStores.find(s => s.id === a.store_id) || null,
    }));
  };

  const fetchBulkReceiveHistory = async () => {
    try {
      const data = await db.stock_transactions
        .where('transaction_type')
        .equals('receive')
        .filter(tx => tx.reference_number && tx.reference_number.trim() !== '')
        .reverse()
        .toArray();

      if (data && data.length > 0) {
        const dataWithRef = data.filter(tx => tx.reference_number && tx.reference_number.trim() !== '');

        const allStores = await db.stores.toArray();
        const storeMap: Record<string, string> = {};
        allStores.forEach(s => { storeMap[s.id!] = s.name_en; });

        const userIds = [...new Set(dataWithRef.map(tx => tx.created_by).filter(Boolean))];
        let userMap: Record<string, any> = {};
        if (userIds.length > 0) {
          try {
            const userData = await db.user_profiles.where('id').anyOf(userIds).toArray();
            userData.forEach(u => { userMap[u.id!] = u; });
          } catch (userErr) {
            console.warn('Could not fetch user profiles:', userErr);
            if (userProfile?.id) {
              userMap[userProfile.id] = { id: userProfile.id, full_name: userProfile.full_name || userProfile.name };
            }
          }
        }

        const groupedRecords: Record<string, BulkReceiveRecord> = {};

        dataWithRef.forEach(tx => {
          const refNum = tx.reference_number;
          if (!refNum) return;

          if (!groupedRecords[refNum]) {
            groupedRecords[refNum] = {
              id: tx.id!,
              receive_number: refNum,
              store_id: tx.store_id,
              store_name: storeMap[tx.store_id] || 'Unknown',
              supplier_name: tx.supplier_name,
              notes: tx.notes,
              item_count: 0,
              total_quantity: 0,
              total_cost: 0,
              created_at: tx.created_at,
              created_by: tx.created_by,
              user_profiles: userMap[tx.created_by],
            };
          }

          groupedRecords[refNum].item_count += 1;
          groupedRecords[refNum].total_quantity += tx.quantity;
          groupedRecords[refNum].total_cost += tx.total_cost || (tx.quantity * tx.unit_cost);
        });

        const sortedRecords = Object.values(groupedRecords).sort((a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        setBulkReceives(sortedRecords);
      } else {
        setBulkReceives([]);
      }
    } catch (err) {
      console.error('Error fetching bulk receive history:', err);
      setBulkReceives([]);
    }
  };

  const fetchBulkReceiveItems = async (receiveNumber: string) => {
    try {
      const data = await db.stock_transactions
        .where('reference_number')
        .equals(receiveNumber)
        .filter(tx => tx.transaction_type === 'receive')
        .toArray();
      const productIds = [...new Set(data.map(tx => tx.product_id).filter(Boolean))];
      const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
      return data.map(tx => ({
        ...tx,
        products: products.find(p => p.id === tx.product_id) || null,
      }));
    } catch (err) {
      console.error('Error fetching bulk receive items:', err);
      return [];
    }
  };

  const handleViewBulkReceiveDetails = async (record: BulkReceiveRecord) => {
    const items = await fetchBulkReceiveItems(record.receive_number);
    setSelectedBulkReceive(record);
    setBulkReceiveDetailItems(items);
    setShowBulkReceiveDetailModal(true);
  };

  const handleEditBulkReceive = async (record: BulkReceiveRecord) => {
    const items = await fetchBulkReceiveItems(record.receive_number);
    setSelectedBulkReceive(record);
    setBulkReceiveDetailItems(items);
    setBulkReceiveStore(record.store_id);
    setBulkReceiveRef(record.receive_number);
    setBulkReceiveSupplier(record.supplier_name || '');
    setBulkReceiveNotes(record.notes || '');
    setIsEditingBulkReceive(true);

    const mappedItems: BulkReceiveItem[] = items.map((item: any) => ({
      id: item.id,
      product_id: item.product_id,
      product_name: item.products?.name || '',
      quantity: item.quantity.toString(),
      unit_cost: item.unit_cost?.toString() || '0',
      is_new: false,
    }));
    setBulkReceiveItems(mappedItems);
    setShowBulkReceiveModal(true);
  };

  const handleDeleteBulkReceive = async (record: BulkReceiveRecord) => {
    if (!confirm(`Are you sure you want to delete receive ${record.receive_number}? This will revert the stock changes.`)) {
      return;
    }

    try {
      const items = await fetchBulkReceiveItems(record.receive_number);

      for (const item of items) {
        const existingStock = await db.product_stock
          .where({ product_id: item.product_id, store_id: record.store_id })
          .first();

        const currentQty = existingStock?.stock_quantity || 0;
        const newQty = Math.max(0, currentQty - item.quantity);

        if (existingStock) {
          await dbUpdate('product_stock', existingStock.id!, { stock_quantity: newQty });
        } else {
          await dbAdd('product_stock', {
            id: crypto.randomUUID(),
            product_id: item.product_id,
            store_id: record.store_id,
            stock_quantity: newQty,
          });
        }

        const txnsToDelete = await db.stock_transactions
          .where({ reference_number: record.receive_number, product_id: item.product_id })
          .toArray();
        for (const txn of txnsToDelete) {
          await dbSoftDelete('stock_transactions', txn.id!);
        }
      }

      alert('Stock receive deleted successfully');
      fetchBulkReceiveHistory();
    } catch (err) {
      console.error('Error deleting bulk receive:', err);
      alert('Failed to delete stock receive');
    }
  };

  const exportBulkReceiveToExcel = async () => {
    const headers = isAdmin
      ? ['Receive #', 'Date', 'Store', 'Received By', 'Product Name', 'Barcode', 'Quantity', 'Unit Cost', 'Total Cost', 'Created By']
      : ['Receive #', 'Date', 'Store', 'Received By', 'Product Name', 'Barcode', 'Quantity', 'Created By'];
    const allRows: any[] = [];

    for (const r of bulkReceives) {
      const items = await fetchBulkReceiveItems(r.receive_number);
      for (const item of items) {
        if (isAdmin) {
          allRows.push([
            r.receive_number,
            new Date(r.created_at).toLocaleDateString(),
            r.store_name || '-',
            r.user_profiles?.full_name || r.user_profiles?.email || '-',
            item.products?.name || '-',
            item.products?.barcode || '-',
            item.quantity.toString(),
            item.unit_cost?.toFixed(2) || '0.00',
            (item.total_cost || (item.quantity * item.unit_cost)).toFixed(2),
            r.user_profiles?.full_name || r.user_profiles?.email || '-',
          ]);
        } else {
          allRows.push([
            r.receive_number,
            new Date(r.created_at).toLocaleDateString(),
            r.store_name || '-',
            r.user_profiles?.full_name || r.user_profiles?.email || '-',
            item.products?.name || '-',
            item.products?.barcode || '-',
            item.quantity.toString(),
            r.user_profiles?.full_name || r.user_profiles?.email || '-',
          ]);
        }
      }
    }

    const csvContent = [headers, ...allRows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stock_receive_history_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportBulkReceiveToPDF = async () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    let tableRows = '';
    for (const r of bulkReceives) {
      const items = await fetchBulkReceiveItems(r.receive_number);
      for (const item of items) {
        if (isAdmin) {
          tableRows += `
            <tr>
              <td>${r.receive_number}</td>
              <td>${new Date(r.created_at).toLocaleDateString()}</td>
              <td>${r.store_name || '-'}</td>
              <td>${r.user_profiles?.full_name || r.user_profiles?.email || '-'}</td>
              <td>${item.products?.name || '-'}</td>
              <td>${item.products?.barcode || '-'}</td>
              <td>${item.quantity}</td>
              <td>NAD ${item.unit_cost?.toFixed(2) || '0.00'}</td>
              <td>NAD ${(item.total_cost || (item.quantity * item.unit_cost)).toFixed(2)}</td>
            </tr>
          `;
        } else {
          tableRows += `
            <tr>
              <td>${r.receive_number}</td>
              <td>${new Date(r.created_at).toLocaleDateString()}</td>
              <td>${r.store_name || '-'}</td>
              <td>${r.user_profiles?.full_name || r.user_profiles?.email || '-'}</td>
              <td>${item.products?.name || '-'}</td>
              <td>${item.products?.barcode || '-'}</td>
              <td>${item.quantity}</td>
            </tr>
          `;
        }
      }
    }

    const costHeader = isAdmin ? '<th>Unit Cost</th><th>Total</th>' : '';
    const printContent = `
      <html>
        <head>
          <title>Stock Receive History</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; }
            h1 { color: #059669; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #ddd; padding: 6px; text-align: left; font-size: 12px; }
            th { background-color: #f0fdf4; }
            .total { font-weight: bold; color: #059669; }
          </style>
        </head>
        <body>
          <h1>Stock Receive History</h1>
          <p>Generated on: ${new Date().toLocaleString()}</p>
          <table>
            <thead>
              <tr>
                <th>Receive #</th>
                <th>Date</th>
                <th>Store</th>
                <th>Received By</th>
                <th>Product</th>
                <th>Barcode</th>
                <th>Qty</th>
                ${costHeader}
              </tr>
            </thead>
            <tbody>
              ${tableRows}
            </tbody>
          </table>
        </body>
      </html>
    `;

    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.print();
  };

  const exportSingleReceiveToExcel = async (record: BulkReceiveRecord) => {
    const items = await fetchBulkReceiveItems(record.receive_number);
    const headers = isAdmin
      ? ['Product Name', 'Barcode', 'Quantity', 'Unit Cost', 'Total Cost']
      : ['Product Name', 'Barcode', 'Quantity'];
    const rows = items.map(item =>
      isAdmin
        ? [
            item.products?.name || '-',
            item.products?.barcode || '-',
            item.quantity.toString(),
            item.unit_cost?.toFixed(2) || '0.00',
            (item.total_cost || (item.quantity * item.unit_cost)).toFixed(2),
          ]
        : [
            item.products?.name || '-',
            item.products?.barcode || '-',
            item.quantity.toString(),
          ]
    );

    const csvContent = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${record.receive_number}_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportSingleReceiveToPDF = async (record: BulkReceiveRecord) => {
    const items = await fetchBulkReceiveItems(record.receive_number);
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    let tableRows = '';
    for (const item of items) {
      if (isAdmin) {
        tableRows += `
          <tr>
            <td>${item.products?.name || '-'}</td>
            <td>${item.products?.barcode || '-'}</td>
            <td>${item.quantity}</td>
            <td>NAD ${item.unit_cost?.toFixed(2) || '0.00'}</td>
            <td>NAD ${(item.total_cost || (item.quantity * item.unit_cost)).toFixed(2)}</td>
          </tr>
        `;
      } else {
        tableRows += `
          <tr>
            <td>${item.products?.name || '-'}</td>
            <td>${item.products?.barcode || '-'}</td>
            <td>${item.quantity}</td>
          </tr>
        `;
      }
    }

    const costHeader = isAdmin ? '<th>Unit Cost</th><th>Total</th>' : '';
    const totalInfo = isAdmin ? `<p><strong>Total Cost:</strong> NAD ${record.total_cost.toFixed(2)}</p>` : '';

    const printContent = `
      <html>
        <head>
          <title>Stock Receive - ${record.receive_number}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; }
            h1 { color: #059669; }
            .info { margin-bottom: 20px; color: #666; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
            th { background-color: #f0fdf4; }
            .total { font-weight: bold; color: #059669; }
          </style>
        </head>
        <body>
          <h1>Stock Receive - ${record.receive_number}</h1>
          <div class="info">
            <p><strong>Receive Number:</strong> ${record.receive_number}</p>
            <p><strong>Store:</strong> ${record.store_name || '-'}</p>
            <p><strong>Received By:</strong> ${record.user_profiles?.full_name || record.user_profiles?.email || '-'}</p>
            <p><strong>Date:</strong> ${new Date(record.created_at).toLocaleDateString()}</p>
            <p><strong>Total Items:</strong> ${record.item_count}</p>
            <p><strong>Total Quantity:</strong> ${record.total_quantity}</p>
            ${totalInfo}
          </div>
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Barcode</th>
                <th>Quantity</th>
                ${costHeader}
              </tr>
            </thead>
            <tbody>
              ${tableRows}
            </tbody>
          </table>
        </body>
      </html>
    `;

    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.print();
  };

  const fetchOrderRequests = async () => {
    const data = await db.order_requests
      .orderBy('created_at')
      .reverse()
      .limit(50)
      .toArray();
    
    if (data && data.length > 0) {
      const userIds = [...new Set(data.map(r => r.requested_by).filter(Boolean))];
      let userProfiles: any[] = [];
      if (userIds.length > 0) {
        userProfiles = await db.user_profiles.where('id').anyOf(userIds).toArray();
      }
      const enrichedData = data.map(request => ({
        ...request,
        user_profiles: userProfiles?.find(u => u.id === request.requested_by)
      }));
      setOrderRequests(enrichedData as any);
    } else {
      setOrderRequests([]);
    }
  };

  const fetchStockCountSessions = async () => {
    const data = await db.stock_count_sessions
      .orderBy('created_at')
      .reverse()
      .limit(50)
      .toArray();
    const storeIds = [...new Set(data.map(s => s.store_id).filter(Boolean))];
    const stores = storeIds.length > 0 ? await db.stores.where('id').anyOf(storeIds).toArray() : [];
    const enriched = data.map(s => ({
      ...s,
      stores: stores.find(st => st.id === s.store_id) || null,
    }));
    if (enriched) setStockCountSessions(enriched as any);
  };

  const computeCountSummary = (entries: any[]) => {
    const counted = entries.filter(e => e.is_counted);
    const totalProducts = entries.length;
    const countedProducts = counted.length;
    const totalSystemValue = entries.reduce((s, e) => s + (e.system_quantity || 0), 0);
    const totalCountedValue = counted.reduce((s, e) => s + (e.counted_quantity || 0), 0);
    const unmatched = counted.filter(e => e.variance !== 0);
    return {
      total_products: totalProducts,
      counted_products: countedProducts,
      unmatched_products: unmatched.length,
      total_system_value: totalSystemValue,
      total_counted_value: totalCountedValue,
      total_variance: totalCountedValue - totalSystemValue,
      missing_count: counted.filter(e => (e.variance || 0) < 0).length,
      surplus_count: counted.filter(e => (e.variance || 0) > 0).length,
      matched_count: counted.filter(e => e.variance === 0).length,
    };
  };

  const fetchCountEntries = async (sessionId: string) => {
    const data = await db.stock_count_entries
      .where('session_id')
      .equals(sessionId)
      .toArray();

    const session = await db.stock_count_sessions.get(sessionId);
    let normalizedData = data;
    if (session?.store_id && session.status === 'in_progress') {
      const storeStock = getCanonicalStockRows(
        await db.product_stock.where('store_id').equals(session.store_id).toArray()
      );
      const stockByProduct = new Map(storeStock.map(row => [row.product_id, Number(row.stock_quantity || 0)]));
      normalizedData = await Promise.all(data.map(async entry => {
        if (entry.is_counted) return entry;
        const currentSystemQty = stockByProduct.get(entry.product_id) ?? 0;
        if (Number(entry.system_quantity || 0) !== currentSystemQty) {
          const patch = { system_quantity: currentSystemQty, variance: null };
          await dbUpdate('stock_count_entries', entry.id!, patch);
          return { ...entry, ...patch };
        }
        return entry;
      }));
    }

    const productIds = [...new Set(normalizedData.map(e => e.product_id).filter(Boolean))];
    const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
    const enriched = normalizedData.map(e => ({
      ...e,
      products: products.find(p => p.id === e.product_id) || null,
    }));
    if (enriched) {
      setCountEntries(enriched as any);
      const summary = computeCountSummary(enriched);
      setCountSummary(summary as any);
    }
  };

  const fetchStockOverview = useCallback(async () => {
    setLoading(true);
    try {
      let data = await db.product_stock.toArray();
      let storeFilter = '';
      if (!isAdmin && userProfile?.store_id) {
        storeFilter = userProfile.store_id;
      } else if (selectedStore) {
        storeFilter = selectedStore;
      }
      if (storeFilter) {
        data = data.filter(d => d.store_id === storeFilter);
      }
      data = getCanonicalStockRows(data);

      const productIds = [...new Set(data.map(d => d.product_id).filter(Boolean))];
      const storeIds = [...new Set(data.map(d => d.store_id).filter(Boolean))];
      const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
      const allStores = storeIds.length > 0 ? await db.stores.where('id').anyOf(storeIds).toArray() : [];

      if (data) {
        const mapped: StoreStock[] = data.map((d: any) => {
          const product = products.find(p => p.id === d.product_id);
          const store = allStores.find(s => s.id === d.store_id);
          return {
            product_id: d.product_id,
            store_id: d.store_id,
            stock_quantity: d.stock_quantity,
            product_name: product?.name || 'Unknown',
            product_category: product?.category || 'Uncategorized',
            store_name: store?.name_en || 'Unknown',
            min_stock_alert: product?.min_stock_alert || 5,
          };
        });
        
        let filtered = mapped.filter(s => s.store_name !== 'Unknown');
        
        if (searchQuery) {
          filtered = filtered.filter(s => s.product_name?.toLowerCase().includes(searchQuery.toLowerCase()));
        }
        
        if (selectedCategory) {
          filtered = filtered.filter(s => s.product_category === selectedCategory);
        }
        
        if (selectedStatus) {
          filtered = filtered.filter(s => {
            const threshold = s.min_stock_alert || 5;
            if (selectedStatus === 'in_stock') return s.stock_quantity > threshold;
            if (selectedStatus === 'low_stock') return s.stock_quantity > 0 && s.stock_quantity <= threshold;
            if (selectedStatus === 'out_of_stock') return s.stock_quantity <= 0;
            return true;
          });
        }
        
        setStockOverview(filtered);
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [selectedStore, searchQuery, selectedCategory, selectedStatus]);

  const fetchTransactions = async () => {
    setLoading(true);
    try {
      let data = await db.stock_transactions
        .orderBy('created_at')
        .reverse()
        .toArray();

      if (selectedStore) {
        data = data.filter(tx => tx.store_id === selectedStore);
      }

      const totalCount = data.length;
      const from = (currentPage - 1) * ITEMS_PER_PAGE;
      const pageData = data.slice(from, from + ITEMS_PER_PAGE);

      if (pageData && pageData.length > 0) {
        const productIds = [...new Set(pageData.map(t => t.product_id).filter(Boolean))];
        const storeIds = [...new Set(pageData.map(t => t.store_id).filter(Boolean))];
        const userIds = [...new Set(pageData.map(t => t.created_by).filter(Boolean))];

        const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
        const stores = storeIds.length > 0 ? await db.stores.where('id').anyOf(storeIds).toArray() : [];
        const users = userIds.length > 0 ? await db.user_profiles.where('id').anyOf(userIds).toArray() : [];

        const enrichedData = pageData.map(tx => ({
          ...tx,
          products: products.find(p => p.id === tx.product_id),
          stores: stores.find(s => s.id === tx.store_id),
          user_profiles: users.find(u => u.id === tx.created_by)
        }));

        setTransactions(enrichedData as any);
      } else {
        setTransactions([]);
      }
      setTotalTxCount(totalCount);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const fetchItemMovement = async () => {
    if (!movementStore || !movementProduct || !movementFromDate || !movementToDate) {
      alert('Please select store, product, and date range');
      return;
    }
    
    setMovementLoading(true);
    try {
      const fromDate = new Date(movementFromDate);
      const toDate = new Date(movementToDate);
      toDate.setHours(23, 59, 59);

      // Get opening balance (stock at start of period)
      const openingTx = await db.stock_transactions
        .where('product_id').equals(movementProduct)
        .filter(tx => tx.store_id === movementStore && tx.created_at < fromDate.toISOString())
        .reverse()
        .limit(1)
        .toArray();
      
      const opening = openingTx && openingTx.length > 0 ? openingTx[0].new_quantity : 0;
      setOpeningBalance(opening);

      const allTxns = await db.stock_transactions
        .where('product_id').equals(movementProduct)
        .filter(tx => 
          tx.store_id === movementStore && 
          tx.created_at >= fromDate.toISOString() && 
          tx.created_at <= toDate.toISOString()
        )
        .sortBy('created_at');

      if (allTxns) {
        const userIds = [...new Set(allTxns.map(t => t.created_by).filter(Boolean))];
        const users = userIds.length > 0 ? await db.user_profiles.where('id').anyOf(userIds).toArray() : [];

        const saleItems = await db.sale_items
          .where('product_id').equals(movementProduct)
          .filter(item => item.created_at >= fromDate.toISOString() && item.created_at <= toDate.toISOString())
          .toArray();

        let salesItemsData: any[] = [];
        if (saleItems && saleItems.length > 0) {
          const saleIds = [...new Set(saleItems.map(item => item.sale_id))];
          const salesData = await db.sales
            .where('id').anyOf(saleIds)
            .filter(s => s.status !== 'cancelled')
            .toArray();
          
          salesItemsData = saleItems.map(item => ({
            ...item,
            sales: salesData?.find(s => s.id === item.sale_id)
          }));
        }

        // Get sales returns
        const returnsData = await db.sales_returns
          .where('store_id').equals(movementStore)
          .filter(r => r.created_at >= fromDate.toISOString() && r.created_at <= toDate.toISOString())
          .toArray();

        const filteredReturns = returnsData?.filter((r: any) => {
          if (!r.items) return false;
          const items = Array.isArray(r.items) ? r.items : JSON.parse(r.items);
          return items.some((item: any) => item.product_id === movementProduct);
        }) || [];

        // Get stock transfers (in and out)
        const allTransferItems = await db.stock_transfer_items
          .where('product_id').equals(movementProduct)
          .toArray();

        const transferIds = [...new Set(allTransferItems.map(t => t.transfer_id).filter(Boolean))];
        const transfers = transferIds.length > 0 ? await db.stock_transfers.where('id').anyOf(transferIds).toArray() : [];

        const transferInData = allTransferItems
          .filter(t => transfers.find(tr => tr.id === t.transfer_id && tr.to_store_id === movementStore))
          .map(t => ({ ...t, transfer: transfers.find(tr => tr.id === t.transfer_id) }));

        const transferOutData = allTransferItems
          .filter(t => transfers.find(tr => tr.id === t.transfer_id && tr.from_store_id === movementStore))
          .map(t => ({ ...t, transfer: transfers.find(tr => tr.id === t.transfer_id) }));

        // Get adjustments
        const adjustData = await db.stock_adjustments
          .where('product_id').equals(movementProduct)
          .filter(a => a.store_id === movementStore && a.created_at >= fromDate.toISOString() && a.created_at <= toDate.toISOString())
          .toArray();

        // Combine all transactions
        let allMovements: any[] = [];

        allTxns.filter(t => t.transaction_type === 'receive').forEach(tx => {
          allMovements.push({
            id: tx.id,
            date: tx.created_at,
            type: 'Receive',
            reference: tx.reference_number || 'REC',
            quantity: tx.quantity,
            balance: tx.new_quantity,
            notes: tx.notes,
            user: users.find(u => u.id === tx.created_by)?.full_name || users.find(u => u.id === tx.created_by)?.email || '-',
          });
        });
        
        if (salesItemsData && salesItemsData.length > 0) {
          salesItemsData.forEach((sale: any) => {
            allMovements.push({
              id: sale.id,
              date: sale.created_at,
              type: 'Sale',
              reference: sale.sales?.invoice_number || 'SAL',
              quantity: -sale.quantity,
              balance: 0,
              notes: 'Sale transaction',
              user: '-',
            });
          });
        }

        filteredReturns.forEach((ret: any) => {
          const items = Array.isArray(ret.items) ? ret.items : JSON.parse(ret.items);
          const productItem = items.find((item: any) => item.product_id === movementProduct);
          allMovements.push({
            id: ret.id,
            date: ret.created_at,
            type: 'Sale Return',
            reference: ret.sales?.invoice_number || 'RET',
            quantity: productItem?.quantity || 0,
            balance: 0,
            notes: ret.reason || 'Return',
            user: '-',
          });
        });

        transferInData.filter((t: any) => {
          const tDate = new Date(t.transfer?.created_at);
          return t.transfer?.status === 'completed' && tDate >= fromDate && tDate <= toDate;
        }).forEach((t: any) => {
            allMovements.push({
              id: t.id,
              date: t.transfer?.created_at,
              type: 'Transfer In',
              reference: t.transfer?.transfer_number || 'TRF-IN',
              quantity: t.quantity,
              balance: 0,
              notes: 'Transfer from ' + (t.transfer?.from_store_id || 'unknown'),
              user: '-',
            });
          });

        if (transferOutData) {
          transferOutData.filter((t: any) => {
            const tDate = new Date(t.transfer?.created_at);
            return t.transfer?.status === 'completed' && tDate >= fromDate && tDate <= toDate;
          }).forEach((t: any) => {
            allMovements.push({
              id: t.id,
              date: t.transfer?.created_at,
              type: 'Transfer Out',
              reference: t.transfer?.transfer_number || 'TRF-OUT',
              quantity: -t.quantity,
              balance: 0,
              notes: 'Transfer to ' + (t.transfer?.to_store_id || 'unknown'),
              user: '-',
            });
          });
        }

        if (adjustData) {
          adjustData.forEach(adj => {
            allMovements.push({
              id: adj.id,
              date: adj.created_at,
              type: 'Adjustment',
              reference: adj.adjustment_number || 'ADJ',
              quantity: adj.adjustment_quantity,
              balance: adj.quantity_after,
              notes: adj.reason || 'Manual adjustment',
              user: '-',
            });
          });
        }

        allMovements.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        
        let runningBalance = opening;
        allMovements = allMovements.map(m => {
          runningBalance += m.quantity;
          return { ...m, balance: runningBalance };
        });

        setMovementData(allMovements);
      }
    } catch (err) {
      console.error('Error fetching movement data:', err);
    } finally {
      setMovementLoading(false);
    }
  };

  // Handle transfer review (admin)
  const handleReviewTransfer = async () => {
    if (!selectedTransfer || !reviewNotes.trim()) {
      alert('Please add review notes');
      return;
    }
    try {
      await dbUpdate('stock_transfers', selectedTransfer.id, {
        is_reviewed: true,
        reviewed_at: new Date().toISOString(),
        reviewed_by: userProfile?.id,
        review_notes: reviewNotes,
      });
      
      alert('Transfer reviewed successfully!');
      setShowTransferReviewModal(false);
      setSelectedTransfer(null);
      setReviewNotes('');
      fetchTransfers();
    } catch (err: any) {
      console.error(err);
      alert('Error reviewing transfer: ' + err.message);
    }
  };

  // View transfer details
  const handleViewTransferDetails = (transfer: StockTransfer) => {
    setSelectedTransfer(transfer);
    setTransferDetailItems(transfer.items || []);
    setShowTransferDetailModal(true);
  };

  // Real-time subscription for stock changes
  useEffect(() => {
    fetchStores();
    fetchAllStores();
    fetchProducts();
    fetchCategories();
    fetchNotifications();
    fetchTransfers();
    fetchAdjustments();
    fetchStockCountSessions();
    fetchOrderRequests();
    fetchBulkReceiveHistory();
  }, []);

  useEffect(() => {
    if (view === 'overview') fetchStockOverview();
    else if (view === 'history' || view === 'receive-history') fetchTransactions();
    else if (view === 'receive-bulk') fetchBulkReceiveHistory();
    else if (view === 'stock-count') fetchStockCountSessions();
    else if (view === 'order-requests') fetchOrderRequests();
  }, [view, selectedStore, searchQuery, selectedCategory, selectedStatus, currentPage, realTimeUpdate]);

  // Poll for updates since data is local
  useEffect(() => {
    const interval = setInterval(() => {
      setRealTimeUpdate(prev => prev + 1);
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  // Handle create new product with initial stock
  const handleCreateProductWithStock = async () => {
    if (!newProductName.trim()) {
      alert('Product name is required');
      return;
    }
    
    setCreatingProduct(true);
    try {
      const productId = crypto.randomUUID();
      await dbAdd('products', {
        id: productId,
        name: newProductName.trim(),
        barcode: newProductBarcode.trim() || null,
        category: newProductCategory || null,
        purchase_price: parseFloat(newProductCost) || 0,
        store_price: parseFloat(newProductPrice) || 0,
        stock_quantity: 0,
        min_stock_alert: parseInt(newProductMinStock) || 5,
        is_active: true,
      });

      if (parseInt(newProductQty) > 0) {
        const storeId = receiveStore || userProfile?.store_id || stores[0]?.id;
        
        const existingStock = await db.product_stock
          .where({ product_id: productId, store_id: storeId })
          .first();

        const qty = parseInt(newProductQty);
        if (existingStock) {
          await dbUpdate('product_stock', existingStock.id!, { stock_quantity: existingStock.stock_quantity + qty });
        } else {
          await dbAdd('product_stock', {
            id: crypto.randomUUID(),
            product_id: productId,
            store_id: storeId,
            stock_quantity: qty,
          });
        }

        await dbAdd('stock_transactions', {
          id: crypto.randomUUID(),
          product_id: productId,
          store_id: storeId,
          transaction_type: 'receive',
          quantity: qty,
          previous_quantity: 0,
          new_quantity: qty,
          unit_cost: parseFloat(newProductCost) || 0,
          total_cost: qty * (parseFloat(newProductCost) || 0),
          reference_number: receiveRef || null,
          supplier_name: receiveSupplier || null,
          notes: 'Initial stock on product creation',
          created_by: userProfile?.id || null,
        });
      }

      alert('Product created successfully!');
      setShowNewProduct(false);
      resetNewProductForm();
      fetchProducts();
      fetchStockOverview();
    } catch (err: any) {
      console.error(err);
      alert('Error creating product: ' + err.message);
    } finally {
      setCreatingProduct(false);
    }
  };

  const resetNewProductForm = () => {
    setNewProductName('');
    setNewProductBarcode('');
    setNewProductCategory('');
    setNewProductCost('');
    setNewProductPrice('');
    setNewProductQty('');
    setNewProductMinStock('5');
  };

  const handleReceiveStock = async () => {
    if (!receiveProduct || !receiveStore || !receiveQty) {
      alert('Please select product, store, and quantity');
      return;
    }
    setProcessing(true);
    try {
      const referenceNumber = await getNextReceiveNumber(receiveStore);
      const qty = parseInt(receiveQty);

      const existingStock = await db.product_stock
        .where({ product_id: receiveProduct, store_id: receiveStore })
        .first();
      const currentQty = existingStock?.stock_quantity || 0;
      const newQty = currentQty + qty;

      if (existingStock) {
        await dbUpdate('product_stock', existingStock.id!, { stock_quantity: newQty });
      } else {
        await dbAdd('product_stock', {
          id: crypto.randomUUID(),
          product_id: receiveProduct,
          store_id: receiveStore,
          stock_quantity: qty,
        });
      }

      await dbAdd('stock_transactions', {
        id: crypto.randomUUID(),
        product_id: receiveProduct,
        store_id: receiveStore,
        transaction_type: 'receive',
        quantity: qty,
        previous_quantity: currentQty,
        new_quantity: newQty,
        unit_cost: parseFloat(receiveCost) || 0,
        total_cost: qty * (parseFloat(receiveCost) || 0),
        reference_number: referenceNumber,
        supplier_name: receiveSupplier || null,
        notes: receiveNotes || null,
        created_by: userProfile?.id || null,
      });

      alert('Stock received successfully!\nReceive #: ' + referenceNumber);
      setReceiveProduct('');
      setReceiveQty('');
      setReceiveCost('');
      setReceiveRef('');
      setReceiveSupplier('');
      setReceiveNotes('');
      fetchStockOverview();
      fetchProducts();
      setRealTimeUpdate(prev => prev + 1);
    } catch (err: any) {
      console.error(err);
      alert('Error receiving stock: ' + err.message);
    } finally { setProcessing(false); }
  };

  // Bulk receive functions
  const addBulkItem = () => {
    const newItem: BulkReceiveItem = {
      id: Date.now().toString(),
      product_id: '',
      product_name: '',
      quantity: '',
      unit_cost: '',
      is_new: false,
    };
    setBulkItems([...bulkItems, newItem]);
  };

  const updateBulkItem = (id: string, field: keyof BulkReceiveItem, value: string) => {
    setBulkItems(items => items.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };
        // If product selected, get product name
        if (field === 'product_id' && value) {
          const product = products.find(p => p.id === value);
          if (product) {
            updated.product_name = product.name;
            updated.is_new = false;
          }
        }
        return updated;
      }
      return item;
    }));
  };

  const removeBulkItem = (id: string) => {
    setBulkItems(items => items.filter(item => item.id !== id));
  };

  // Bulk Receive Modal functions (New Stock Receive)
  const addBulkReceiveItem = () => {
    const newItem: BulkReceiveItem = {
      id: Date.now().toString(),
      product_id: '',
      product_name: '',
      quantity: '',
      unit_cost: '',
      is_new: false,
    };
    setBulkReceiveItems([...bulkReceiveItems, newItem]);
  };

  const updateBulkReceiveItem = (id: string, field: keyof BulkReceiveItem, value: string) => {
    setBulkReceiveItems(items => items.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };
        if (field === 'product_id' && value) {
          const product = products.find(p => p.id === value);
          if (product) {
            updated.product_name = product.name;
            updated.is_new = false;
          }
        }
        return updated;
      }
      return item;
    }));
  };

  const removeBulkReceiveItem = (id: string) => {
    setBulkReceiveItems(items => items.filter(item => item.id !== id));
  };

  const receiveSingleItem = async (productId: string, storeId: string, qty: number, cost: number, refNum: string, supplier: string | null, notes: string | null, createdBy: string | null) => {
    const existingStock = await db.product_stock
      .where({ product_id: productId, store_id: storeId })
      .first();
    const currentQty = existingStock?.stock_quantity || 0;
    const newQty = currentQty + qty;

    if (existingStock) {
      await dbUpdate('product_stock', existingStock.id!, { stock_quantity: newQty });
    } else {
      await dbAdd('product_stock', {
        id: crypto.randomUUID(),
        product_id: productId,
        store_id: storeId,
        stock_quantity: qty,
      });
    }

    await dbAdd('stock_transactions', {
      id: crypto.randomUUID(),
      product_id: productId,
      store_id: storeId,
      transaction_type: 'receive',
      quantity: qty,
      previous_quantity: currentQty,
      new_quantity: newQty,
      unit_cost: cost,
      total_cost: qty * cost,
      reference_number: refNum,
      supplier_name: supplier || null,
      notes: notes || 'Bulk receive',
      created_by: createdBy || null,
    });
  };

  const handleCreateBulkReceive = async () => {
    const validItems = bulkReceiveItems.filter(item => item.product_id && item.quantity);
    if (validItems.length === 0) {
      alert('Please add at least one valid item');
      return;
    }
    if (!bulkReceiveStore) {
      alert('Please select a store');
      return;
    }

    setBulkReceiveProcessing(true);
    try {
      const receiveNumber = isEditingBulkReceive ? bulkReceiveRef : await getNextReceiveNumber(bulkReceiveStore);

      if (isEditingBulkReceive) {
        const oldTxns = await db.stock_transactions
          .where('reference_number')
          .equals(receiveNumber)
          .toArray();
        for (const txn of oldTxns) {
          await dbSoftDelete('stock_transactions', txn.id!);
        }

        const oldItems = await fetchBulkReceiveItems(receiveNumber);
        for (const oldItem of oldItems) {
          const existingStock = await db.product_stock
            .where({ product_id: oldItem.product_id, store_id: bulkReceiveStore })
            .first();
          if (existingStock) {
            const newQty = Math.max(0, existingStock.stock_quantity - oldItem.quantity);
            await dbUpdate('product_stock', existingStock.id!, { stock_quantity: newQty });
          }
        }
      }

      for (const item of validItems) {
        const qty = parseInt(item.quantity);
        let cost = parseFloat(item.unit_cost) || 0;
        if (cost === 0 && item.product_id) {
          const product = products.find(p => p.id === item.product_id);
          cost = product?.purchase_price || 0;
        }
        await receiveSingleItem(item.product_id, bulkReceiveStore, qty, cost, receiveNumber, bulkReceiveSupplier, bulkReceiveNotes, userProfile?.id || null);
      }

      alert(`Successfully ${isEditingBulkReceive ? 'updated' : 'received'} ${validItems.length} item(s)!\nReceive #: ${receiveNumber}`);
      setShowBulkReceiveModal(false);
      setBulkReceiveItems([]);
      setBulkReceiveRef('');
      setBulkReceiveSupplier('');
      setBulkReceiveNotes('');
      fetchBulkReceiveHistory();
      fetchStockOverview();
      fetchProducts();
      setRealTimeUpdate(prev => prev + 1);
    } catch (err: any) {
      console.error(err);
      alert('Error receiving stock: ' + err.message);
    } finally {
      setBulkReceiveProcessing(false);
    }
  };

  const openBulkReceiveModal = async () => {
    setBulkReceiveSupplier('');
    setBulkReceiveNotes('');
    setBulkReceiveItems([]);
    setIsEditingBulkReceive(false);
    setBulkReceiveRef('');

    const defaultStoreId = isAdmin ? '' : (userProfile?.store_id || stores[0]?.id || '');
    setBulkReceiveStore(defaultStoreId);

    if (defaultStoreId) {
      const nextRef = await getNextReceiveNumber(defaultStoreId);
      setBulkReceiveRef(nextRef);
    } else {
      setBulkReceiveRef('');
    }

    setShowBulkReceiveModal(true);
  };

  const handleBulkReceive = async () => {
    const validItems = bulkItems.filter(item => item.product_id && item.quantity);
    if (validItems.length === 0) {
      alert('Please add at least one valid item');
      return;
    }
    if (!bulkStore) {
      alert('Please select a store');
      return;
    }

    setBulkProcessing(true);
    try {
      const receiveNumber = await getNextReceiveNumber(bulkStore);

      for (const item of validItems) {
        const qty = parseInt(item.quantity);
        const cost = parseFloat(item.unit_cost) || 0;
        await receiveSingleItem(item.product_id, bulkStore, qty, cost, receiveNumber, bulkSupplier, 'Bulk receive', userProfile?.id || null);
      }

      setLastReceiveNumber(receiveNumber);
      
      alert(`Successfully received ${validItems.length} item(s)!\nReceive #: ${receiveNumber}`);
      setBulkItems([]);
      setBulkRef('');
      setBulkSupplier('');
      fetchStockOverview();
      fetchProducts();
      setRealTimeUpdate(prev => prev + 1);
    } catch (err: any) {
      console.error(err);
      alert('Error receiving stock: ' + err.message);
    } finally {
      setBulkProcessing(false);
    }
  };

  // Order Request Functions
  const handleCreateOrderRequest = async () => {
    const validItems = orderRequestItems.filter(item => item.product_id && item.quantity);
    if (validItems.length === 0) {
      alert('Please add at least one valid item');
      return;
    }
    if (!orderRequestStore) {
      alert('Please select a store');
      return;
    }

    setOrderRequestProcessing(true);
    try {
      const requestNumber = 'OR-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.floor(Math.random() * 10000).toString().padStart(4, '0');
      const requestId = crypto.randomUUID();

      await dbAdd('order_requests', {
        id: requestId,
        request_number: requestNumber,
        store_id: orderRequestStore,
        status: 'pending',
        notes: orderRequestNotes || null,
        requested_by: userProfile?.id || null,
      });

      for (const item of validItems) {
        await dbAdd('order_request_items', {
          id: crypto.randomUUID(),
          order_request_id: requestId,
          product_id: item.product_id,
          quantity: parseInt(item.quantity),
          unit_cost: parseFloat(item.unit_cost) || 0,
        });
      }

      alert('Order request submitted successfully! Admin will review your request.');
      setShowOrderRequestModal(false);
      setOrderRequestItems([]);
      setOrderRequestNotes('');
      fetchOrderRequests();
    } catch (err: any) {
      console.error(err);
      alert('Error creating order request: ' + err.message);
    } finally {
      setOrderRequestProcessing(false);
    }
  };

  const handleApproveOrderRequest = async (requestId: string) => {
    if (!confirm('Approve this order request? This will mark it as approved for procurement.')) {
      return;
    }
    try {
      await dbUpdate('order_requests', requestId, {
        status: 'approved',
        approved_at: new Date().toISOString(),
      });

      alert('Order request approved! You can now proceed with procurement.');
      fetchOrderRequests();
    } catch (err: any) {
      console.error(err);
      alert('Error approving order request: ' + err.message);
    }
  };

  const handleRejectOrderRequest = async (requestId: string) => {
    const reason = prompt('Enter rejection reason:');
    if (!reason) return;

    try {
      await dbUpdate('order_requests', requestId, {
        status: 'rejected',
        approved_at: new Date().toISOString(),
        notes: reason,
      });

      alert('Order request rejected!');
      fetchOrderRequests();
    } catch (err: any) {
      console.error(err);
      alert('Error rejecting order request: ' + err.message);
    }
  };

  // For transfers, we need ALL stores in "To Store" dropdown (not filtered by user)
  const [transferStores, setTransferStores] = useState<Store[]>([]);

  const fetchAllStores = async () => {
    const data = await db.stores.toArray();
    if (data) {
      setTransferStores(data as any);
    }
  };

  // Transfer functions
  const addTransferItem = () => {
    setTransferItems([...transferItems, { id: Date.now().toString(), product_id: '', quantity: 1, product_name: '' }]);
  };

  const updateTransferItem = (id: string, field: keyof TransferItem, value: string | number) => {
    setTransferItems(items => items.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };
        if (field === 'product_id' && value) {
          const product = products.find(p => p.id === value);
          if (product) updated.product_name = product.name;
        }
        return updated;
      }
      return item;
    }));
  };

  const removeTransferItem = (id: string) => {
    setTransferItems(items => items.filter(item => item.id !== id));
  };

  const handleCreateTransfer = async () => {
    if (!transferFromStore || !transferToStore) {
      alert('Please select source and destination stores');
      return;
    }
    if (transferFromStore === transferToStore) {
      alert('Source and destination stores must be different');
      return;
    }
    const validItems = transferItems.filter(item => item.product_id && item.quantity > 0);
    if (validItems.length === 0) {
      alert('Please add at least one valid item');
      return;
    }

    setTransferProcessing(true);
    try {
      const transferNumber = await getNextTransferNumber();
      const transferId = crypto.randomUUID();

      await dbAdd('stock_transfers', {
        id: transferId,
        transfer_number: transferNumber,
        from_store_id: transferFromStore,
        to_store_id: transferToStore,
        notes: transferNotes || null,
        status: 'pending',
      });

      for (const item of validItems) {
        await dbAdd('stock_transfer_items', {
          id: crypto.randomUUID(),
          transfer_id: transferId,
          product_id: item.product_id,
          quantity: item.quantity,
        });
      }

      alert('Transfer created successfully! Please complete it from the transfers list.');
      setShowTransferModal(false);
      setTransferItems([]);
      setTransferNotes('');
      fetchTransfers();
    } catch (err: any) {
      console.error(err);
      alert('Error creating transfer: ' + err.message);
    } finally {
      setTransferProcessing(false);
    }
  };

  const handleCompleteTransfer = async (transferId: string) => {
    if (!confirm('Are you sure you want to complete this transfer? Stock will be moved from source to destination store.')) {
      return;
    }
    try {
      const transfer = await db.stock_transfers.get(transferId);
      if (!transfer) throw new Error('Transfer not found');
      const items = await db.stock_transfer_items.where('transfer_id').equals(transferId).toArray();
      
      for (const item of items) {
        const fromStock = await db.product_stock
          .where({ product_id: item.product_id, store_id: transfer.from_store_id })
          .first();
        if (fromStock && fromStock.stock_quantity >= item.quantity) {
          await dbUpdate('product_stock', fromStock.id!, { stock_quantity: fromStock.stock_quantity - item.quantity });
        }

        const toStock = await db.product_stock
          .where({ product_id: item.product_id, store_id: transfer.to_store_id })
          .first();
        if (toStock) {
          await dbUpdate('product_stock', toStock.id!, { stock_quantity: (toStock.stock_quantity || 0) + item.quantity });
        } else {
          await dbAdd('product_stock', {
            id: crypto.randomUUID(),
            product_id: item.product_id,
            store_id: transfer.to_store_id,
            stock_quantity: item.quantity,
          });
        }
      }
      
      await dbUpdate('stock_transfers', transferId, {
        status: 'completed',
        completed_at: new Date().toISOString(),
      });
      
      alert('Transfer completed successfully!');
      fetchTransfers();
      fetchStockOverview();
      fetchProducts();
      setRealTimeUpdate(prev => prev + 1);
    } catch (err: any) {
      console.error(err);
      alert('Error completing transfer: ' + err.message);
    }
  };

  const handleCancelTransfer = async (transferId: string, reason: string) => {
    try {
      await dbUpdate('stock_transfers', transferId, {
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancellation_reason: reason,
      });
      
      alert('Transfer cancelled successfully!');
      fetchTransfers();
    } catch (err: any) {
      console.error(err);
      alert('Error cancelling transfer: ' + err.message);
    }
  };


  // Stock Count Functions
  const handleCreateCountSession = async () => {
    const storeId = isAdmin ? countStore : (userProfile?.store_id || countStore);
    if (!storeId) {
      alert('Please select a store for stock counting');
      return;
    }
    setCreatingSession(true);
    try {
      const now = new Date();
      const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
      const existingSessions = await db.stock_count_sessions
        .where('session_number').startsWith(`CNT${dateStr}`)
        .reverse()
        .toArray();
      
      let nextNum = 1;
      if (existingSessions && existingSessions.length > 0) {
        const lastRef = existingSessions[0].session_number;
        const parts = lastRef?.split('-');
        if (parts && parts.length === 2) {
          nextNum = parseInt(parts[1]) + 1;
        }
      }
      const sessionNumber = `CNT${dateStr}-${nextNum.toString().padStart(3, '0')}`;
      const sessionId = crypto.randomUUID();

      await dbAdd('stock_count_sessions', {
        id: sessionId,
        session_number: sessionNumber,
        store_id: storeId,
        status: 'in_progress',
        notes: countNotes || (selectedCategory ? `Category: ${selectedCategory}` : null),
        counted_by: userProfile?.id,
      });

      const rawStockData = await db.product_stock
        .where('store_id').equals(storeId)
        .toArray();
      const stockData = getCanonicalStockRows(rawStockData)
        .filter(ps => Number(ps.stock_quantity || 0) > 0);

      const productIds = [...new Set(stockData.map(s => s.product_id).filter(Boolean))];
      const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];

      let filteredStock = stockData.filter(s => {
        const prod = products.find(p => p.id === s.product_id);
        return prod?.category;
      });

      if (selectedCategory) {
        filteredStock = filteredStock.filter(s => {
          const prod = products.find(p => p.id === s.product_id);
          return prod?.category === selectedCategory;
        });
      }

      if (filteredStock.length > 0) {
        const entries = filteredStock.map(s => ({
          id: crypto.randomUUID(),
          session_id: sessionId,
          product_id: s.product_id,
          system_quantity: s.stock_quantity,
          counted_quantity: null,
          variance: null,
          is_counted: false,
        }));

        for (const entry of entries) {
          await dbAdd('stock_count_entries', entry);
        }
      }
      
      alert(`Stock count session created! ${filteredStock.length} product(s) included${selectedCategory ? ` (Category: ${selectedCategory})` : ' (All categories)'}`);
      setShowNewSessionModal(false);
      setCountStore('');
      setCountNotes('');
      fetchStockCountSessions();
      
      const enrichedSessions = await db.stock_count_sessions.get(sessionId);
      if (enrichedSessions) {
        const session = { ...enrichedSessions, stores: null };
        const store = await db.stores.get(storeId);
        if (store) session.stores = { name_en: store.name_en };
        setCurrentSession(session as any);
        fetchCountEntries(sessionId);
      }
    } catch (err: any) {
      console.error(err);
      alert('Error creating session: ' + err.message);
    } finally {
      setCreatingSession(false);
    }
  };

  const handleUpdateCount = async (entryId: string, countedQty: number | null) => {
    try {
      const entry = countEntries.find(e => e.id === entryId);
      const variance = countedQty !== null ? countedQty - (entry?.system_quantity || 0) : null;
      
      await dbUpdate('stock_count_entries', entryId, {
        counted_quantity: countedQty,
        variance: variance,
        is_counted: countedQty !== null,
      });
      
      fetchCountEntries(currentSession?.id || '');
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubmitForReview = async () => {
    if (!currentSession) return;
    
    if (!confirm('Submit this stock count for admin approval? This will lock the count entries.')) {
      return;
    }
    
    try {
      await dbUpdate('stock_count_sessions', currentSession.id, {
        status: 'submitted',
        counted_by: userProfile?.id,
      });
      
      alert('Stock count submitted for approval!');
      fetchStockCountSessions();
      
      const updated = await db.stock_count_sessions.get(currentSession.id);
      if (updated) {
        setCurrentSession({ ...updated, stores: (currentSession as any)?.stores } as any);
      }
    } catch (err: any) {
      console.error(err);
      alert('Error submitting: ' + err.message);
    }
  };

  const handleApproveCount = async () => {
    if (!currentSession) return;
    
    if (!confirm('Approve this stock count? This will apply the variance adjustments to the system stock.')) {
      return;
    }
    
    try {
      const entries = await db.stock_count_entries
        .where('session_id').equals(currentSession.id)
        .filter(e => e.is_counted && e.variance !== null && e.variance !== 0)
        .toArray();

      for (const entry of entries) {
        const existingStock = await db.product_stock
          .where({ product_id: entry.product_id, store_id: currentSession.store_id })
          .first();
        if (existingStock) {
          await dbUpdate('product_stock', existingStock.id!, { stock_quantity: (existingStock.stock_quantity || 0) + (entry.variance || 0) });
        } else if (entry.counted_quantity !== null && entry.counted_quantity > 0) {
          await dbAdd('product_stock', {
            id: crypto.randomUUID(),
            product_id: entry.product_id,
            store_id: currentSession.store_id,
            stock_quantity: entry.counted_quantity
          });
        }
        
        await dbAdd('stock_transactions', {
          id: crypto.randomUUID(),
          product_id: entry.product_id,
          store_id: currentSession.store_id,
          transaction_type: 'stock_count',
          quantity: (entry.variance || 0),
          previous_quantity: existingStock ? existingStock.stock_quantity : 0,
          new_quantity: existingStock ? (existingStock.stock_quantity || 0) + (entry.variance || 0) : entry.counted_quantity || 0,
          unit_cost: 0,
          total_cost: 0,
          reference_number: currentSession.session_number,
          supplier_name: '',
          notes: `Stock count approval: session ${currentSession.session_number}`,
          created_by: userProfile?.id || null,
        });
      }

      await dbUpdate('stock_count_sessions', currentSession.id, {
        status: 'approved',
        reviewed_by: userProfile?.id,
        reviewed_at: new Date().toISOString(),
      });
      
      alert('Stock count approved! Stock has been adjusted.');
      fetchStockCountSessions();
      fetchStockOverview();
      fetchProducts();
      
      const updated = await db.stock_count_sessions.get(currentSession.id);
      if (updated) {
        setCurrentSession({ ...updated, stores: (currentSession as any)?.stores } as any);
      }
    } catch (err: any) {
      console.error(err);
      alert('Error approving: ' + err.message);
    }
  };

  const handleRejectCount = async () => {
    if (!currentSession) return;
    
    const reason = prompt('Enter rejection reason:');
    if (!reason) return;
    
    try {
      await dbUpdate('stock_count_sessions', currentSession.id, {
        status: 'rejected',
        rejection_reason: reason,
        reviewed_by: userProfile?.id,
        reviewed_at: new Date().toISOString(),
      });
      
      alert('Stock count rejected!');
      fetchStockCountSessions();
      
      const updated = await db.stock_count_sessions.get(currentSession.id);
      if (updated) {
        setCurrentSession({ ...updated, stores: (currentSession as any)?.stores } as any);
      }
    } catch (err: any) {
      console.error(err);
      alert('Error rejecting: ' + err.message);
    }
  };

  const handleBackToSessions = () => {
    setCurrentSession(null);
    setCountEntries([]);
    setCountSummary(null);
    setSelectedEntryId(null);
    setShowVarianceReport(false);
  };

  const generateVarianceReport = () => {
    setShowVarianceReport(true);
  };

  // Adjustment functions
  const handleCreateAdjustment = async () => {
    if (!adjustProduct || !adjustStore || !adjustQty) {
      alert('Please select product, store, and quantity');
      return;
    }
    if (adjustType === 'decrease') {
      const existingStock = await db.product_stock
        .where({ product_id: adjustProduct, store_id: adjustStore })
        .first();
      const currentQty = existingStock?.stock_quantity || 0;
      if (currentQty < parseInt(adjustQty)) {
        alert(`Cannot decrease stock below 0. Current stock: ${currentQty}`);
        return;
      }
    }

    setAdjustProcessing(true);
    try {
      const existingStock = await db.product_stock
        .where({ product_id: adjustProduct, store_id: adjustStore })
        .first();
      const currentQty = existingStock?.stock_quantity || 0;
      let newQty = currentQty;
      const adjQty = parseInt(adjustQty);

      switch (adjustType) {
        case 'increase':
          newQty = currentQty + adjQty;
          break;
        case 'decrease':
          newQty = Math.max(0, currentQty - adjQty);
          break;
        case 'set':
          newQty = Math.max(0, adjQty);
          break;
      }

      const adjustmentQty = newQty - currentQty;

      if (existingStock) {
        await dbUpdate('product_stock', existingStock.id!, { stock_quantity: newQty });
      } else {
        await dbAdd('product_stock', {
          id: crypto.randomUUID(),
          product_id: adjustProduct,
          store_id: adjustStore,
          stock_quantity: newQty,
        });
      }

      const adjId = crypto.randomUUID();
      await dbAdd('stock_adjustments', {
        id: adjId,
        adjustment_number: `ADJ-${Date.now()}`,
        product_id: adjustProduct,
        store_id: adjustStore,
        adjustment_type: adjustType,
        quantity_before: currentQty,
        quantity_after: newQty,
        adjustment_quantity: adjustmentQty,
        reason: adjustReason || '',
        reference_number: null,
        created_by: userProfile?.id || null,
      });

      await dbAdd('stock_transactions', {
        id: crypto.randomUUID(),
        product_id: adjustProduct,
        store_id: adjustStore,
        transaction_type: `adjustment_${adjustType}`,
        quantity: adjustmentQty,
        previous_quantity: currentQty,
        new_quantity: newQty,
        unit_cost: 0,
        total_cost: 0,
        reference_number: '',
        supplier_name: '',
        notes: `Adjustment (${adjustType}): ${adjustReason || 'Manual adjustment'}`,
        created_by: userProfile?.id || null,
      });

      alert('Stock adjustment completed successfully!');
      setShowAdjustmentModal(false);
      setAdjustProduct('');
      setAdjustQty('');
      setAdjustReason('');
      fetchAdjustments();
      fetchStockOverview();
      fetchProducts();
      setRealTimeUpdate(prev => prev + 1);
    } catch (err: any) {
      console.error(err);
      alert('Error adjusting stock: ' + err.message);
    } finally {
      setAdjustProcessing(false);
    }
  };

  // Export functions
  const exportToCSV = () => {
    if (!countEntries.length) return;
    
    const headers = isAdmin 
      ? ['Product', 'Barcode', 'Category', 'System Qty', 'Counted Qty', 'Variance', 'Status']
      : ['Product', 'Barcode', 'Category', 'Counted Qty'];
    
    const rows = countEntries.map(entry => {
      const variance = entry.counted_quantity !== null ? entry.counted_quantity - entry.system_quantity : null;
      const status = !entry.is_counted ? 'Not counted' : variance === 0 ? 'Matched' : variance && variance > 0 ? 'Surplus' : 'Missing';
      
      if (isAdmin) {
        return [
          entry.products?.name || '',
          entry.products?.barcode || '',
          entry.products?.category || '',
          entry.system_quantity,
          entry.counted_quantity ?? '',
          variance !== null ? variance : '',
          status
        ];
      } else {
        return [
          entry.products?.name || '',
          entry.products?.barcode || '',
          entry.products?.category || '',
          entry.counted_quantity ?? ''
        ];
      }
    });
    
    const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stock-count-${currentSession?.session_number || 'export'}-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportToPDF = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    
    const headers = isAdmin 
      ? ['Product', 'Barcode', 'Category', 'System Qty', 'Counted Qty', 'Variance', 'Status']
      : ['Product', 'Barcode', 'Category', 'Counted Qty'];
    
    const rows = countEntries.map(entry => {
      const variance = entry.counted_quantity !== null ? entry.counted_quantity - entry.system_quantity : null;
      const status = !entry.is_counted ? 'Not counted' : variance === 0 ? 'Matched' : variance && variance > 0 ? 'Surplus' : 'Missing';
      
      if (isAdmin) {
        return [
          entry.products?.name || '',
          entry.products?.barcode || '',
          entry.products?.category || '',
          entry.system_quantity,
          entry.counted_quantity ?? '',
          variance !== null ? variance : '',
          status
        ];
      } else {
        return [
          entry.products?.name || '',
          entry.products?.barcode || '',
          entry.products?.category || '',
          entry.counted_quantity ?? ''
        ];
      }
    });
    
    const tableHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Stock Count Report - ${currentSession?.session_number || ''}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; }
          h1 { color: #333; }
          .info { margin-bottom: 20px; color: #666; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
          th { background-color: #f5f5f5; }
          @media print { body { -webkit-print-color-adjust: exact; } }
        </style>
      </head>
      <body>
        <h1>Stock Count Report</h1>
        <div class="info">
          <p><strong>Session:</strong> ${currentSession?.session_number || ''}</p>
          <p><strong>Store:</strong> ${(currentSession as any)?.stores?.name_en || ''}</p>
          <p><strong>Date:</strong> ${new Date().toLocaleDateString()}</p>
          <p><strong>Status:</strong> ${currentSession?.status?.replace('_', ' ') || ''}</p>
        </div>
        <table>
          <thead>
            <tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </body>
      </html>
    `;
    
    printWindow.document.write(tableHTML);
    printWindow.document.close();
    printWindow.print();
  };

  // Order Request Export Functions
  const fetchOrderRequestItems = async (requestId: string) => {
    const items = await db.order_request_items
      .where('order_request_id').equals(requestId)
      .toArray();
    const productIds = [...new Set(items.map(i => i.product_id).filter(Boolean))];
    const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
    return items.map(i => ({ ...i, products: products.find(p => p.id === i.product_id) }));
  };

  const exportOrderRequestToCSV = async (request: OrderRequest) => {
    const items = await fetchOrderRequestItems(request.id);
    
    const headers = ['Product', 'Barcode', 'Quantity', 'Unit Cost', 'Total Cost'];
    const rows = items.map(item => [
      item.products?.name || '',
      item.products?.barcode || '',
      item.quantity,
      item.unit_cost || 0,
      (item.quantity * (item.unit_cost || 0)).toFixed(2)
    ]);
    
    const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `order-request-${request.request_number}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportOrderRequestToPDF = async (request: OrderRequest) => {
    const items = await fetchOrderRequestItems(request.id);
    const storeName = stores.find(s => s.id === request.store_id)?.name_en || 'Unknown';
    
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    
    const totalCost = items.reduce((sum, item) => sum + (item.quantity * (item.unit_cost || 0)), 0);
    
    const tableHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Order Request - ${request.request_number}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; }
          h1 { color: #333; }
          .info { margin-bottom: 20px; color: #666; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
          th { background-color: #f5f5f5; }
          .total { font-weight: bold; margin-top: 20px; }
          @media print { body { -webkit-print-color-adjust: exact; } }
        </style>
      </head>
      <body>
        <h1>Order Request</h1>
        <div class="info">
          <p><strong>Request #:</strong> ${request.request_number}</p>
          <p><strong>Store:</strong> ${storeName}</p>
          <p><strong>Status:</strong> ${request.status}</p>
          <p><strong>Date:</strong> ${new Date(request.created_at).toLocaleDateString()}</p>
          ${request.notes ? `<p><strong>Notes:</strong> ${request.notes}</p>` : ''}
        </div>
        <table>
          <thead>
            <tr><th>Product</th><th>Barcode</th><th>Quantity</th><th>Unit Cost</th><th>Total Cost</th></tr>
          </thead>
          <tbody>
            ${items.map(item => `
              <tr>
                <td>${item.products?.name || ''}</td>
                <td>${item.products?.barcode || ''}</td>
                <td>${item.quantity}</td>
                <td>NAD ${(item.unit_cost || 0).toFixed(2)}</td>
                <td>NAD ${(item.quantity * (item.unit_cost || 0)).toFixed(2)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <p class="total">Total Cost: NAD ${totalCost.toFixed(2)}</p>
      </body>
      </html>
    `;
    
    printWindow.document.write(tableHTML);
    printWindow.document.close();
    printWindow.print();
  };

  const handleViewOrderRequestDetails = async (request: OrderRequest) => {
    const items = await db.order_request_items
      .where('order_request_id').equals(request.id)
      .toArray();
    const productIds = [...new Set(items.map(i => i.product_id).filter(Boolean))];
    const products = productIds.length > 0 ? await db.products.where('id').anyOf(productIds).toArray() : [];
    const enrichedItems = items.map(i => ({ ...i, products: products.find(p => p.id === i.product_id) }));
    
    let userProfileData = null;
    if (request.requested_by) {
      userProfileData = await db.user_profiles.get(request.requested_by) as any;
    }
    
    setSelectedOrderRequest({ ...request, items: enrichedItems || [], user_profiles: userProfileData } as any);
    setShowOrderRequestDetailModal(true);
  };

  // Notification functions
  const markNotificationAsRead = async (notificationId: string) => {
    try {
      await dbUpdate('stock_notifications', notificationId, { is_read: true });
      fetchNotifications();
    } catch (err) {
      console.log('stock_notifications not available');
    }
  };

  const resolveNotification = async (notificationId: string) => {
    try {
      await dbUpdate('stock_notifications', notificationId, { is_resolved: true, resolved_at: new Date().toISOString() });
      fetchNotifications();
    } catch (err) {
      console.log('stock_notifications not available');
    }
  };

  const markAllAsRead = async () => {
    try {
      const unread = await db.stock_notifications.filter(n => !n.is_read).toArray();
      for (const n of unread) {
        await dbUpdate('stock_notifications', n.id!, { is_read: true });
      }
      fetchNotifications();
    } catch (err) {
      console.log('stock_notifications not available');
    }
  };

  const getTypeBadge = (type: string) => {
    const styles: Record<string, string> = {
      'receive': 'bg-emerald-100 text-emerald-700',
      'transfer_in': 'bg-blue-100 text-blue-700',
      'transfer_out': 'bg-orange-100 text-orange-700',
      'adjustment': 'bg-purple-100 text-purple-700',
      'sale': 'bg-red-100 text-red-700',
      'return': 'bg-amber-100 text-amber-700',
    };
    return <span className={`px-2 py-1 text-xs font-semibold rounded-full ${styles[type] || 'bg-gray-100 text-gray-700'}`}>{type.replace('_', ' ')}</span>;
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'low_stock': return <AlertTriangle className="w-5 h-5 text-amber-500" />;
      case 'out_of_stock': return <AlertTriangle className="w-5 h-5 text-red-500" />;
      case 'stock_transfer': return <ArrowRightLeft className="w-5 h-5 text-blue-500" />;
      case 'manual_adjustment': return <Edit3 className="w-5 h-5 text-purple-500" />;
      default: return <Bell className="w-5 h-5 text-gray-500" />;
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'text-red-600 bg-red-50';
      case 'warning': return 'text-amber-600 bg-amber-50';
      default: return 'text-emerald-600 bg-emerald-50';
    }
  };

  const totalPages = Math.ceil(totalTxCount / ITEMS_PER_PAGE);

  const totalBulkCost = bulkItems.reduce((sum, item) => {
    const qty = parseInt(item.quantity) || 0;
    const cost = parseFloat(item.unit_cost) || 0;
    return sum + (qty * cost);
  }, 0);

  // Get low stock items count for badge
  const lowStockCount = stockOverview.filter(s => s.stock_quantity <= (s.min_stock_alert || 5)).length;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Package className="w-8 h-8 text-primary-600" />
            Stock Management
          </h1>
          <p className="text-gray-500 mt-1">Receive stock, track transactions, and manage inventory</p>
        </div>
        <div className="flex items-center gap-3">
          {/* Low Stock Alert Badge */}
          {lowStockCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-full">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span className="text-sm font-medium text-amber-700">{lowStockCount} low stock items</span>
            </div>
          )}
          {/* Notifications Bell */}
          <button
            onClick={() => setShowNotificationsPanel(!showNotificationsPanel)}
            className="relative p-2 border border-slate-200 rounded-xl hover:bg-slate-50"
          >
            <Bell className="w-5 h-5 text-gray-600" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          {/* Real-time indicator */}
          <div className="flex items-center gap-2 text-sm text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-full">
            <Zap className="w-4 h-4" />
            <span>Live</span>
          </div>
        </div>
      </div>

      {/* Notifications Panel */}
      {showNotificationsPanel && (
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b bg-slate-50">
            <h3 className="font-bold text-lg flex items-center gap-2">
              <Bell className="w-5 h-5" />
              Stock Notifications
            </h3>
            <div className="flex items-center gap-2">
              <button onClick={markAllAsRead} className="text-sm text-primary-600 hover:text-primary-700">
                Mark all as read
              </button>
              <button onClick={() => setShowNotificationsPanel(false)} className="p-1 hover:bg-slate-200 rounded">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <Bell className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <p>No notifications</p>
              </div>
            ) : (
              notifications.slice(0, 10).map(notification => (
                <div key={notification.id} className={`p-4 border-b last:border-0 ${!notification.is_read && !notification.is_resolved ? 'bg-blue-50' : ''}`}>
                  <div className="flex items-start gap-3">
                    <div className="mt-1">{getNotificationIcon(notification.notification_type)}</div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-sm">{notification.title}</h4>
                        <span className="text-xs text-gray-400">{new Date(notification.created_at).toLocaleDateString()}</span>
                      </div>
                      <p className="text-sm text-gray-600 mt-1">{notification.message}</p>
                      <div className="flex items-center gap-2 mt-2">
                        {!notification.is_resolved && (
                          <button
                            onClick={() => resolveNotification(notification.id)}
                            className="text-xs flex items-center gap-1 text-primary-600 hover:text-primary-700"
                          >
                            <Check className="w-3 h-3" /> Resolve
                          </button>
                        )}
                        {!notification.is_read && (
                          <button
                            onClick={() => markNotificationAsRead(notification.id)}
                            className="text-xs flex items-center gap-1 text-gray-500 hover:text-gray-600"
                          >
                            <Eye className="w-3 h-3" /> Mark read
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 bg-slate-100 p-1 rounded-xl w-fit flex-wrap">
        {[
          { key: 'overview' as ViewMode, label: 'Stock Levels', icon: BarChart3 },
          { key: 'receive' as ViewMode, label: 'Receive Stock', icon: ArrowDownToLine },
          { key: 'receive-bulk' as ViewMode, label: 'Stock Receive', icon: Package },
          { key: 'order-requests' as ViewMode, label: 'Order Requests', icon: FileText },
          { key: 'receive-history' as ViewMode, label: 'Receive History', icon: History },
          { key: 'stock-count' as ViewMode, label: 'Stock Count', icon: ClipboardCheck },
          { key: 'transfer' as ViewMode, label: 'Stock Transfer', icon: ArrowRightLeft },
          { key: 'item-movement' as ViewMode, label: 'Item Movement', icon: Calendar, adminOnly: true },
          { key: 'adjustments' as ViewMode, label: 'Adjustments', icon: Edit3, adminOnly: true },
          { key: 'history' as ViewMode, label: 'All Transactions', icon: History },
        ].filter(tab => {
          // Filter tabs based on user role
          if (!isAdmin && tab.adminOnly) {
            return false;
          }
          return true;
        }).map(tab => (
          <button key={tab.key} onClick={() => { setView(tab.key); setCurrentPage(1); }}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              view === tab.key ? 'bg-white shadow text-primary-700' : 'text-gray-600 hover:text-gray-900'
            }`}>
            <tab.icon className="w-4 h-4" />{tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <Building2 className="w-5 h-5 text-gray-400" />
        <select value={selectedStore} onChange={e => { setSelectedStore(e.target.value); setCurrentPage(1); }}
          className="px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-500 bg-white">
          <option value="">All Stores</option>
          {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
        </select>
        
        {/* Category Filter */}
        <select value={selectedCategory} onChange={e => { setSelectedCategory(e.target.value); setCurrentPage(1); }}
          className="px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-500 bg-white">
          <option value="">All Categories</option>
          {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
        </select>
        
        {/* Status Filter */}
        <select value={selectedStatus} onChange={e => { setSelectedStatus(e.target.value); setCurrentPage(1); }}
          className="px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-500 bg-white">
          <option value="">All Status</option>
          <option value="in_stock">In Stock</option>
          <option value="low_stock">Low Stock</option>
          <option value="out_of_stock">Out of Stock</option>
        </select>
        
        {view === 'overview' && (
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input type="text" placeholder="Search products..." value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl" />
          </div>
        )}
        {view === 'overview' && (
          <button onClick={() => { setRealTimeUpdate(prev => prev + 1); fetchStockOverview(); }}
            className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50" title="Refresh">
            <RefreshCw className="w-4 h-4 text-gray-600" />
          </button>
        )}
      </div>

      {/* OVERVIEW */}
      {view === 'overview' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" /></div>
          ) : stockOverview.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p>No stock data found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Category</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Stock Qty</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Min Threshold</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockOverview.map((s, i) => {
                    const threshold = s.min_stock_alert || 5;
                    const isLow = s.stock_quantity <= threshold;
                    const isOut = s.stock_quantity <= 0;
                    return (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="px-6 py-4 font-medium text-gray-900">{s.product_name}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{s.product_category || 'Uncategorized'}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{s.store_name}</td>
                        <td className="px-6 py-4">
                          <span className={`font-bold text-lg ${isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-emerald-600'}`}>
                            {s.stock_quantity}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-500">{threshold}</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                            isOut ? 'bg-red-100 text-red-700' :
                            isLow ? 'bg-amber-100 text-amber-700' :
                            'bg-emerald-100 text-emerald-700'
                          }`}>
                            {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {isAdmin ? (
                            <button
                              onClick={() => {
                                setAdjustProduct(s.product_id);
                                setAdjustStore(s.store_id);
                                setShowAdjustmentModal(true);
                              }}
                              className="text-primary-600 hover:text-primary-700 text-sm flex items-center gap-1"
                            >
                              <Edit3 className="w-3 h-3" /> Adjust
                            </button>
                          ) : (
                            <span className="text-gray-400 text-sm">View only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* RECEIVE STOCK (Single) */}
      {view === 'receive' && (
        <div className="max-w-2xl mx-auto">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-5">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <ArrowDownToLine className="w-6 h-6 text-emerald-600" />
              Receive Stock (Single Item)
            </h2>

            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-sm font-semibold text-gray-700 mb-1">Product <span className="text-red-500">*</span></label>
                <div className="flex gap-2">
                  <div className="flex-1 relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search products..."
                      value={receiveProductSearch}
                      onChange={e => setReceiveProductSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <button
                    onClick={() => setShowNewProduct(true)}
                    className="px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> New
                  </button>
                </div>
                <select value={receiveProduct} onChange={e => setReceiveProduct(e.target.value)}
                  className="w-full mt-2 px-4 py-2.5 border border-slate-200 rounded-xl">
                  <option value="">Select product...</option>
                  {products.filter(p => p.name.toLowerCase().includes(receiveProductSearch.toLowerCase()) || (p.barcode && p.barcode.toLowerCase().includes(receiveProductSearch.toLowerCase()))).map(p => <option key={p.id} value={p.id}>{p.name} {p.barcode ? `(${p.barcode})` : ''}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Store <span className="text-red-500">*</span></label>
                <select value={receiveStore} onChange={e => setReceiveStore(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl">
                  <option value="">Select store...</option>
                  {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Quantity <span className="text-red-500">*</span></label>
                <input type="number" min="1" value={receiveQty} onChange={e => setReceiveQty(e.target.value)}
                  placeholder="Enter quantity" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Unit Cost (NAD)</label>
                <input type="number" min="0" step="0.01" value={receiveCost} onChange={e => setReceiveCost(e.target.value)}
                  placeholder="0.00" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Supplier</label>
                <input type="text" value={receiveSupplier} onChange={e => setReceiveSupplier(e.target.value)}
                  placeholder="Supplier name" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Reference #</label>
                <input type="text" value={receiveRef} onChange={e => setReceiveRef(e.target.value)}
                  placeholder="PO or invoice number" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Notes</label>
                <input type="text" value={receiveNotes} onChange={e => setReceiveNotes(e.target.value)}
                  placeholder="Optional notes" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>
            </div>

            {/* Total cost preview */}
            {receiveQty && receiveCost && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex justify-between items-center">
                <span className="text-emerald-700 font-medium">Total Cost</span>
                <span className="text-2xl font-bold text-emerald-700">
                  NAD {(parseInt(receiveQty) * parseFloat(receiveCost)).toFixed(2)}
                </span>
              </div>
            )}

            <button onClick={handleReceiveStock} disabled={processing || !receiveProduct || !receiveStore || !receiveQty}
              className="w-full flex items-center justify-center gap-2 bg-emerald-600 text-white py-3 rounded-xl font-semibold hover:bg-emerald-700 disabled:opacity-50">
              {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
              {processing ? 'Processing...' : 'Receive Stock'}
            </button>
          </div>
        </div>
      )}

      {/* RECEIVE HISTORY */}
      {view === 'receive-history' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" /></div>
          ) : transactions.filter(tx => tx.transaction_type === 'receive').length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <ArrowDownToLine className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p>No receive transactions found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Time</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Quantity</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Total Sale Price</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Reference</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Received By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.filter(tx => tx.transaction_type === 'receive').map(tx => (
                    <tr key={tx.id} className="hover:bg-slate-50">
                      <td className="px-6 py-3 text-sm text-gray-600">{new Date(tx.created_at).toLocaleDateString()}</td>
                      <td className="px-6 py-3 text-sm text-gray-600">{new Date(tx.created_at).toLocaleTimeString()}</td>
                      <td className="px-6 py-3 font-medium text-gray-900">{(tx as any).products?.name || 'Unknown'}</td>
                      <td className="px-6 py-3 text-sm text-gray-600">{(tx as any).stores?.name_en || '-'}</td>
                      <td className="px-6 py-3 font-bold text-emerald-600">+{tx.quantity}</td>
                      <td className="px-6 py-3 text-sm font-medium text-gray-900">
                        NAD {((tx.quantity * (tx as any).stores?.store_price) || 0).toFixed(2)}
                      </td>
                      <td className="px-6 py-3 text-sm text-gray-500">{tx.reference_number || '-'}</td>
                      <td className="px-6 py-3 text-sm">
                        {(tx as any).user_profiles?.full_name || (tx as any).user_profiles?.email || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* BULK RECEIVE */}
      {view === 'receive-bulk' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Package className="w-6 h-6 text-emerald-600" />
              Stock Receive History
            </h2>
            <button
              onClick={openBulkReceiveModal}
              className="px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 flex items-center gap-1"
            >
              <Plus className="w-4 h-4" /> New Stock Receive
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by receive number or received by..."
              value={bulkReceiveSearch}
              onChange={e => setBulkReceiveSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl"
            />
          </div>

          {/* Bulk Receives List */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            {bulkReceives.length === 0 ? (
              <div className="p-12 text-center text-gray-500">
                <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p>No stock receives found</p>
                <p className="text-sm mt-1">Click "New Stock Receive" to create one</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Receive #</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Received By</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Items</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Total Qty</th>
                      {isAdmin && <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Total Cost</th>}
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulkReceives
                      .filter(r =>
                        !bulkReceiveSearch ||
                        r.receive_number.toLowerCase().includes(bulkReceiveSearch.toLowerCase()) ||
                        (r.user_profiles?.full_name && r.user_profiles.full_name.toLowerCase().includes(bulkReceiveSearch.toLowerCase())) ||
                        (r.user_profiles?.email && r.user_profiles.email.toLowerCase().includes(bulkReceiveSearch.toLowerCase()))
                      )
                      .map(record => (
                        <tr key={record.id} className="hover:bg-slate-50">
                          <td className="px-6 py-4 font-medium text-gray-900">{record.receive_number}</td>
                          <td className="px-6 py-4 text-sm text-gray-600">{record.store_name || '-'}</td>
                          <td className="px-6 py-4 text-sm text-gray-600">{record.user_profiles?.full_name || record.user_profiles?.email || '-'}</td>
                          <td className="px-6 py-4 text-sm text-gray-600">{record.item_count} item(s)</td>
                          <td className="px-6 py-4 text-sm font-medium text-emerald-600">{record.total_quantity}</td>
                          {isAdmin && <td className="px-6 py-4 text-sm font-medium">NAD {record.total_cost.toFixed(2)}</td>}
                          <td className="px-6 py-4 text-sm text-gray-600">{new Date(record.created_at).toLocaleDateString()}</td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleViewBulkReceiveDetails(record)}
                                className="text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded hover:bg-emerald-200"
                              >
                                View
                              </button>
                              <button
                                onClick={() => exportSingleReceiveToPDF(record)}
                                className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                                title="Export PDF"
                              >
                                PDF
                              </button>
                              <button
                                onClick={() => exportSingleReceiveToExcel(record)}
                                className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200"
                                title="Export Excel"
                              >
                                Excel
                              </button>
                              {isAdmin && (
                                <>
                                  <button
                                    onClick={() => handleEditBulkReceive(record)}
                                    className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    onClick={() => handleDeleteBulkReceive(record)}
                                    className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                                  >
                                    Delete
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDER REQUESTS */}
      {view === 'order-requests' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <FileText className="w-6 h-6 text-amber-600" />
              Order Requests
            </h2>
            <button
              onClick={() => {
                // Pre-select user's assigned store
                if (userProfile?.store_id) {
                  setOrderRequestStore(userProfile.store_id);
                }
                setShowOrderRequestModal(true);
              }}
              className="px-4 py-2 bg-amber-600 text-white rounded-xl hover:bg-amber-700 flex items-center gap-1"
            >
              <Plus className="w-4 h-4" /> New Order Request
            </button>
          </div>

          {/* Order Requests List */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            {orderRequests.length === 0 ? (
              <div className="p-12 text-center text-gray-500">
                <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p>No order requests found</p>
                <p className="text-sm mt-1">Create a new order request to request stock from admin</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Request #</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Items</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Requested By</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orderRequests.map(request => (
                      <tr key={request.id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 font-medium text-gray-900">{request.request_number}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {stores.find(s => s.id === request.store_id)?.name_en || '-'}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                            request.status === 'approved' ? 'bg-emerald-100 text-emerald-700' :
                            request.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                            request.status === 'rejected' ? 'bg-red-100 text-red-700' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {request.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {request.items?.length || 0} item(s)
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {(request as any).user_profiles?.full_name || (request as any).user_profiles?.email || '-'}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {new Date(request.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-1 flex-wrap">
                            <button
                              onClick={() => handleViewOrderRequestDetails(request)}
                              className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                            >
                              View
                            </button>
                            <button
                              onClick={() => exportOrderRequestToCSV(request)}
                              className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200"
                            >
                              CSV
                            </button>
                            <button
                              onClick={() => exportOrderRequestToPDF(request)}
                              className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                            >
                              PDF
                            </button>
                            {isAdmin && request.status === 'pending' && (
                              <>
                                <button
                                  onClick={() => handleApproveOrderRequest(request.id)}
                                  className="text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded hover:bg-emerald-200"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => handleRejectOrderRequest(request.id)}
                                  className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STOCK TRANSFER */}
      {view === 'transfer' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <ArrowRightLeft className="w-6 h-6 text-blue-600" />
              Stock Transfers
            </h2>
            <button
              onClick={() => setShowTransferModal(true)}
              className="px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 flex items-center gap-1"
            >
              <Plus className="w-4 h-4" /> New Transfer
            </button>
          </div>

          {/* Transfers List */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            {transfers.length === 0 ? (
              <div className="p-12 text-center text-gray-500">
                <ArrowRightLeft className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p>No transfers found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Transfer #</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">From</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">To</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Items</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transfers.map(transfer => (
                      <tr key={transfer.id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 font-medium text-gray-900">{transfer.transfer_number}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{(transfer as any).from_store?.name_en || '-'}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{(transfer as any).to_store?.name_en || '-'}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {transfer.items?.length || 0} item(s)
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                            transfer.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                            transfer.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                            transfer.status === 'cancelled' ? 'bg-red-100 text-red-700' :
                            'bg-blue-100 text-blue-700'
                          }`}>
                            {transfer.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">{new Date(transfer.created_at).toLocaleDateString()}</td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleViewTransferDetails(transfer)}
                              className="text-xs px-2 py-1 bg-slate-100 text-slate-700 rounded hover:bg-slate-200"
                            >
                              View
                            </button>
                            {(transfer as any).is_reviewed && (
                              <span className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded-full">
                                Reviewed
                              </span>
                            )}
                            {transfer.status === 'pending' && (
                              <>
                                <button
                                  onClick={() => handleCompleteTransfer(transfer.id)}
                                  className="text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded hover:bg-emerald-200"
                                >
                                  Complete
                                </button>
                                <button
                                  onClick={() => {
                                    const reason = prompt('Enter cancellation reason:');
                                    if (reason) handleCancelTransfer(transfer.id, reason);
                                  }}
                                  className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                            {isAdmin && !transfer.is_reviewed && transfer.status === 'completed' && (
                              <button
                                onClick={() => {
                                  setSelectedTransfer(transfer);
                                  setShowTransferReviewModal(true);
                                }}
                                className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                              >
                                Review
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STOCK ADJUSTMENTS */}
      {view === 'adjustments' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Edit3 className="w-6 h-6 text-purple-600" />
              Manual Stock Adjustments
            </h2>
            <button
              onClick={() => setShowAdjustmentModal(true)}
              className="px-4 py-2 bg-purple-600 text-white rounded-xl hover:bg-purple-700 flex items-center gap-1"
            >
              <Plus className="w-4 h-4" /> New Adjustment
            </button>
          </div>

          {/* Adjustments List */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            {adjustments.length === 0 ? (
              <div className="p-12 text-center text-gray-500">
                <Edit3 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p>No adjustments found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Adj #</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Type</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Before → After</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Reason</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adjustments.map(adj => (
                      <tr key={adj.id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 font-medium text-gray-900">{adj.adjustment_number}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{(adj as any).products?.name || '-'}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{(adj as any).stores?.name_en || '-'}</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                            adj.adjustment_type === 'increase' ? 'bg-emerald-100 text-emerald-700' :
                            adj.adjustment_type === 'decrease' ? 'bg-red-100 text-red-700' :
                            'bg-purple-100 text-purple-700'
                          }`}>
                            {adj.adjustment_type}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm">{adj.quantity_before} → {adj.quantity_after}</td>
                        <td className="px-6 py-4 text-sm text-gray-500">{adj.reason || '-'}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{new Date(adj.created_at).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STOCK COUNTING */}
      {view === 'stock-count' && (
        <div className="space-y-6">
          {!currentSession ? (
            <>
              <div className="flex justify-between items-center">
                <h2 className="text-xl font-bold flex items-center gap-2">
                  <ClipboardCheck className="w-6 h-6 text-indigo-600" />
                  Stock Counting (Physical Inventory)
                </h2>
                <button
                  onClick={() => {
                    if (!isAdmin && userProfile?.store_id) {
                      setCountStore(userProfile.store_id);
                    } else if (!isAdmin && stores.length > 0) {
                      setCountStore(stores[0].id);
                    }
                    setShowNewSessionModal(true);
                  }}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" /> New Count Session
                </button>
              </div>

              {/* Sessions List */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                {stockCountSessions.length === 0 ? (
                  <div className="p-12 text-center text-gray-500">
                    <ClipboardCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                    <p>No stock count sessions found</p>
                    <p className="text-sm mt-1">Create a new session to start counting stock</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Session #</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Category</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stockCountSessions.map(session => (
                          <tr key={session.id} className="hover:bg-slate-50">
                            <td className="px-6 py-4 font-medium text-gray-900">{session.session_number}</td>
                            <td className="px-6 py-4 text-sm text-gray-600">{(session as any).stores?.name_en || '-'}</td>
                            <td className="px-6 py-4 text-sm">
                              {session.notes && session.notes.includes('Category:') ? (
                                <span className="px-2 py-1 text-xs bg-purple-100 text-purple-700 rounded-full">
                                  {session.notes.replace('Category: ', '')}
                                </span>
                              ) : (
                                <span className="px-2 py-1 text-xs bg-slate-100 text-slate-600 rounded-full">
                                  All
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4">
                              <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                                session.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                                session.status === 'approved' ? 'bg-blue-100 text-blue-700' :
                                session.status === 'pending_approval' ? 'bg-amber-100 text-amber-700' :
                                session.status === 'rejected' ? 'bg-red-100 text-red-700' :
                                'bg-slate-100 text-slate-700'
                              }`}>
                                {session.status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                              {new Date(session.created_at).toLocaleDateString()}
                            </td>
                            <td className="px-6 py-4">
                              <button
                                onClick={async () => {
                                  setCurrentSession(session);
                                  fetchCountEntries(session.id);
                                }}
                                className="text-primary-600 hover:text-primary-700 text-sm"
                              >
                                View / Count
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Counting Interface */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <button
                      onClick={handleBackToSessions}
                      className="text-gray-600 hover:text-gray-900"
                    >
                      ← Back to Sessions
                    </button>
                    <h2 className="text-xl font-bold">
                      {currentSession.session_number} - {(currentSession as any).stores?.name_en}
                    </h2>
                    <span className={`px-3 py-1 text-sm font-semibold rounded-full ${
                      currentSession.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                      currentSession.status === 'approved' ? 'bg-blue-100 text-blue-700' :
                      currentSession.status === 'pending_approval' ? 'bg-amber-100 text-amber-700' :
                      currentSession.status === 'rejected' ? 'bg-red-100 text-red-700' :
                      'bg-slate-100 text-slate-700'
                    }`}>
                      {currentSession.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {(currentSession.status === 'draft' || currentSession.status === 'in_progress') && (
                      <button
                        onClick={generateVarianceReport}
                        className="px-4 py-2 bg-slate-600 text-white rounded-xl hover:bg-slate-700 flex items-center gap-1"
                      >
                        <FileText className="w-4 h-4" /> Variance Report
                      </button>
                    )}
                    <button
                      onClick={exportToCSV}
                      className="px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 flex items-center gap-1"
                    >
                      <Download className="w-4 h-4" /> Export CSV
                    </button>
                    <button
                      onClick={exportToPDF}
                      className="px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 flex items-center gap-1"
                    >
                      <FileText className="w-4 h-4" /> Export PDF
                    </button>
                    {(currentSession.status === 'draft' || currentSession.status === 'in_progress') && (
                      <button
                        onClick={handleSubmitForReview}
                        className="px-4 py-2 bg-amber-600 text-white rounded-xl hover:bg-amber-700 flex items-center gap-1"
                      >
                        <UserCheck className="w-4 h-4" /> Submit for Approval
                      </button>
                    )}
                    {currentSession.status === 'pending_approval' && userProfile?.role === 'admin' && (
                      <>
                        <button
                          onClick={handleApproveCount}
                          className="px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 flex items-center gap-1"
                        >
                          <CheckCircle className="w-4 h-4" /> Approve
                        </button>
                        <button
                          onClick={handleRejectCount}
                          className="px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 flex items-center gap-1"
                        >
                          <XCircle className="w-4 h-4" /> Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Summary Cards */}
                {countSummary && (
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                    <div className="bg-white p-4 rounded-xl border border-slate-200">
                      <p className="text-sm text-gray-500">Total Products</p>
                      <p className="text-2xl font-bold">{countSummary.total_products}</p>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-200">
                      <p className="text-sm text-gray-500">Counted</p>
                      <p className="text-2xl font-bold text-blue-600">{countSummary.counted_products}</p>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-200">
                      <p className="text-sm text-gray-500">Matched</p>
                      <p className="text-2xl font-bold text-emerald-600">{countSummary.matched_count}</p>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-200">
                      <p className="text-sm text-gray-500">Missing</p>
                      <p className="text-2xl font-bold text-red-600">{countSummary.missing_count}</p>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-200">
                      <p className="text-sm text-gray-500">Surplus</p>
                      <p className="text-2xl font-bold text-amber-600">{countSummary.surplus_count}</p>
                    </div>
                  </div>
                )}

                {/* Search */}
                <div className="relative max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input 
                    type="text" 
                    placeholder="Search products..." 
                    value={countSearchQuery}
                    onChange={e => setCountSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl" 
                  />
                </div>

                {/* Variance Report View */}
                {showVarianceReport ? (
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="p-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                      <h3 className="font-bold text-amber-800">Variance Report</h3>
                      <button
                        onClick={() => setShowVarianceReport(false)}
                        className="text-amber-600 hover:text-amber-800"
                      >
                        ← Back to Counting
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Barcode</th>
                            {isAdmin && <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">System Qty</th>}
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Counted Qty</th>
                            {isAdmin && <>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Variance</th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                            </>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {countEntries
                            .filter(e => e.products?.name?.toLowerCase().includes(countSearchQuery.toLowerCase()))
                            .filter(e => e.variance !== 0 && e.variance !== null)
                            .map(entry => (
                            <tr key={entry.id} className="hover:bg-slate-50">
                              <td className="px-6 py-4 font-medium text-gray-900">
                                {entry.products?.name}
                              </td>
                              <td className="px-6 py-4 text-sm text-gray-500">
                                {entry.products?.barcode || '-'}
                              </td>
                              {isAdmin && <td className="px-6 py-4">{entry.system_quantity}</td>}
                              <td className="px-6 py-4">{entry.counted_quantity ?? '-'}</td>
                              {isAdmin && <>
                              <td className="px-6 py-4">
<span className={`font-bold ${(entry.variance ?? 0) > 0 ? 'text-amber-600' : 'text-red-600'}`}>
{(entry.variance ?? 0) > 0 ? '+' : ''}{entry.variance ?? 0}
</span>
                              </td>
                              <td className="px-6 py-4">
<span className={`px-2 py-1 text-xs font-semibold rounded-full ${
(entry.variance ?? 0) === 0 ? 'bg-emerald-100 text-emerald-700' :
(entry.variance ?? 0) > 0 ? 'bg-amber-100 text-amber-700' :
'bg-red-100 text-red-700'
}`}>
{(entry.variance ?? 0) === 0 ? 'Matched' : (entry.variance ?? 0) > 0 ? 'Surplus' : 'Missing'}
</span>
                              </td>
                              </>}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  /* Counting Table */
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Barcode</th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Category</th>
                            {isAdmin && <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">System Qty</th>}
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Counted Qty</th>
                            {isAdmin && <>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Variance</th>
                            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                            </>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {countEntries
                            .filter(e => e.products?.name?.toLowerCase().includes(countSearchQuery.toLowerCase()))
                            .map(entry => {
                              const variance = entry.counted_quantity !== null 
                                ? entry.counted_quantity - entry.system_quantity 
                                : null;
                              return (
                              <tr key={entry.id} className={`hover:bg-slate-50 ${variance !== null && variance !== 0 ? 'bg-amber-50' : ''}`}>
                                <td className="px-6 py-4 font-medium text-gray-900">
                                  {entry.products?.name}
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-500">
                                  {entry.products?.barcode || '-'}
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-500">
                                  {entry.products?.category || '-'}
                                </td>
                                {isAdmin && <td className="px-6 py-4">{entry.system_quantity}</td>}
                                <td className="px-6 py-4">
                                  {currentSession.status === 'draft' || currentSession.status === 'in_progress' ? (
                                    <input
                                      type="number"
                                      min="0"
                                      value={entry.counted_quantity ?? ''}
                                      onChange={e => handleUpdateCount(entry.id, e.target.value ? parseInt(e.target.value) : null)}
                                      className="w-24 px-3 py-2 border border-slate-200 rounded-lg text-sm"
                                      placeholder="Enter count"
                                    />
                                  ) : (
                                    <span className="font-medium">{entry.counted_quantity ?? '-'}</span>
                                  )}
                                </td>
                                {isAdmin && <>
                                <td className="px-6 py-4">
                                  {variance !== null ? (
                                    <span className={`font-bold ${
                                      variance === 0 ? 'text-emerald-600' :
                                      variance > 0 ? 'text-amber-600' : 'text-red-600'
                                    }`}>
                                      {variance > 0 ? '+' : ''}{variance}
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">-</span>
                                  )}
                                </td>
                                <td className="px-6 py-4">
                                  {entry.is_counted ? (
                                    <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                                      variance === 0 ? 'bg-emerald-100 text-emerald-700' :
                                      variance && variance > 0 ? 'bg-amber-100 text-amber-700' :
                                      'bg-red-100 text-red-700'
                                    }`}>
                                      {variance === 0 ? 'Matched' : variance && variance > 0 ? 'Surplus' : 'Missing'}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-1 text-xs font-semibold rounded-full bg-slate-100 text-slate-600">
                                      Not counted
                                    </span>
                                  )}
                                </td>
                                </>}
                              </tr>
                            )})}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TRANSACTION HISTORY */}
      {view === 'history' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" /></div>
          ) : transactions.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <History className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p>No transactions found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Type</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Qty</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Before → After</th>
                    {isAdmin && <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Cost</th>}
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Supplier / Ref</th>
                    {isAdmin && <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Received By</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map(tx => (
                    <tr key={tx.id} className="hover:bg-slate-50">
                      <td className="px-6 py-3 text-sm text-gray-600">{new Date(tx.created_at).toLocaleString()}</td>
                      <td className="px-6 py-3">{getTypeBadge(tx.transaction_type)}</td>
                      <td className="px-6 py-3 font-medium text-gray-900">{(tx as any).products?.name || 'Unknown'}</td>
                      <td className="px-6 py-3 text-sm text-gray-600">{(tx as any).stores?.name_en || '-'}</td>
                      <td className="px-6 py-3 font-bold text-emerald-600">+{tx.quantity}</td>
                      <td className="px-6 py-3 text-sm">{tx.previous_quantity} → {tx.new_quantity}</td>
                      {isAdmin && <td className="px-6 py-3 text-sm">NAD {(tx.total_cost || 0).toFixed(2)}</td>}
                      <td className="px-6 py-3 text-sm text-gray-500">
                        {tx.supplier_name && <div>{tx.supplier_name}</div>}
                        {tx.reference_number && <div className="text-xs text-gray-400">Ref: {tx.reference_number}</div>}
                      </td>
                      {isAdmin && <td className="px-6 py-3 text-sm">
                        {(tx as any).user_profiles?.full_name || (tx as any).user_profiles?.email || '-'}
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!loading && totalPages > 1 && (
            <div className="px-6 py-4 border-t flex items-center justify-between">
              <p className="text-sm text-gray-600">Page {currentPage} of {totalPages}</p>
              <div className="flex gap-2">
                <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                  className="p-2 border rounded-lg hover:bg-slate-100 disabled:opacity-40"><ChevronLeft className="w-5 h-5" /></button>
                <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                  className="p-2 border rounded-lg hover:bg-slate-100 disabled:opacity-40"><ChevronRight className="w-5 h-5" /></button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ITEM MOVEMENT CARD */}
      {view === 'item-movement' && isAdmin && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-xl font-bold flex items-center gap-2 mb-4">
              <Calendar className="w-6 h-6 text-indigo-600" />
              Item Movement Card
            </h2>
            
            {/* Filters */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Store <span className="text-red-500">*</span></label>
                <select 
                  value={movementStore} 
                  onChange={e => setMovementStore(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
                >
                  <option value="">Select store...</option>
                  {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                </select>
              </div>
              
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Product <span className="text-red-500">*</span></label>
                <select 
                  value={movementProduct} 
                  onChange={e => setMovementProduct(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
                >
                  <option value="">Select product...</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">From Date <span className="text-red-500">*</span></label>
                <input 
                  type="date" 
                  value={movementFromDate}
                  onChange={e => setMovementFromDate(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
                />
              </div>
              
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">To Date <span className="text-red-500">*</span></label>
                <input 
                  type="date" 
                  value={movementToDate}
                  onChange={e => setMovementToDate(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
                />
              </div>
              
              <div className="flex items-end">
                <button 
                  onClick={fetchItemMovement}
                  disabled={movementLoading || !movementStore || !movementProduct || !movementFromDate || !movementToDate}
                  className="w-full px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {movementLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Generate Report
                </button>
              </div>
            </div>

            {/* Summary Cards */}
            {movementData.length > 0 && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                <div className="bg-slate-50 p-4 rounded-xl">
                  <p className="text-sm text-gray-500">Opening Balance</p>
                  <p className="text-2xl font-bold">{openingBalance}</p>
                </div>
                <div className="bg-emerald-50 p-4 rounded-xl">
                  <p className="text-sm text-gray-500">Total In</p>
                  <p className="text-2xl font-bold text-emerald-600">
                    +{movementData.filter(m => m.quantity > 0).reduce((sum, m) => sum + m.quantity, 0)}
                  </p>
                </div>
                <div className="bg-red-50 p-4 rounded-xl">
                  <p className="text-sm text-gray-500">Total Out</p>
                  <p className="text-2xl font-bold text-red-600">
                    {movementData.filter(m => m.quantity < 0).reduce((sum, m) => sum + m.quantity, 0)}
                  </p>
                </div>
                <div className="bg-blue-50 p-4 rounded-xl">
                  <p className="text-sm text-gray-500">Closing Balance</p>
                  <p className="text-2xl font-bold text-blue-600">
                    {movementData.length > 0 ? movementData[movementData.length - 1].balance : 0}
                  </p>
                </div>
              </div>
            )}

            {/* Movement Table */}
            {movementLoading ? (
              <div className="p-12 text-center">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
                <p className="text-gray-500 mt-2">Loading movement data...</p>
              </div>
            ) : movementData.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Type</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Reference</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Qty In</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Qty Out</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Notes</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movementData.map((m, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {new Date(m.date).toLocaleDateString()} {new Date(m.date).toLocaleTimeString()}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                            m.type === 'Receive' ? 'bg-emerald-100 text-emerald-700' :
                            m.type === 'Sale' ? 'bg-red-100 text-red-700' :
                            m.type === 'Sale Return' ? 'bg-amber-100 text-amber-700' :
                            m.type === 'Transfer In' ? 'bg-blue-100 text-blue-700' :
                            m.type === 'Transfer Out' ? 'bg-orange-100 text-orange-700' :
                            'bg-purple-100 text-purple-700'
                          }`}>
                            {m.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">{m.reference}</td>
                        <td className="px-4 py-3 text-right text-emerald-600 font-medium">
                          {m.quantity > 0 ? '+' + m.quantity : '-'}
                        </td>
                        <td className="px-4 py-3 text-right text-red-600 font-medium">
                          {m.quantity < 0 ? m.quantity : '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-gray-900">{m.balance}</td>
                        <td className="px-4 py-3 text-sm text-gray-500">{m.notes || '-'}</td>
                        <td className="px-4 py-3 text-sm text-gray-500">{m.user}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-12 text-center text-gray-500">
                <Calendar className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p>Select store, product and date range to view movement</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Product Modal */}
      {showNewProduct && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900">Create New Product</h3>
              <button onClick={() => { setShowNewProduct(false); resetNewProductForm(); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Product Name <span className="text-red-500">*</span></label>
                <input type="text" value={newProductName} onChange={e => setNewProductName(e.target.value)}
                  placeholder="Enter product name" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Barcode</label>
                <input type="text" value={newProductBarcode} onChange={e => setNewProductBarcode(e.target.value)}
                  placeholder="Enter barcode (optional)" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Category</label>
                <select value={newProductCategory} onChange={e => setNewProductCategory(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl">
                  <option value="">Select category...</option>
                  {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Purchase Cost (NAD)</label>
                  <input type="number" min="0" step="0.01" value={newProductCost} onChange={e => setNewProductCost(e.target.value)}
                    placeholder="0.00" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Sale Price (NAD)</label>
                  <input type="number" min="0" step="0.01" value={newProductPrice} onChange={e => setNewProductPrice(e.target.value)}
                    placeholder="0.00" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Initial Stock Quantity</label>
                  <input type="number" min="0" value={newProductQty} onChange={e => setNewProductQty(e.target.value)}
                    placeholder="0" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Min Stock Alert</label>
                  <input type="number" min="0" value={newProductMinStock} onChange={e => setNewProductMinStock(e.target.value)}
                    placeholder="5" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
                  <p className="text-xs text-gray-500 mt-1">Alert when stock falls below</p>
                </div>
              </div>

              <button
                onClick={handleCreateProductWithStock}
                disabled={creatingProduct || !newProductName.trim()}
                className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white py-3 rounded-xl font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {creatingProduct ? <Loader2 className="w-5 h-5 animate-spin" /> : <Plus className="w-5 h-5" />}
                {creatingProduct ? 'Creating...' : 'Create Product'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Transfer Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-blue-600" />
                Create Stock Transfer
              </h3>
              <button onClick={() => { setShowTransferModal(false); setTransferItems([]); setTransferNotes(''); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">From Store <span className="text-red-500">*</span></label>
                  <select value={transferFromStore} onChange={e => setTransferFromStore(e.target.value)}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl">
                    <option value="">Select source store...</option>
                    {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">To Store <span className="text-red-500">*</span></label>
                  <select value={transferToStore} onChange={e => setTransferToStore(e.target.value)}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl">
                    <option value="">Select destination store...</option>
                    {transferStores.filter(s => s.id !== transferFromStore).map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-semibold text-gray-700">Transfer Items</label>
                  <button
                    onClick={addTransferItem}
                    className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Add Item
                  </button>
                </div>
                {transferItems.length === 0 ? (
                  <div className="p-8 text-center text-gray-500 border border-dashed border-slate-200 rounded-xl">
                    <ArrowRightLeft className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p>No items added</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {transferItems.map((item, index) => (
                      <div key={item.id} className="flex items-center gap-2 p-3 border border-slate-200 rounded-xl">
                        <span className="text-sm text-gray-500 w-6">{index + 1}.</span>
                        <select value={item.product_id} onChange={e => updateTransferItem(item.id, 'product_id', e.target.value)}
                          className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm">
                          <option value="">Select product...</option>
                          {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        <input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={e => updateTransferItem(item.id, 'quantity', parseInt(e.target.value) || 0)}
                          placeholder="Qty"
                          className="w-20 px-3 py-2 border border-slate-200 rounded-lg text-sm"
                        />
                        <button onClick={() => removeTransferItem(item.id)} className="p-2 text-red-500 hover:bg-red-50 rounded-lg">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Notes</label>
                <textarea value={transferNotes} onChange={e => setTransferNotes(e.target.value)}
                  placeholder="Optional notes about this transfer"
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" rows={2} />
              </div>

              <button
                onClick={handleCreateTransfer}
                disabled={transferProcessing || transferItems.length === 0}
                className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white py-3 rounded-xl font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {transferProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
                {transferProcessing ? 'Creating...' : 'Create Transfer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {showAdjustmentModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-purple-600" />
                Manual Stock Adjustment
              </h3>
              <button onClick={() => { setShowAdjustmentModal(false); setAdjustProduct(''); setAdjustQty(''); setAdjustReason(''); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Product <span className="text-red-500">*</span></label>
                <select value={adjustProduct} onChange={e => setAdjustProduct(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl">
                  <option value="">Select product...</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Store <span className="text-red-500">*</span></label>
                <select value={adjustStore} onChange={e => setAdjustStore(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl">
                  <option value="">Select store...</option>
                  {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Adjustment Type <span className="text-red-500">*</span></label>
                <div className="grid grid-cols-3 gap-2">
                  {(['increase', 'decrease', 'set'] as const).map(type => (
                    <button
                      key={type}
                      onClick={() => setAdjustType(type)}
                      className={`px-4 py-2.5 rounded-xl text-sm font-medium capitalize transition-all ${
                        adjustType === type
                          ? type === 'increase' ? 'bg-emerald-100 text-emerald-700 border-2 border-emerald-500'
                            : type === 'decrease' ? 'bg-red-100 text-red-700 border-2 border-red-500'
                            : 'bg-purple-100 text-purple-700 border-2 border-purple-500'
                          : 'bg-slate-100 text-gray-600 border-2 border-transparent hover:bg-slate-200'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  {adjustType === 'set' ? 'New Stock Quantity' : 'Quantity'} <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  value={adjustQty}
                  onChange={e => setAdjustQty(e.target.value)}
                  placeholder={adjustType === 'set' ? 'Enter new stock quantity' : 'Enter quantity to add/subtract'}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Reason</label>
                <textarea value={adjustReason} onChange={e => setAdjustReason(e.target.value)}
                  placeholder="Reason for adjustment (required for auditing)"
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" rows={2} />
              </div>

              <button
                onClick={handleCreateAdjustment}
                disabled={adjustProcessing || !adjustProduct || !adjustStore || !adjustQty}
                className="w-full flex items-center justify-center gap-2 bg-purple-600 text-white py-3 rounded-xl font-semibold hover:bg-purple-700 disabled:opacity-50"
              >
                {adjustProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
                {adjustProcessing ? 'Processing...' : 'Apply Adjustment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Stock Count Session Modal */}
      {showNewSessionModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b sticky top-0 bg-white">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-indigo-600" />
                New Stock Count Session
              </h3>
              <button onClick={() => { setShowNewSessionModal(false); setCountStore(''); setCountNotes(''); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Store <span className="text-red-500">*</span></label>
                {isAdmin ? (
                  <select value={countStore} onChange={e => setCountStore(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                    <option value="">Select store...</option>
                    {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                  </select>
                ) : (
                  <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-sm text-gray-700">
                    {stores.find(s => s.id === userProfile?.store_id)?.name_en || 'Your assigned store'}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Category Filter</label>
                <select value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                  <option value="">All Categories</option>
                  {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
                <p className="text-xs text-gray-500 mt-1">
                  {selectedCategory 
                    ? `Only products in "${selectedCategory}" will be counted`
                    : 'All products in the store will be counted'
                  }
                </p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Notes</label>
                <textarea value={countNotes} onChange={e => setCountNotes(e.target.value)}
                  placeholder="Optional notes..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" rows={2} />
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs">
                <h4 className="font-semibold text-amber-800 mb-1">⚠️ Real-time Stock Changes:</h4>
                <ul className="text-amber-700 space-y-0.5">
                  <li>• Snapshot of stock is taken at session start</li>
                  <li>• Variance = your count - snapshot</li>
                  <li>• Sales/receives during counting won't affect variance</li>
                </ul>
              </div>

              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs">
                <h4 className="font-semibold text-indigo-800 mb-1">How it works:</h4>
                <ul className="text-indigo-700 space-y-0.5">
                  <li>1. Count physical stock for each product</li>
                  <li>2. Compare counted vs snapshot (variance)</li>
                  <li>3. Submit for admin approval</li>
                  <li>4. Approved counts update system stock</li>
                </ul>
              </div>

              <button
                onClick={() => {
                  handleCreateCountSession();
                  setSelectedCategory(''); // Clear category after creating
                }}
                disabled={creatingSession || !countStore}
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 text-white py-2.5 rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-50 text-sm"
              >
                {creatingSession ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />}
                {creatingSession ? 'Creating...' : 'Start Count Session'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Request Modal */}
      {showOrderRequestModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-amber-600" />
                Create Order Request
              </h3>
              <button onClick={() => { setShowOrderRequestModal(false); setOrderRequestItems([]); setOrderRequestNotes(''); setOrderRequestCategory(''); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Store <span className="text-red-500">*</span></label>
                  <select value={orderRequestStore} onChange={e => setOrderRequestStore(e.target.value)}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl">
                    <option value="">Select store...</option>
                    {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Category Filter</label>
                  <select value={orderRequestCategory} onChange={e => setOrderRequestCategory(e.target.value)}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl">
                    <option value="">All Categories</option>
                    {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
              </div>

              {/* Quick Add Buttons */}
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    if (!orderRequestStore) {
                      alert('Please select a store first');
                      return;
                    }
                    // Get low stock items for the selected store
                    const allProductStock = await db.product_stock
                      .where('store_id').equals(orderRequestStore)
                      .toArray();
                    const psProductIds = [...new Set(allProductStock.map(s => s.product_id).filter(Boolean))];
                    const psProducts = psProductIds.length > 0 ? await db.products.where('id').anyOf(psProductIds).toArray() : [];
                    
                    if (allProductStock && allProductStock.length > 0) {
                      let filtered = allProductStock.filter(s => {
                        const prod = psProducts.find(p => p.id === s.product_id);
                        return s.stock_quantity <= (prod?.min_stock_alert || 5);
                      });
                      
                      if (orderRequestCategory) {
                        filtered = filtered.filter(s => {
                          const prod = psProducts.find(p => p.id === s.product_id);
                          return prod?.category === orderRequestCategory;
                        });
                      }
                      
                      filtered = filtered.slice(0, 10);
                      
                      const lowStockItems = filtered.map(s => {
                        const prod = psProducts.find(p => p.id === s.product_id);
                        return {
                          id: Date.now().toString() + Math.random(),
                          product_id: s.product_id,
                          quantity: String(Math.max(1, (prod?.min_stock_alert || 5) - s.stock_quantity + 10)),
                          unit_cost: '',
                          product_name: prod?.name || '',
                        };
                      });
                      setOrderRequestItems([...orderRequestItems, ...lowStockItems]);
                    }
                  }}
                  className="px-3 py-1.5 bg-amber-500 text-white text-sm rounded-lg hover:bg-amber-600 flex items-center gap-1"
                >
                  <AlertTriangle className="w-4 h-4" /> Add Low Stock
                </button>
                <button
                  onClick={async () => {
                    if (!orderRequestStore) {
                      alert('Please select a store first');
                      return;
                    }
                    // Get out of stock items for the selected store
                    const allOutStock = await db.product_stock
                      .where('store_id').equals(orderRequestStore)
                      .filter(s => s.stock_quantity <= 0)
                      .toArray();
                    const oosProductIds = [...new Set(allOutStock.map(s => s.product_id).filter(Boolean))];
                    const oosProducts = oosProductIds.length > 0 ? await db.products.where('id').anyOf(oosProductIds).toArray() : [];
                    
                    if (allOutStock && allOutStock.length > 0) {
                      let filtered = allOutStock;
                      
                      if (orderRequestCategory) {
                        filtered = filtered.filter(s => {
                          const prod = oosProducts.find(p => p.id === s.product_id);
                          return prod?.category === orderRequestCategory;
                        });
                      }
                      
                      filtered = filtered.slice(0, 10);
                      
                      const outOfStockItems = filtered.map(s => {
                        const prod = oosProducts.find(p => p.id === s.product_id);
                        return {
                          id: Date.now().toString() + Math.random(),
                          product_id: s.product_id,
                          quantity: String(Math.max(10, (prod?.min_stock_alert || 5) * 2)),
                          unit_cost: '',
                          product_name: prod?.name || '',
                        };
                      });
                      setOrderRequestItems([...orderRequestItems, ...outOfStockItems]);
                    }
                  }}
                  className="px-3 py-1.5 bg-red-500 text-white text-sm rounded-lg hover:bg-red-600 flex items-center gap-1"
                >
                  <AlertTriangle className="w-4 h-4" /> Add Out of Stock
                </button>
              </div>

              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-semibold text-gray-700">Order Items</label>
                  <button
                    onClick={() => setOrderRequestItems([...orderRequestItems, { id: Date.now().toString(), product_id: '', quantity: '', unit_cost: '', product_name: '' }])}
                    className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Add Item
                  </button>
                </div>
                {orderRequestItems.length === 0 ? (
                  <div className="p-8 text-center text-gray-500 border border-dashed border-slate-200 rounded-xl">
                    <Package className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p>No items added</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {orderRequestItems.map((item, index) => (
                      <div key={item.id} className="flex items-center gap-2 p-3 border border-slate-200 rounded-xl">
                        <span className="text-sm text-gray-500 w-6">{index + 1}.</span>
                        <select value={item.product_id} onChange={e => {
                          const updated = [...orderRequestItems];
                          updated[index].product_id = e.target.value;
                          const product = products.find(p => p.id === e.target.value);
                          if (product) updated[index].product_name = product.name;
                          setOrderRequestItems(updated);
                        }}
                          className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm">
                          <option value="">Select product...</option>
                          {products
                            .filter(p => !orderRequestCategory || p.category === orderRequestCategory)
                            .map(p => <option key={p.id} value={p.id}>{p.name} {p.barcode ? `(${p.barcode})` : ''}</option>)}
                        </select>
                        <input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={e => {
                            const updated = [...orderRequestItems];
                            updated[index].quantity = e.target.value;
                            setOrderRequestItems(updated);
                          }}
                          placeholder="Qty"
                          className="w-20 px-3 py-2 border border-slate-200 rounded-lg text-sm"
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.unit_cost}
                          onChange={e => {
                            const updated = [...orderRequestItems];
                            updated[index].unit_cost = e.target.value;
                            setOrderRequestItems(updated);
                          }}
                          placeholder="Cost"
                          className="w-24 px-3 py-2 border border-slate-200 rounded-lg text-sm"
                        />
                        <button onClick={() => setOrderRequestItems(orderRequestItems.filter(i => i.id !== item.id))} className="p-2 text-red-500 hover:bg-red-50 rounded-lg">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Notes</label>
                <textarea value={orderRequestNotes} onChange={e => setOrderRequestNotes(e.target.value)}
                  placeholder="Optional notes about this order request"
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" rows={2} />
              </div>

              <button
                onClick={handleCreateOrderRequest}
                disabled={orderRequestProcessing || orderRequestItems.length === 0}
                className="w-full flex items-center justify-center gap-2 bg-amber-600 text-white py-3 rounded-xl font-semibold hover:bg-amber-700 disabled:opacity-50"
              >
                {orderRequestProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
                {orderRequestProcessing ? 'Submitting...' : 'Submit Order Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Request Detail Modal */}
      {showOrderRequestDetailModal && selectedOrderRequest && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                Order Request Details
              </h3>
              <button onClick={() => { setShowOrderRequestDetailModal(false); setSelectedOrderRequest(null); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {/* Request Info */}
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl">
                <div>
                  <p className="text-sm text-gray-500">Request #</p>
                  <p className="font-semibold">{selectedOrderRequest.request_number}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Status</p>
                  <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                    selectedOrderRequest.status === 'approved' ? 'bg-emerald-100 text-emerald-700' :
                    selectedOrderRequest.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                    selectedOrderRequest.status === 'rejected' ? 'bg-red-100 text-red-700' :
                    'bg-slate-100 text-slate-700'
                  }`}>
                    {selectedOrderRequest.status}
                  </span>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Store</p>
                  <p className="font-semibold">{stores.find(s => s.id === selectedOrderRequest.store_id)?.name_en || 'Unknown'}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Date</p>
                  <p className="font-semibold">{new Date(selectedOrderRequest.created_at).toLocaleDateString()}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-sm text-gray-500">Requested By</p>
                  <p className="font-semibold">{(selectedOrderRequest as any).user_profiles?.full_name || (selectedOrderRequest as any).user_profiles?.email || '-'}</p>
                </div>
                {selectedOrderRequest.notes && (
                  <div className="col-span-2">
                    <p className="text-sm text-gray-500">Notes</p>
                    <p className="font-semibold">{selectedOrderRequest.notes}</p>
                  </div>
                )}
              </div>

              {/* Items Table */}
              <div>
                <h4 className="font-semibold text-gray-900 mb-2">Order Items</h4>
                {selectedOrderRequest.items && selectedOrderRequest.items.length > 0 ? (
                  <div className="overflow-x-auto border rounded-xl">
                    <table className="w-full">
                      <thead className="bg-slate-50 border-b">
                        <tr>
                          <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500">Product</th>
                          <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500">Barcode</th>
                          <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500">Qty</th>
                          <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500">Unit Cost</th>
                          <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedOrderRequest.items.map((item: any) => (
                          <tr key={item.id}>
                            <td className="px-4 py-2 text-sm">{item.products?.name || '-'}</td>
                            <td className="px-4 py-2 text-sm text-gray-500">{item.products?.barcode || '-'}</td>
                            <td className="px-4 py-2 text-sm text-right">{item.quantity}</td>
                            <td className="px-4 py-2 text-sm text-right">NAD {(item.unit_cost || 0).toFixed(2)}</td>
                            <td className="px-4 py-2 text-sm text-right font-semibold">NAD {(item.quantity * (item.unit_cost || 0)).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50">
                        <tr>
                          <td colSpan={4} className="px-4 py-2 text-right font-semibold">Total</td>
                          <td className="px-4 py-2 text-right font-bold">
                            NAD {selectedOrderRequest.items.reduce((sum: number, item: any) => sum + (item.quantity * (item.unit_cost || 0)), 0).toFixed(2)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-8 text-gray-500">
                    <FileText className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                    <p>No items in this request</p>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-4 border-t">
                <button
                  onClick={() => exportOrderRequestToCSV(selectedOrderRequest)}
                  className="flex-1 px-4 py-2 bg-green-600 text-white rounded-xl hover:bg-green-700 flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" /> Export CSV
                </button>
                <button
                  onClick={() => exportOrderRequestToPDF(selectedOrderRequest)}
                  className="flex-1 px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 flex items-center justify-center gap-2"
                >
                  <FileText className="w-4 h-4" /> Export PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stock Transfer Detail Modal */}
      {showTransferDetailModal && selectedTransfer && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-indigo-600" />
                Stock Transfer Details
              </h3>
              <button 
                onClick={() => { setShowTransferDetailModal(false); setSelectedTransfer(null); }} 
                className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-5 space-y-6">
              {/* Transfer Info Header */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Transfer Number</p>
                  <p className="font-bold text-gray-900">{selectedTransfer.transfer_number}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Status</p>
                  <div className="mt-1">
                    {selectedTransfer.status === 'completed' ? (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">Completed</span>
                    ) : selectedTransfer.status === 'pending' ? (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-100 text-amber-700 border border-amber-200">Pending</span>
                    ) : (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-red-100 text-red-700 border border-red-200">Cancelled</span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Created At</p>
                  <p className="font-medium text-gray-900">{new Date(selectedTransfer.created_at).toLocaleDateString()}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">From Store</p>
                  <p className="font-medium text-gray-900">{(selectedTransfer as any).from_store?.name_en || 'Unknown'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">To Store</p>
                  <p className="font-medium text-gray-900">{(selectedTransfer as any).to_store?.name_en || 'Unknown'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Reviewed</p>
                  <p className="font-medium text-gray-900">{selectedTransfer.is_reviewed ? 'Yes' : 'No'}</p>
                </div>
              </div>

              {/* Items List */}
              <div>
                <h4 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                  <Package className="w-4 h-4 text-gray-400" />
                  Transfer Items
                </h4>
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold text-gray-600">Product Name</th>
                        <th className="px-4 py-3 text-right font-semibold text-gray-600">Quantity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {transferDetailItems.length > 0 ? (
                        transferDetailItems.map((item: any) => (
                          <tr key={item.id} className="hover:bg-slate-50/50">
                            <td className="px-4 py-3 text-gray-800">{item.products?.name || item.product_name || 'Unknown Product'}</td>
                            <td className="px-4 py-3 text-right font-bold text-indigo-600">{item.quantity}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={2} className="px-4 py-8 text-center text-gray-400 italic">No items found for this transfer</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Review Info (if exists) */}
              {selectedTransfer.is_reviewed && (
                <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-xl">
                  <h4 className="text-sm font-bold text-emerald-800 mb-2 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4" />
                    Review Information
                  </h4>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-emerald-600 font-semibold mb-0.5">Reviewed Date</p>
                      <p className="text-emerald-900 font-medium">{new Date(selectedTransfer.reviewed_at!).toLocaleString()}</p>
                    </div>
                    {selectedTransfer.review_notes && (
                      <div className="col-span-2">
                        <p className="text-emerald-600 font-semibold mb-0.5">Review Notes</p>
                        <p className="text-emerald-900 bg-white/50 p-2 rounded-lg border border-emerald-100">{selectedTransfer.review_notes}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-slate-100">
                {isAdmin && !selectedTransfer.is_reviewed && selectedTransfer.status === 'completed' && (
                  <button
                    onClick={() => {
                      setShowTransferDetailModal(false);
                      setShowTransferReviewModal(true);
                    }}
                    className="flex-1 bg-indigo-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-indigo-700 shadow-lg shadow-indigo-100 transition-all flex items-center justify-center gap-2"
                  >
                    <UserCheck className="w-5 h-5" />
                    Review Now
                  </button>
                )}
                <button
                  onClick={() => { setShowTransferDetailModal(false); setSelectedTransfer(null); }}
                  className="flex-1 bg-slate-100 text-gray-700 px-6 py-3 rounded-xl font-bold hover:bg-slate-200 transition-all"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Stock Receive Modal */}
      {showBulkReceiveModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-4xl w-full shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <ArrowDownToLine className="w-5 h-5 text-emerald-600" />
                {isEditingBulkReceive ? 'Edit Stock Receive' : 'Create Stock Receive'}
              </h3>
              <button onClick={() => { setShowBulkReceiveModal(false); setBulkReceiveItems([]); setBulkReceiveProductSearch(''); setIsEditingBulkReceive(false); setBulkReceiveRef(''); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4 p-4 bg-emerald-50 rounded-xl border border-emerald-100">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Store <span className="text-red-500">*</span></label>
                  <select value={bulkReceiveStore} onChange={async e => {
                    setBulkReceiveStore(e.target.value);
                    if (e.target.value && !isEditingBulkReceive) {
                      const nextRef = await getNextReceiveNumber(e.target.value);
                      setBulkReceiveRef(nextRef);
                    } else if (!e.target.value) {
                      setBulkReceiveRef('');
                    }
                  }}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white">
                    <option value="">Select store...</option>
                    {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Receive Number</label>
                  <div className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 font-medium">
                    {bulkReceiveRef || 'Select a store to generate'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Supplier</label>
                  <input type="text" value={bulkReceiveSupplier} onChange={e => setBulkReceiveSupplier(e.target.value)}
                    placeholder="Supplier name" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Notes</label>
                  <input type="text" value={bulkReceiveNotes} onChange={e => setBulkReceiveNotes(e.target.value)}
                    placeholder="Optional notes" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
                </div>
              </div>

              {/* Product Search Section */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50">
                <label className="block text-sm font-semibold text-gray-700 mb-2">Search Products</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search by name or barcode..."
                      value={bulkReceiveProductSearch}
                      onChange={e => setBulkReceiveProductSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl bg-white"
                    />
                  </div>
                  <button
                    onClick={addBulkReceiveItem}
                    className="px-4 py-2.5 bg-slate-200 text-slate-600 rounded-xl hover:bg-slate-300 flex items-center gap-2 font-medium"
                    title="Add blank item"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>

                {/* Selected Product - Enter Quantity */}
                {selectedProductForAdd && (
                  <div className="mt-3 p-3 border border-emerald-300 rounded-xl bg-emerald-50">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="font-medium text-gray-900">{selectedProductForAdd.name}</p>
                        <p className="text-xs text-gray-500">{selectedProductForAdd.barcode || 'No barcode'}</p>
                      </div>
                      <button
                        onClick={() => { setSelectedProductForAdd(null); setSelectedProductQty('1'); }}
                        className="p-1 text-gray-400 hover:text-gray-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-32">
                        <label className="text-xs text-gray-500 block mb-1">Quantity</label>
                        <input
                          type="number"
                          min="1"
                          value={selectedProductQty}
                          onChange={e => setSelectedProductQty(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                          autoFocus
                        />
                      </div>
                      <button
                        onClick={() => {
                          const qty = parseInt(selectedProductQty) || 1;
                          const newItem: BulkReceiveItem = {
                            id: Date.now().toString(),
                            product_id: selectedProductForAdd.id,
                            product_name: selectedProductForAdd.name,
                            quantity: qty.toString(),
                            unit_cost: selectedProductForAdd.purchase_price?.toString() || '0',
                            is_new: false,
                          };
                          setBulkReceiveItems([...bulkReceiveItems, newItem]);
                          setSelectedProductForAdd(null);
                          setSelectedProductQty('1');
                          setBulkReceiveProductSearch('');
                        }}
                        className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-medium"
                      >
                        Add to List
                      </button>
                    </div>
                  </div>
                )}

                {/* Search Results */}
                {!selectedProductForAdd && bulkReceiveProductSearch && (
                  <div className="mt-3 max-h-48 overflow-y-auto border border-slate-200 rounded-xl bg-white">
                    {(() => {
                      const filtered = products.filter(p =>
                        (p.name && p.name.toLowerCase().includes(bulkReceiveProductSearch.toLowerCase())) ||
                        (p.barcode && p.barcode.toLowerCase().includes(bulkReceiveProductSearch.toLowerCase()))
                      );
                      console.log('Search debug - Products:', products.length, 'Filtered:', filtered.length, 'Query:', bulkReceiveProductSearch);
                      return filtered.length === 0 ? (
                        <div className="p-4 text-center text-gray-500 text-sm">No products found</div>
                      ) : (
                        filtered.map(p => (
                          <div
                            key={p.id}
                            onClick={() => {
                              setSelectedProductForAdd({
                                id: p.id,
                                name: p.name,
                                barcode: p.barcode || '',
                                purchase_price: p.purchase_price || 0,
                              });
                              setSelectedProductQty('1');
                            }}
                            className="flex items-center justify-between p-3 hover:bg-emerald-50 cursor-pointer border-b border-slate-100 last:border-b-0"
                          >
                            <div>
                              <p className="font-medium text-gray-900">{p.name}</p>
                              <p className="text-xs text-gray-500">{p.barcode || 'No barcode'}</p>
                            </div>
                            {isAdmin && (
                              <div className="text-right">
                                <p className="text-sm font-medium text-emerald-600">NAD {p.purchase_price?.toFixed(2) || '0.00'}</p>
                                <p className="text-xs text-gray-500">Cost</p>
                              </div>
                            )}
                          </div>
                        ))
                      );
                    })()}
                  </div>
                )}
              </div>

              <div className="flex justify-between items-center">
                <label className="block text-sm font-semibold text-gray-700">Items to Receive ({bulkReceiveItems.length})</label>
              </div>

              {bulkReceiveItems.length === 0 ? (
                <div className="p-8 text-center text-gray-500 border border-dashed border-slate-200 rounded-xl">
                  <Package className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                  <p>No items added. Search and add products above.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {bulkReceiveItems.map((item, index) => (
                    <div key={item.id} className="flex items-center gap-2 p-3 border border-slate-200 rounded-xl">
                      <span className="text-sm text-gray-500 w-6">{index + 1}.</span>
                      <div className="flex-1">
                        <p className="font-medium text-gray-900">{item.product_name || products.find(p => p.id === item.product_id)?.name || 'Unknown Product'}</p>
                        <p className="text-xs text-gray-500">{products.find(p => p.id === item.product_id)?.barcode || ''}</p>
                      </div>
                      <div className="w-24">
                        <label className="text-xs text-gray-500 block mb-1">Quantity</label>
                        <input type="number" min="1" value={item.quantity} onChange={e => updateBulkReceiveItem(item.id, 'quantity', e.target.value)}
                          placeholder="Qty" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
                      </div>
                      {isAdmin && (
                        <div className="w-28">
                          <label className="text-xs text-gray-500 block mb-1">Unit Cost (NAD)</label>
                          <input type="number" min="0" step="0.01" value={item.unit_cost} onChange={e => updateBulkReceiveItem(item.id, 'unit_cost', e.target.value)}
                            placeholder="Cost" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
                        </div>
                      )}
                      {isAdmin && (
                        <div className="w-28 text-right">
                          <label className="text-xs text-gray-500 block mb-1">Total</label>
                          <p className="font-bold text-emerald-600">NAD {((parseInt(item.quantity) || 0) * (parseFloat(item.unit_cost) || products.find(p => p.id === item.product_id)?.purchase_price || 0)).toFixed(2)}</p>
                        </div>
                      )}
                      <button onClick={() => removeBulkReceiveItem(item.id)} className="p-2 text-red-500 hover:bg-red-50 rounded-lg mt-5">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {bulkReceiveItems.length > 0 && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex justify-between items-center">
                  <span className="text-emerald-700 font-medium">
                    {bulkReceiveItems.filter(i => i.product_id && i.quantity).length} item(s) ready to receive
                  </span>
                  {isAdmin && (
                    <span className="text-2xl font-bold text-emerald-700">
                      NAD {bulkReceiveItems.reduce((sum, item) => {
                        const qty = parseInt(item.quantity) || 0;
                        let cost = parseFloat(item.unit_cost) || 0;
                        if (cost === 0 && item.product_id) {
                          const product = products.find(p => p.id === item.product_id);
                          cost = product?.purchase_price || 0;
                        }
                        return sum + (qty * cost);
                      }, 0).toFixed(2)}
                    </span>
                  )}
                </div>
              )}

              <button
                onClick={handleCreateBulkReceive}
                disabled={bulkReceiveProcessing || bulkReceiveItems.length === 0 || !bulkReceiveStore}
                className="w-full flex items-center justify-center gap-2 bg-emerald-600 text-white py-3 rounded-xl font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {bulkReceiveProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
                {bulkReceiveProcessing ? 'Processing...' : 'Receive Stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Receive Detail Modal */}
      {showBulkReceiveDetailModal && selectedBulkReceive && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <ArrowDownToLine className="w-5 h-5 text-emerald-600" />
                Stock Receive Details
              </h3>
              <button
                onClick={() => { setShowBulkReceiveDetailModal(false); setSelectedBulkReceive(null); }}
                className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Receive Number</p>
                  <p className="font-bold text-gray-900">{selectedBulkReceive.receive_number}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Store</p>
                  <p className="font-medium text-gray-900">{selectedBulkReceive.store_name || 'Unknown'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Created At</p>
                  <p className="font-medium text-gray-900">{new Date(selectedBulkReceive.created_at).toLocaleDateString()}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Received By</p>
                  <p className="font-medium text-gray-900">{selectedBulkReceive.user_profiles?.full_name || selectedBulkReceive.user_profiles?.email || '-'}</p>
                </div>
                {isAdmin && (
                  <div>
                    <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Total Cost</p>
                    <p className="font-bold text-emerald-600">NAD {selectedBulkReceive.total_cost.toFixed(2)}</p>
                  </div>
                )}
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Supplier</p>
                  <p className="font-medium text-gray-900">{selectedBulkReceive.supplier_name || '-'}</p>
                </div>
              </div>

              {selectedBulkReceive.notes && (
                <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl">
                  <p className="text-xs text-blue-500 uppercase tracking-wider font-semibold mb-1">Notes</p>
                  <p className="text-blue-900">{selectedBulkReceive.notes}</p>
                </div>
              )}

              <div>
                <h4 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                  <Package className="w-4 h-4 text-gray-400" />
                  Received Items ({selectedBulkReceive.item_count})
                </h4>
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold text-gray-600">Product Name</th>
                        <th className="px-4 py-3 text-left font-semibold text-gray-600">Barcode</th>
                        <th className="px-4 py-3 text-right font-semibold text-gray-600">Quantity</th>
                        {isAdmin && <>
                          <th className="px-4 py-3 text-right font-semibold text-gray-600">Unit Cost</th>
                          <th className="px-4 py-3 text-right font-semibold text-gray-600">Total</th>
                        </>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bulkReceiveDetailItems.length > 0 ? (
                        bulkReceiveDetailItems.map((item: any) => (
                          <tr key={item.id} className="hover:bg-slate-50/50">
                            <td className="px-4 py-3 text-gray-800">{item.products?.name || 'Unknown Product'}</td>
                            <td className="px-4 py-3 text-gray-500">{item.products?.barcode || '-'}</td>
                            <td className="px-4 py-3 text-right font-bold text-emerald-600">{item.quantity}</td>
                            {isAdmin && <>
                              <td className="px-4 py-3 text-right text-gray-600">NAD {(item.unit_cost || 0).toFixed(2)}</td>
                              <td className="px-4 py-3 text-right font-bold text-gray-900">NAD {(item.total_cost || (item.quantity * item.unit_cost)).toFixed(2)}</td>
                            </>}
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={isAdmin ? 5 : 3} className="px-4 py-8 text-center text-gray-400 italic">No items found for this receive</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex pt-4 border-t border-slate-100">
                <button
                  onClick={() => { setShowBulkReceiveDetailModal(false); setSelectedBulkReceive(null); }}
                  className="flex-1 bg-slate-100 text-gray-700 px-6 py-3 rounded-xl font-bold hover:bg-slate-200 transition-all"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Review Modal (Admin) */}
      {showTransferReviewModal && selectedTransfer && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                Review Transfer
              </h3>
              <button onClick={() => { setShowTransferReviewModal(false); setSelectedTransfer(null); setReviewNotes(''); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {/* Transfer Info */}
              <div className="bg-slate-50 p-4 rounded-xl space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-500">Transfer #:</span>
                  <span className="font-semibold">{selectedTransfer.transfer_number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">From:</span>
                  <span className="font-semibold">{(selectedTransfer as any).from_store?.name_en || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">To:</span>
                  <span className="font-semibold">{(selectedTransfer as any).to_store?.name_en || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Status:</span>
                  <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                    selectedTransfer.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                    selectedTransfer.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                    'bg-red-100 text-red-700'
                  }`}>
                    {selectedTransfer.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Date:</span>
                  <span className="font-semibold">{new Date(selectedTransfer.created_at).toLocaleString()}</span>
                </div>
                {selectedTransfer.notes && (
                  <div className="mt-2 pt-2 border-t">
                    <span className="text-gray-500 block mb-1">Notes:</span>
                    <span className="font-semibold">{selectedTransfer.notes}</span>
                  </div>
                )}
              </div>

              {/* Items */}
              <div>
                <h4 className="font-semibold text-gray-900 mb-2">Transfer Items</h4>
                <div className="border rounded-xl overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b">
                      <tr>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500">Product</th>
                        <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500">Quantity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {selectedTransfer.items?.map((item: any) => (
                        <tr key={item.id}>
                          <td className="px-4 py-2 text-sm">{item.products?.name || '-'}</td>
                          <td className="px-4 py-2 text-sm text-right font-medium">{item.quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Review Notes */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  Review Notes <span className="text-red-500">*</span>
                </label>
                <textarea 
                  value={reviewNotes}
                  onChange={e => setReviewNotes(e.target.value)}
                  placeholder="Add your review notes..."
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" 
                  rows={3}
                />
              </div>

              <button
                onClick={handleReviewTransfer}
                disabled={!reviewNotes.trim()}
                className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white py-3 rounded-xl font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                <CheckCircle className="w-5 h-5" />
                Submit Review
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
