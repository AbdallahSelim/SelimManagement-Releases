import { useState, useEffect, useCallback } from 'react';
import { db } from '../db/database';
import { useAuth } from '../context/AuthContext';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import {
Package, Search, Loader2, Building2, ArrowDownToLine,
History, ChevronLeft, ChevronRight, CheckCircle, BarChart3,
Plus, Trash2, X, RefreshCw, Zap, ArrowRightLeft, Edit3,
AlertTriangle, Bell, Check, XCircle, Eye, EyeOff, Filter,
ClipboardCheck, FileText, UserCheck, Download, Calendar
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
product_barcode?: string;
quantity: string;
unit_cost: string;
is_new: boolean;
search?: string;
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
product_barcode?: string;
quantity: number;
notes?: string;
search?: string;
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

interface AdjustmentItem {
id: string;
product_id: string;
product_name?: string;
product_barcode?: string;
adjustment_type: 'increase' | 'decrease' | 'set';
quantity: string;
reason: string;
search?: string;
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
const navigate = useNavigate();

useEffect(() => {
    const path = location.pathname;
    if (path.includes('order-requests')) setView('order-requests');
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
  const [allStockOverview, setAllStockOverview] = useState<StoreStock[]>([]);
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
const [transferProductSearch, setTransferProductSearch] = useState('');

// Adjustments
const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
const [adjustItems, setAdjustItems] = useState<AdjustmentItem[]>([]);
const [adjustStore, setAdjustStore] = useState('');
const [adjustProduct, setAdjustProduct] = useState('');
const [adjustType, setAdjustType] = useState<'increase' | 'decrease' | 'set'>('increase');
const [adjustProcessing, setAdjustProcessing] = useState(false);
const [adjustProductSearch, setAdjustProductSearch] = useState('');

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
    
    // Query Dexie for existing transfer numbers with same date
    const allTransfers = await db.stock_transfers
      .filter((t: any) => t.transfer_number && t.transfer_number.startsWith(`TRF${dateStr}`) && !t.deleted_at)
      .toArray();
    
    let nextNum = 1;
    const sorted = allTransfers.sort((a: any, b: any) => (b.transfer_number || '').localeCompare(a.transfer_number || ''));
    if (sorted.length > 0) {
      const parts = sorted[0].transfer_number?.split('-');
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
    
    // Query Dexie for existing receive numbers with same prefix and date
    const allTx = await db.stock_transactions
      .filter((t: any) => t.reference_number && t.reference_number.startsWith(`${receivePrefix}${dateStr}`) && !t.deleted_at)
      .toArray();
    
    let nextNum = 1;
    const sorted = allTx.sort((a: any, b: any) => (b.reference_number || '').localeCompare(a.reference_number || ''));
    if (sorted.length > 0) {
      const lastRef = sorted[0].reference_number;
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
const [lastReceiveItemCount, setLastReceiveItemCount] = useState<number>(0);
const [lastReceiveTotalQty, setLastReceiveTotalQty] = useState<number>(0);
const [bulkProductSearch, setBulkProductSearch] = useState('');

// Bulk Receive History & Modal
const [bulkReceives, setBulkReceives] = useState<any[]>([]);
const [showBulkReceiveModal, setShowBulkReceiveModal] = useState(false);
const [selectedBulkReceive, setSelectedBulkReceive] = useState<any | null>(null);
const [showBulkReceiveDetailModal, setShowBulkReceiveDetailModal] = useState(false);
const [bulkReceiveItems, setBulkReceiveItems] = useState<any[]>([]);

// Fetch bulk receive history
const fetchBulkReceives = async () => {
  const transactions = await db.stock_transactions
    .filter((t: any) => t.transaction_type === 'receive' && !t.deleted_at)
    .toArray();
  transactions.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const recent = transactions.slice(0, 50);

  const productIds = [...new Set(recent.map((t: any) => t.product_id).filter(Boolean))];
  const storeIds = [...new Set(recent.map((t: any) => t.store_id).filter(Boolean))];
  const userIds = [...new Set(recent.map((t: any) => t.created_by).filter(Boolean))];

  let products: any[] = [];
  let stores: any[] = [];
  let users: any[] = [];

  if (productIds.length > 0) {
    products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
  }
  if (storeIds.length > 0) {
    stores = await db.stores.filter((s: any) => storeIds.includes(s.id)).toArray();
  }
  if (userIds.length > 0) {
    users = await db.user_profiles.filter((u: any) => userIds.includes(u.id)).toArray();
  }

  const enrichedData = recent.map((tx: any) => ({
    ...tx,
    products: products.find((p: any) => p.id === tx.product_id) || null,
    stores: stores.find((s: any) => s.id === tx.store_id) || null,
    user_profiles: users.find((u: any) => u.id === tx.created_by) || null,
  }));

  // Group by reference_number to get bulk receive groups
  const grouped: Record<string, any> = {};
  enrichedData.forEach(tx => {
    const ref = tx.reference_number || 'UNKNOWN';
    if (!grouped[ref]) {
      grouped[ref] = {
        id: tx.id,
        reference_number: tx.reference_number,
        store_id: tx.store_id,
        store_name: tx.stores?.name_en || 'Unknown',
        created_at: tx.created_at,
        supplier_name: tx.supplier_name || '',
        notes: tx.notes || '',
        items: [],
        total_quantity: 0,
        total_cost: 0,
        created_by: tx.user_profiles?.full_name || tx.user_profiles?.email || '-'
      };
    }
    grouped[ref].items.push(tx);
    grouped[ref].total_quantity += tx.quantity;
    grouped[ref].total_cost += tx.quantity * tx.unit_cost;
  });
  setBulkReceives(Object.values(grouped));
};

// View bulk receive details
const handleViewBulkReceiveDetails = async (receive: any) => {
  setSelectedBulkReceive(receive);
  // Fetch all transactions with this reference number
  const transactions = await db.stock_transactions
    .filter((t: any) => t.reference_number === receive.reference_number && t.transaction_type === 'receive' && !t.deleted_at)
    .toArray();

  const productIds = [...new Set(transactions.map((t: any) => t.product_id).filter(Boolean))];
  let products: any[] = [];
  if (productIds.length > 0) {
    products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
  }

  const enriched = transactions.map((tx: any) => ({
    ...tx,
    products: products.find((p: any) => p.id === tx.product_id) || null,
  }));
  setBulkReceiveItems(enriched);
  setShowBulkReceiveDetailModal(true);
};

// Open bulk receive modal
const openBulkReceiveModal = async () => {
  setBulkItems([]);
  const defaultStoreId = userProfile?.store_id || stores[0]?.id || '';
  setBulkStore(defaultStoreId);
  setBulkSupplier('');
  setBulkCategory('');
  setBulkProductSearch('');
  setShowBulkReceiveModal(true);
  // Refresh bulk receive history
  fetchBulkReceives();
  if (defaultStoreId) {
    const nextRef = await getNextReceiveNumber(defaultStoreId);
    setBulkRef(nextRef);
  } else {
    setBulkRef('');
  }
};

useEffect(() => {
  const updateRef = async () => {
    if (showBulkReceiveModal && bulkStore) {
      const nextRef = await getNextReceiveNumber(bulkStore);
      setBulkRef(nextRef);
    }
  };
  updateRef();
}, [bulkStore, showBulkReceiveModal]);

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

  // Initial data fetch on mount
  useEffect(() => {
    const initData = async () => {
      await fetchStores();
      await fetchCategories();
      await fetchProducts();
      await fetchNotifications();
      fetchAllStores();
      fetchBulkReceives();
      fetchTransfers();
      fetchAdjustments();
      fetchOrderRequests();
      fetchStockCountSessions();
      // Fetch all stock overview for accurate status counts (all users)
      fetchAllStockOverview();
    };
    initData();
  }, []);

  // Fetch stock overview when selected store changes or on mount
  useEffect(() => {
    fetchStockOverview();
    // Refresh all stock overview for accurate status counts (all users)
    fetchAllStockOverview();
  }, [selectedStore, realTimeUpdate, userProfile]);

  // Fetch data based on view
  useEffect(() => {
    if (view === 'overview') {
      fetchStockOverview();
      fetchAllStockOverview();
    }
    else if (view === 'history' || view === 'receive-history') fetchTransactions();
    else if (view === 'stock-count') fetchStockCountSessions();
    else if (view === 'order-requests') fetchOrderRequests();
    else if (view === 'receive-bulk') fetchBulkReceives();
    else if (view === 'transfer') fetchTransfers();
    else if (view === 'adjustments') fetchAdjustments();
  }, [view, selectedStore, searchQuery, currentPage, realTimeUpdate]);

  const fetchStores = async () => {
    let data = await db.stores.filter((item: any) => item.is_active === true).toArray();
    data.sort((a, b) => (a.name_en || '').localeCompare(b.name_en || ''));
    
    // If user is not admin, only show their assigned store
    if (!isAdmin && userProfile?.store_id) {
      data = data.filter(s => s.id === userProfile.store_id);
    }
    
    if (data) {
      setStores(data.map(s => ({ id: s.id, name_en: s.name_en, store_category: s.store_category, receive_prefix: s.receive_prefix, store_price: s.store_price })));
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
    const data = await db.categories.orderBy('name').toArray();
    if (data) setCategories(data);
  };

const fetchProducts = async () => {
  const allProducts = await db.products
    .filter((p: any) => !p.deleted_at)
    .toArray();
  allProducts.sort((a: any, b: any) => (a.name || '').localeCompare(b.name || ''));
  setProducts(allProducts);
};

  const fetchNotifications = async () => {
    try {
      const notifications = await db.stock_notifications
        .filter((n: any) => !n.deleted_at)
        .toArray();
      notifications.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      const recent = notifications.slice(0, 50);

      const productIds = [...new Set(recent.map((n: any) => n.product_id).filter(Boolean))];
      const storeIds = [...new Set(recent.map((n: any) => n.store_id).filter(Boolean))];

      let products: any[] = [];
      let stores: any[] = [];
      if (productIds.length > 0) {
        products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
      }
      if (storeIds.length > 0) {
        stores = await db.stores.filter((s: any) => storeIds.includes(s.id)).toArray();
      }

      const enriched = recent.map((n: any) => ({
        ...n,
        products: products.find((p: any) => p.id === n.product_id) || null,
        stores: stores.find((s: any) => s.id === n.store_id) || null,
      }));

      if (enriched) {
        setNotifications(enriched);
        setUnreadCount(enriched.filter(n => !n.is_read && !n.is_resolved).length);
      }
    } catch (err) {
      console.log('stock_notifications table not available', err);
    }
  };

  const fetchTransfers = async () => {
    const transfers = await db.stock_transfers
      .filter((t: any) => !t.deleted_at)
      .toArray();
    transfers.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const recent = transfers.slice(0, 50);

    // Fetch related store and item data
    const fromStoreIds = [...new Set(recent.map((t: any) => t.from_store_id).filter(Boolean))];
    const toStoreIds = [...new Set(recent.map((t: any) => t.to_store_id).filter(Boolean))];
    const allStoreIds = [...new Set([...fromStoreIds, ...toStoreIds])];
    let stores: any[] = [];
    if (allStoreIds.length > 0) {
      stores = await db.stores.filter((s: any) => allStoreIds.includes(s.id)).toArray();
    }

    // Fetch items for all transfers
    const transferIds = recent.map((t: any) => t.id);
    let allItems: any[] = [];
    if (transferIds.length > 0) {
      allItems = await db.stock_transfer_items
        .filter((i: any) => transferIds.includes(i.transfer_id) && !i.deleted_at)
        .toArray();

      // Fetch product names for items
      const productIds = [...new Set(allItems.map((i: any) => i.product_id).filter(Boolean))];
      let products: any[] = [];
      if (productIds.length > 0) {
        products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
      }
      allItems = allItems.map((i: any) => ({
        ...i,
        products: products.find((p: any) => p.id === i.product_id) || null,
      }));
    }

    const enriched = recent.map((t: any) => ({
      ...t,
      from_store: stores.find((s: any) => s.id === t.from_store_id) || null,
      to_store: stores.find((s: any) => s.id === t.to_store_id) || null,
      items: allItems.filter((i: any) => i.transfer_id === t.id),
    }));

    if (enriched) setTransfers(enriched);
  };

  const fetchAdjustments = async () => {
    const adjustments = await db.stock_adjustments
      .filter((a: any) => !a.deleted_at)
      .toArray();
    adjustments.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const recent = adjustments.slice(0, 50);

    const productIds = [...new Set(recent.map((a: any) => a.product_id).filter(Boolean))];
    const storeIds = [...new Set(recent.map((a: any) => a.store_id).filter(Boolean))];

    let products: any[] = [];
    let stores: any[] = [];
    if (productIds.length > 0) {
      products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
    }
    if (storeIds.length > 0) {
      stores = await db.stores.filter((s: any) => storeIds.includes(s.id)).toArray();
    }

    const enriched = recent.map((a: any) => ({
      ...a,
      products: products.find((p: any) => p.id === a.product_id) || null,
      stores: stores.find((s: any) => s.id === a.store_id) || null,
    }));

    if (enriched) setAdjustments(enriched);
  };

  const fetchOrderRequests = async () => {
    // Fetch orders with stores
    const orderRequests = await db.order_requests
      .filter((r: any) => !r.deleted_at)
      .toArray();
    orderRequests.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const recent = orderRequests.slice(0, 50);

    if (recent.length > 0) {
      // Fetch all user profiles for requested_by values
      const userIds = [...new Set(recent.map(r => r.requested_by).filter(Boolean))];
      let userProfilesMap: Record<string, any> = {};
      
      if (userIds.length > 0) {
        const userProfiles = await db.user_profiles
          .filter((u: any) => userIds.includes(u.id))
          .toArray();
        userProfilesMap = userProfiles.reduce((acc, profile) => {
          acc[profile.id] = profile;
          return acc;
        }, {} as Record<string, any>);
      }

      // Fetch items for all order requests with product data
      const allItems = await db.order_request_items
        .filter((i: any) => recent.some(r => r.id === i.order_request_id) && !i.deleted_at)
        .toArray();

      const productIds = [...new Set(allItems.map((i: any) => i.product_id).filter(Boolean))];
      let products: any[] = [];
      if (productIds.length > 0) {
        products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
      }

      const enrichedItems = allItems.map((item: any) => ({
        ...item,
        products: products.find((p: any) => p.id === item.product_id) || null,
      }));

      let itemsMap: Record<string, any[]> = {};
      enrichedItems.forEach(item => {
        if (!itemsMap[item.order_request_id]) itemsMap[item.order_request_id] = [];
        itemsMap[item.order_request_id].push(item);
      });

      // Fetch stores
      const storeIds = [...new Set(recent.map(r => r.store_id).filter(Boolean))];
      let stores: any[] = [];
      if (storeIds.length > 0) {
        stores = await db.stores.filter((s: any) => storeIds.includes(s.id)).toArray();
      }

      // Combine data
      const enrichedData = recent.map(request => ({
        ...request,
        stores: stores.find((s: any) => s.id === request.store_id) || null,
        user_profiles: request.requested_by ? userProfilesMap[request.requested_by] : null,
        items: itemsMap[request.id] || []
      }));
      
      setOrderRequests(enrichedData);
    } else {
      setOrderRequests([]);
    }
  };

  const fetchStockCountSessions = async () => {
    const sessions = await db.stock_count_sessions
      .filter((s: any) => !s.deleted_at)
      .toArray();
    sessions.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const recent = sessions.slice(0, 50);

    const storeIds = [...new Set(recent.map((s: any) => s.store_id).filter(Boolean))];
    let stores: any[] = [];
    if (storeIds.length > 0) {
      stores = await db.stores.filter((s: any) => storeIds.includes(s.id)).toArray();
    }

    const enriched = recent.map((s: any) => ({
      ...s,
      stores: stores.find((st: any) => st.id === s.store_id) || null,
    }));

    if (enriched) setStockCountSessions(enriched);
  };

  const fetchCountEntries = async (sessionId: string) => {
    const entries = await db.stock_count_entries
      .filter((e: any) => e.session_id === sessionId && !e.deleted_at)
      .toArray();
    
    // Join product data locally
    const enriched = await Promise.all(entries.map(async (e: any) => {
      const product = await db.products.get(e.product_id);
      return { ...e, products: product || {} };
    }));
    enriched.sort((a: any, b: any) => (a.products?.name || '').localeCompare(b.products?.name || ''));
    setCountEntries(enriched);
    
    // Build summary locally
    const totalItems = enriched.length;
    const countedItems = enriched.filter((e: any) => e.is_counted).length;
    const totalVariance = enriched.reduce((sum: number, e: any) => sum + (e.variance || 0), 0);
    const totalSystemQty = enriched.reduce((sum: number, e: any) => sum + (e.system_quantity || 0), 0);
    const totalCountedQty = enriched.reduce((sum: number, e: any) => sum + (e.counted_quantity || 0), 0);
    setCountSummary({ total_items: totalItems, counted_items: countedItems, total_variance: totalVariance, total_system_qty: totalSystemQty, total_counted_qty: totalCountedQty });
  };

  const fetchCountSummary = async (sessionId: string) => {
    const entries = await db.stock_count_entries
      .filter((e: any) => e.session_id === sessionId && !e.deleted_at)
      .toArray();
    const totalItems = entries.length;
    const countedItems = entries.filter((e: any) => e.is_counted).length;
    const totalVariance = entries.reduce((sum: number, e: any) => sum + (e.variance || 0), 0);
    const totalSystemQty = entries.reduce((sum: number, e: any) => sum + (e.system_quantity || 0), 0);
    const totalCountedQty = entries.reduce((sum: number, e: any) => sum + (e.counted_quantity || 0), 0);
    setCountSummary({ total_items: totalItems, counted_items: countedItems, total_variance: totalVariance, total_system_qty: totalSystemQty, total_counted_qty: totalCountedQty });
  };

  const fetchStockOverview = useCallback(async () => {
    setLoading(true);
    try {
      let stockItems = await db.product_stock
        .filter((ps: any) => !ps.deleted_at)
        .toArray();

      // Filter by selected store (only if not "All Stores")
      if (selectedStore) {
        stockItems = stockItems.filter((ps: any) => ps.store_id === selectedStore);
      }

      // Fetch product and store data
      const productIds = [...new Set(stockItems.map((ps: any) => ps.product_id).filter(Boolean))];
      const storeIds = [...new Set(stockItems.map((ps: any) => ps.store_id).filter(Boolean))];

      let products: any[] = [];
      let stores: any[] = [];
      if (productIds.length > 0) {
        products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
      }
      if (storeIds.length > 0) {
        stores = await db.stores.filter((s: any) => storeIds.includes(s.id)).toArray();
      }

      if (stockItems) {
        const mapped: StoreStock[] = stockItems.map((d: any) => {
          const product = products.find((p: any) => p.id === d.product_id);
          const store = stores.find((s: any) => s.id === d.store_id);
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

        // Sort by stock quantity ascending
        mapped.sort((a: any, b: any) => a.stock_quantity - b.stock_quantity);

        // Filter by search, category, and status
        let filtered = searchQuery
          ? mapped.filter(s => s.product_name?.toLowerCase().includes(searchQuery.toLowerCase()))
          : mapped;

        // Filter by category
        if (selectedCategory) {
          filtered = filtered.filter(s => s.product_category === selectedCategory);
        }

        // Filter by status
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

  // Fetch all stock for ALL stores (for admin status counts)
  const fetchAllStockOverview = useCallback(async () => {
    try {
      const stockItems = await db.product_stock
        .filter((ps: any) => !ps.deleted_at)
        .toArray();

      const productIds = [...new Set(stockItems.map((ps: any) => ps.product_id).filter(Boolean))];
      const storeIds = [...new Set(stockItems.map((ps: any) => ps.store_id).filter(Boolean))];

      let products: any[] = [];
      let stores: any[] = [];
      if (productIds.length > 0) {
        products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
      }
      if (storeIds.length > 0) {
        stores = await db.stores.filter((s: any) => storeIds.includes(s.id)).toArray();
      }

      if (stockItems) {
        const mapped: StoreStock[] = stockItems.map((d: any) => {
          const product = products.find((p: any) => p.id === d.product_id);
          const store = stores.find((s: any) => s.id === d.store_id);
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
        setAllStockOverview(mapped);
      }
    } catch (err) { console.error(err); }
  }, []);

  const fetchTransactions = async () => {
    setLoading(true);
    try {
      let allTx = await db.stock_transactions
        .filter((t: any) => !t.deleted_at)
        .toArray();

      if (selectedStore) {
        allTx = allTx.filter((t: any) => t.store_id === selectedStore);
      }

      // Sort by created_at descending
      allTx.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      const totalCount = allTx.length;
      const from = (currentPage - 1) * ITEMS_PER_PAGE;
      const to = from + ITEMS_PER_PAGE;
      const data = allTx.slice(from, to);

      if (data && data.length > 0) {
        // Fetch product names
        const productIds = [...new Set(data.map(t => t.product_id).filter(Boolean))];
        const storeIds = [...new Set(data.map(t => t.store_id).filter(Boolean))];
        const userIds = [...new Set(data.map(t => t.created_by).filter(Boolean))];

        let products: any[] = [];
        let stores: any[] = [];
        let users: any[] = [];

        if (productIds.length > 0) {
          products = await db.products.filter((p: any) => productIds.includes(p.id)).toArray();
        }

        if (storeIds.length > 0) {
          stores = await db.stores.filter((s: any) => storeIds.includes(s.id)).toArray();
        }

        if (userIds.length > 0) {
          try {
            users = await db.user_profiles.filter((u: any) => userIds.includes(u.id)).toArray();
          } catch (userErr) {
            console.warn('Could not fetch user profiles:', userErr);
            users = [];
          }
        }

        // Enrich transactions with related data
        const enrichedData = data.map(tx => ({
          ...tx,
          products: products.find(p => p.id === tx.product_id),
          stores: stores.find(s => s.id === tx.store_id),
          user_profiles: users.find(u => u.id === tx.created_by)
        }));

        setTransactions(enrichedData);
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
      const fromISO = fromDate.toISOString();
      const toISO = toDate.toISOString();

      // Get opening balance (stock at start of period)
      const openingTx = await db.stock_transactions
        .filter((t: any) => t.product_id === movementProduct && t.store_id === movementStore && !t.deleted_at && t.created_at < fromISO)
        .toArray();
      openingTx.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      
      const opening = openingTx.length > 0 ? openingTx[0].new_quantity : 0;
      setOpeningBalance(opening);

      // Get all stock transactions in date range
      const txData = await db.stock_transactions
        .filter((t: any) => t.product_id === movementProduct && t.store_id === movementStore && !t.deleted_at && t.created_at >= fromISO && t.created_at <= toISO)
        .toArray();
      txData.sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

      // Get user profiles for created_by
      const userIds = [...new Set(txData.map(t => t.created_by).filter(Boolean))];
      let users: any[] = [];
      if (userIds.length > 0) {
        try {
          users = await db.user_profiles.filter((u: any) => userIds.includes(u.id)).toArray();
        } catch (userErr) {
          console.warn('Could not fetch user profiles:', userErr);
        }
      }

      // Get sales for this product in the date range
      let salesItemsData: any[] = [];
      try {
        const saleItems = await db.sale_items
          .filter((si: any) => si.product_id === movementProduct && !si.deleted_at && si.created_at >= fromISO && si.created_at <= toISO)
          .toArray();
        saleItems.sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        
        if (saleItems && saleItems.length > 0) {
          const saleIds = [...new Set(saleItems.map(item => item.sale_id))];
          
          const salesData = await db.sales
            .filter((s: any) => saleIds.includes(s.id) && s.status !== 'cancelled' && !s.deleted_at)
            .toArray();
          
          salesItemsData = saleItems.map(item => {
            const sale = salesData?.find(s => s.id === item.sale_id);
            return { ...item, sales: sale };
          });
        }
      } catch (salesErr) {
        console.warn('Could not fetch sales data:', salesErr);
      }

      // Get sales returns - query returns and filter by product in items
      let filteredReturns: any[] = [];
      try {
        const returnsData = await db.sales_returns
          .filter((r: any) => r.store_id === movementStore && !r.deleted_at && r.created_at >= fromISO && r.created_at <= toISO)
          .toArray();

        const returnSaleIds = [...new Set(returnsData.map((r: any) => r.sale_id).filter(Boolean))];
        let returnSales: any[] = [];
        if (returnSaleIds.length > 0) {
          returnSales = await db.sales.filter((s: any) => returnSaleIds.includes(s.id)).toArray();
        }

        filteredReturns = returnsData.filter((r: any) => {
          if (!r.items) return false;
          const items = Array.isArray(r.items) ? r.items : JSON.parse(r.items);
          return items.some((item: any) => item.product_id === movementProduct);
        }).map((r: any) => ({
          ...r,
          sales: returnSales.find((s: any) => s.id === r.sale_id) || null,
        }));
      } catch (returnsErr) {
        console.warn('Could not fetch sales returns:', returnsErr);
      }

      // Get stock transfers (in and out)
      let transferInData: any[] = [];
      let transferOutData: any[] = [];
      try {
        const transferIn = await db.stock_transfer_items
          .filter((i: any) => i.product_id === movementProduct && !i.deleted_at)
          .toArray();
        const transferIds = [...new Set(transferIn.map((i: any) => i.transfer_id).filter(Boolean))];
        let transfers: any[] = [];
        if (transferIds.length > 0) {
          transfers = await db.stock_transfers.filter((t: any) => transferIds.includes(t.id)).toArray();
        }
        transferInData = transferIn.filter((i: any) => {
          const t = transfers.find((tr: any) => tr.id === i.transfer_id);
          return t && t.to_store_id === movementStore;
        }).map((i: any) => ({
          ...i,
          transfer: transfers.find((tr: any) => tr.id === i.transfer_id) || null,
        }));

        transferOutData = transferIn.filter((i: any) => {
          const t = transfers.find((tr: any) => tr.id === i.transfer_id);
          return t && t.from_store_id === movementStore;
        }).map((i: any) => ({
          ...i,
          transfer: transfers.find((tr: any) => tr.id === i.transfer_id) || null,
        }));
      } catch (transferErr) {
        console.warn('Could not fetch transfer data:', transferErr);
      }

      // Get adjustments
      const adjustData = await db.stock_adjustments
        .filter((a: any) => a.product_id === movementProduct && a.store_id === movementStore && !a.deleted_at && a.created_at >= fromISO && a.created_at <= toISO)
        .toArray();

      // Combine all transactions
      let allMovements: any[] = [];

      // Add receive transactions from stock_transactions
      txData.filter(t => t.transaction_type === 'receive').forEach(tx => {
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

        console.log('Sales items to add:', salesItemsData);
        
        // Add sales from sales_items
        if (salesItemsData && salesItemsData.length > 0) {
          salesItemsData.forEach((sale: any) => {
            allMovements.push({
              id: sale.id,
              date: sale.created_at,
              type: 'Sale',
              reference: sale.sales?.invoice_number || 'SAL',
              quantity: -sale.quantity,
              balance: 0, // Would need additional query
              notes: 'Sale transaction',
              user: '-',
            });
          });
        }

        // Add sales returns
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

        // Add transfer in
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

        // Add transfer out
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

        // Add adjustments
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

        // Sort by date
        allMovements.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        
        // Calculate running balance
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
      const existing = await db.stock_transfers.get(selectedTransfer.id);
      if (existing) {
        const updated = markUpdated(existing);
        await db.stock_transfers.update(selectedTransfer.id, {
          is_reviewed: true,
          reviewed_at: new Date().toISOString(),
          reviewed_by: userProfile?.id,
          review_notes: reviewNotes,
          sync_status: 'pending_update',
          version: updated.version,
          updated_at: updated.updated_at,
        });
        await syncQueue.enqueue('stock_transfers', 'update', selectedTransfer.id, { ...existing, is_reviewed: true, review_notes: reviewNotes });
      }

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

  // Subscribe to real-time stock updates
  useEffect(() => {
    const channel = supabase
      .channel('stock-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'product_stock',
        },
        (payload) => {
          console.log('Stock change detected:', payload);
          setRealTimeUpdate(prev => prev + 1);
          fetchProducts();
          fetchNotifications();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'stock_transactions',
        },
        (payload) => {
          console.log('New transaction:', payload);
          if (view === 'history' || view === 'receive-history') fetchTransactions();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'stock_notifications',
        },
        () => {
          fetchNotifications();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [view]);

  // Handle create new product with initial stock
  const handleCreateProductWithStock = async () => {
    if (!newProductName.trim()) {
      alert('Product name is required');
      return;
    }
    
    setCreatingProduct(true);
    try {
      // Create product
      const productId = await dbAdd('products', {
        name: newProductName.trim(),
        barcode: newProductBarcode.trim() || null,
        category: newProductCategory || null,
        purchase_price: parseFloat(newProductCost) || 0,
        store_price: parseFloat(newProductPrice) || 0,
        stock_quantity: 0,
        min_stock_alert: parseInt(newProductMinStock) || 5,
        is_active: true,
      });

      // If quantity provided, add initial stock
      if (parseInt(newProductQty) > 0) {
        const storeId = receiveStore || userProfile?.store_id || stores[0]?.id;
        const qty = parseInt(newProductQty);
        
        // Check for existing product_stock
        const existingStock = await db.product_stock
          .filter((ps: any) => ps.product_id === productId && ps.store_id === storeId && !ps.deleted_at)
          .first();

        if (existingStock) {
          const updated = markUpdated(existingStock);
          await db.product_stock.update(existingStock.id, {
            stock_quantity: existingStock.stock_quantity + qty,
            sync_status: 'pending_update',
            version: updated.version,
            updated_at: updated.updated_at,
          });
          await syncQueue.enqueue('product_stock', 'update', existingStock.id, { ...existingStock, stock_quantity: existingStock.stock_quantity + qty });
        } else {
          const entity = { ...createBaseEntity(), product_id: productId, store_id: storeId, stock_quantity: qty, sync_status: 'pending_create' };
          await db.product_stock.add(entity);
          await syncQueue.enqueue('product_stock', 'create', entity.id, entity);
        }

        // Record transaction
        const txEntity = { ...createBaseEntity(), product_id: productId, store_id: storeId, transaction_type: 'receive', quantity: qty, previous_quantity: 0, new_quantity: qty, unit_cost: parseFloat(newProductCost) || 0, total_cost: qty * (parseFloat(newProductCost) || 0), reference_number: receiveRef || null, supplier_name: receiveSupplier || null, notes: 'Initial stock on product creation', created_by: userProfile?.id || null, sync_status: 'pending_create' };
        await db.stock_transactions.add(txEntity);
        await syncQueue.enqueue('stock_transactions', 'create', txEntity.id, txEntity);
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
      // Generate reference number using sequential function
      const referenceNumber = await getNextReceiveNumber(receiveStore);
      const qty = parseInt(receiveQty);
      const cost = parseFloat(receiveCost) || 0;

      // Get current stock
      const existingStock = await db.product_stock
        .filter((ps: any) => ps.product_id === receiveProduct && ps.store_id === receiveStore && !ps.deleted_at)
        .first();
      const currentQty = existingStock?.stock_quantity || 0;
      const newQty = currentQty + qty;

      // Update or create product_stock
      if (existingStock) {
        const updated = markUpdated(existingStock);
        await db.product_stock.update(existingStock.id, { stock_quantity: newQty, sync_status: 'pending_update', version: updated.version, updated_at: updated.updated_at });
        await syncQueue.enqueue('product_stock', 'update', existingStock.id, { ...existingStock, stock_quantity: newQty });
      } else {
        const entity = { ...createBaseEntity(), product_id: receiveProduct, store_id: receiveStore, stock_quantity: newQty, sync_status: 'pending_create' };
        await db.product_stock.add(entity);
        await syncQueue.enqueue('product_stock', 'create', entity.id, entity);
      }

      // Record transaction
      const txEntity = { ...createBaseEntity(), product_id: receiveProduct, store_id: receiveStore, transaction_type: 'receive', quantity: qty, previous_quantity: currentQty, new_quantity: newQty, unit_cost: cost, total_cost: qty * cost, reference_number: referenceNumber, supplier_name: receiveSupplier || null, notes: receiveNotes || null, created_by: userProfile?.id || null, sync_status: 'pending_create' };
      await db.stock_transactions.add(txEntity);
      await syncQueue.enqueue('stock_transactions', 'create', txEntity.id, txEntity);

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

// Get filtered products for bulk receive (combines global and item-specific search)
const getFilteredProductsForBulk = (searchTerm?: string) => {
  const search = searchTerm || bulkProductSearch;
  let filtered = products;
  if (bulkCategory) {
    filtered = products.filter(p => p.category === bulkCategory);
  }
  return filtered.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.barcode && p.barcode.toLowerCase().includes(search.toLowerCase())) ||
    (p.category && p.category.toLowerCase().includes(search.toLowerCase()))
  );
};

// Quick add product by search
const handleQuickAddProduct = () => {
  if (!bulkProductSearch.trim()) return;
  const search = bulkProductSearch.trim().toLowerCase();
  let filteredProducts = products;
  if (bulkCategory) {
    filteredProducts = products.filter(p => p.category === bulkCategory);
  }
  const product = filteredProducts.find(p =>
    p.name.toLowerCase().includes(search) ||
    (p.barcode && p.barcode.toLowerCase() === search)
  );
  if (product) {
    const newItem: BulkReceiveItem = {
      id: Date.now().toString(),
      product_id: product.id,
      product_name: product.name,
      product_barcode: product.barcode,
      quantity: '1',
      unit_cost: '',
      is_new: false,
      search: ''
    };
    setBulkItems(prev => [...prev, newItem]);
    setBulkProductSearch('');
  } else {
    alert('Product not found. Please add it first or check the spelling.');
  }
};

const handleBulkReceive = async () => {
    // Validate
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
      // Generate ONE receive number for all items in this bulk receive using sequential function
      const receiveNumber = bulkRef || await getNextReceiveNumber(bulkStore);

      for (const item of validItems) {
        const qty = parseInt(item.quantity);
        const cost = parseFloat(item.unit_cost) || 0;

        // Get current stock
        const existingStock = await db.product_stock
          .filter((ps: any) => ps.product_id === item.product_id && ps.store_id === bulkStore && !ps.deleted_at)
          .first();

        const currentQty = existingStock?.stock_quantity || 0;
        const newQty = currentQty + qty;

        // Update stock
        if (existingStock) {
          const updated = markUpdated(existingStock);
          await db.product_stock.update(existingStock.id, { stock_quantity: newQty, sync_status: 'pending_update', version: updated.version, updated_at: updated.updated_at });
          await syncQueue.enqueue('product_stock', 'update', existingStock.id, { ...existingStock, stock_quantity: newQty });
        } else {
          const entity = { ...createBaseEntity(), product_id: item.product_id, store_id: bulkStore, stock_quantity: newQty, sync_status: 'pending_create' };
          await db.product_stock.add(entity);
          await syncQueue.enqueue('product_stock', 'create', entity.id, entity);
        }

        // Record transaction - use the SAME receive number for all items
        const txEntity = { ...createBaseEntity(), product_id: item.product_id, store_id: bulkStore, transaction_type: 'receive', quantity: qty, previous_quantity: currentQty, new_quantity: newQty, unit_cost: cost, total_cost: qty * cost, reference_number: receiveNumber, supplier_name: bulkSupplier || null, notes: 'Bulk receive', created_by: userProfile?.id || null, sync_status: 'pending_create' };
        await db.stock_transactions.add(txEntity);
        await syncQueue.enqueue('stock_transactions', 'create', txEntity.id, txEntity);
      }

// Store the receive number to display
setLastReceiveNumber(receiveNumber);
setLastReceiveItemCount(validItems.length);
const totalQty = validItems.reduce((sum, item) => sum + parseInt(item.quantity), 0);
setLastReceiveTotalQty(totalQty);

alert(`Successfully received ${validItems.length} item(s)!\nTotal Qty: ${totalQty}\nReceive #: ${receiveNumber}`);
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
      // Generate request number from Dexie
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const allReqs = await db.order_requests
        .filter((r: any) => r.request_number && r.request_number.startsWith(`REQ${today}`) && !r.deleted_at)
        .toArray();
      let nextNum = 1;
      const sorted = allReqs.sort((a: any, b: any) => (b.request_number || '').localeCompare(a.request_number || ''));
      if (sorted.length > 0) {
        const lastNum = parseInt(sorted[0].request_number.split('-').pop() || '0');
        if (!isNaN(lastNum)) nextNum = lastNum + 1;
      }
      const requestNumber = `REQ${today}-${nextNum.toString().padStart(3, '0')}`;

      // Create order request
      const requestId = await dbAdd('order_requests', {
        request_number: requestNumber,
        store_id: orderRequestStore,
        status: 'pending',
        notes: orderRequestNotes || null,
        requested_by: userProfile?.id || null,
      });

      // Add order request items
      for (const item of validItems) {
        await dbAdd('order_request_items', {
          request_id: requestId,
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
      // Update request status - don't update approved_by to avoid RLS issues
      const { error } = await supabase
        .from('order_requests')
        .update({
          status: 'approved',
          approved_at: new Date().toISOString(),
        })
        .eq('id', requestId);

      if (error) {
        console.error('Approve error:', error);
        // Try alternative approach
        const { error: altError } = await supabase
          .from('order_requests')
          .update({ status: 'approved' })
          .eq('id', requestId);
        if (altError) throw altError;
      }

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
      const { error } = await supabase
        .from('order_requests')
        .update({
          status: 'rejected',
          approved_at: new Date().toISOString(),
          notes: reason,
        })
        .eq('id', requestId);

      if (error) {
        // Try alternative approach
        const { error: altError } = await supabase
          .from('order_requests')
          .update({ status: 'rejected', notes: reason })
          .eq('id', requestId);
        if (altError) throw altError;
      }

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
    // Always fetch ALL stores for transfer "To Store" dropdown
    let data = await db.stores.filter((item: any) => item.is_active === true).toArray();
    data.sort((a, b) => (a.name_en || '').localeCompare(b.name_en || ''));
    if (data) {
      setTransferStores(data.map(s => ({ id: s.id, name_en: s.name_en, store_category: s.store_category, receive_prefix: s.receive_prefix, store_price: s.store_price })));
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

// Quick add product for transfer
const handleQuickAddTransferProduct = () => {
if (!transferProductSearch.trim()) return;
const search = transferProductSearch.trim().toLowerCase();
const product = products.find(p =>
p.name.toLowerCase().includes(search) ||
(p.barcode && p.barcode.toLowerCase() === search)
);
if (product) {
const newItem: TransferItem = {
id: Date.now().toString(),
product_id: product.id,
product_name: product.name,
product_barcode: product.barcode,
quantity: 1,
search: ''
};
setTransferItems(prev => [...prev, newItem]);
setTransferProductSearch('');
} else {
alert('Product not found. Please check the spelling.');
}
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
      // Generate transfer number using sequential function
      const transferNumber = await getNextTransferNumber();

      // Create transfer record
      const transferId = await dbAdd('stock_transfers', {
        transfer_number: transferNumber,
        from_store_id: transferFromStore,
        to_store_id: transferToStore,
        notes: transferNotes || null,
        status: 'pending',
        completed_at: '',
        reviewed_by: null,
        reviewed_at: '',
        review_notes: '',
      });

      // Add transfer items
      for (const item of validItems) {
        await dbAdd('stock_transfer_items', {
          transfer_id: transferId,
          product_id: item.product_id,
          quantity: item.quantity,
          product_name: item.product_name || '',
          notes: '',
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

      const items = await db.stock_transfer_items
        .filter((i: any) => i.transfer_id === transferId && !i.deleted_at)
        .toArray();

      for (const item of items) {
        const qty = item.quantity;

        // Decrease source store stock
        const sourceStock = await db.product_stock
          .filter((ps: any) => ps.product_id === item.product_id && ps.store_id === transfer.from_store_id && !ps.deleted_at)
          .first();
        if (sourceStock) {
          const newSourceQty = (sourceStock.stock_quantity || 0) - qty;
          const updated = markUpdated(sourceStock);
          await db.product_stock.update(sourceStock.id, { stock_quantity: Math.max(0, newSourceQty), sync_status: 'pending_update', version: updated.version, updated_at: updated.updated_at });
          await syncQueue.enqueue('product_stock', 'update', sourceStock.id, { ...sourceStock, stock_quantity: newSourceQty });
        }

        // Increase destination store stock
        const destStock = await db.product_stock
          .filter((ps: any) => ps.product_id === item.product_id && ps.store_id === transfer.to_store_id && !ps.deleted_at)
          .first();
        if (destStock) {
          const newDestQty = (destStock.stock_quantity || 0) + qty;
          const updated = markUpdated(destStock);
          await db.product_stock.update(destStock.id, { stock_quantity: newDestQty, sync_status: 'pending_update', version: updated.version, updated_at: updated.updated_at });
          await syncQueue.enqueue('product_stock', 'update', destStock.id, { ...destStock, stock_quantity: newDestQty });
        } else {
          const entity = { ...createBaseEntity(), product_id: item.product_id, store_id: transfer.to_store_id, stock_quantity: qty, sync_status: 'pending_create' };
          await db.product_stock.add(entity);
          await syncQueue.enqueue('product_stock', 'create', entity.id, entity);
        }

        // Record outbound transaction
        const outTx = { ...createBaseEntity(), product_id: item.product_id, store_id: transfer.from_store_id, transaction_type: 'transfer_out', quantity: -qty, previous_quantity: sourceStock?.stock_quantity || 0, new_quantity: Math.max(0, (sourceStock?.stock_quantity || 0) - qty), unit_cost: 0, total_cost: 0, reference_number: transfer.transfer_number || '', sync_status: 'pending_create' };
        await db.stock_transactions.add(outTx);
        await syncQueue.enqueue('stock_transactions', 'create', outTx.id, outTx);

        // Record inbound transaction
        const inTx = { ...createBaseEntity(), product_id: item.product_id, store_id: transfer.to_store_id, transaction_type: 'transfer_in', quantity: qty, previous_quantity: destStock?.stock_quantity || 0, new_quantity: (destStock?.stock_quantity || 0) + qty, unit_cost: 0, total_cost: 0, reference_number: transfer.transfer_number || '', sync_status: 'pending_create' };
        await db.stock_transactions.add(inTx);
        await syncQueue.enqueue('stock_transactions', 'create', inTx.id, inTx);
      }

      // Update transfer status
      const updatedTransfer = markUpdated(transfer);
      await db.stock_transfers.update(transferId, { status: 'completed', completed_at: new Date().toISOString(), sync_status: 'pending_update', version: updatedTransfer.version, updated_at: updatedTransfer.updated_at });
      await syncQueue.enqueue('stock_transfers', 'update', transferId, { ...transfer, status: 'completed' });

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
      const existing = await db.stock_transfers.get(transferId);
      if (existing) {
        const updated = markUpdated(existing);
        await db.stock_transfers.update(transferId, {
          status: 'cancelled',
          notes: reason,
          sync_status: 'pending_update',
          version: updated.version,
          updated_at: updated.updated_at,
        });
        await syncQueue.enqueue('stock_transfers', 'update', transferId, { ...existing, status: 'cancelled' });
      }
      alert('Transfer cancelled successfully!');
      fetchTransfers();
    } catch (err: any) {
      console.error(err);
      alert('Error cancelling transfer: ' + err.message);
    }
  };


  // Stock Count Functions
  const handleCreateCountSession = async () => {
    if (!countStore) {
      alert('Please select a store for stock counting');
      return;
    }
    setCreatingSession(true);
    try {
      // Generate session number
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const allSessions = await db.stock_count_sessions
        .filter((s: any) => s.session_number && s.session_number.startsWith(`SC${today}`) && !s.deleted_at)
        .toArray();
      let nextNum = 1;
      const sorted = allSessions.sort((a: any, b: any) => (b.session_number || '').localeCompare(a.session_number || ''));
      if (sorted.length > 0) {
        const lastNum = parseInt(sorted[0].session_number.split('-').pop() || '0');
        if (!isNaN(lastNum)) nextNum = lastNum + 1;
      }
      const sessionNumber = `SC${today}-${nextNum.toString().padStart(3, '0')}`;

      // Create session
      const sessionId = await dbAdd('stock_count_sessions', {
        session_number: sessionNumber,
        store_id: countStore,
        status: 'draft',
        notes: countNotes || '',
        counted_by: userProfile?.id || null,
        counted_at: '',
        reviewed_by: null,
        reviewed_at: '',
        rejection_reason: '',
      });

      // Populate entries with all products from this store
      const stockItems = await db.product_stock
        .filter((ps: any) => ps.store_id === countStore && !ps.deleted_at)
        .toArray();
      for (const stock of stockItems) {
        await dbAdd('stock_count_entries', {
          session_id: sessionId,
          product_id: stock.product_id,
          system_quantity: stock.stock_quantity || 0,
          counted_quantity: null,
          variance: null,
          variance_reason: '',
          is_counted: false,
          counted_notes: '',
        });
      }
      
      alert('Stock count session created successfully!');
      setShowNewSessionModal(false);
      setCountStore('');
      setCountNotes('');
      fetchStockCountSessions();
      
      // Open the new session
      const store = await db.stores.get(countStore);
      setCurrentSession({ id: sessionId, session_number: sessionNumber, store_id: countStore, status: 'draft', notes: countNotes || '', counted_by: userProfile?.id || null, counted_at: '', reviewed_by: null, reviewed_at: '', rejection_reason: '', stores: store || { name_en: '' } });
      fetchCountEntries(sessionId);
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
      
      const existing = await db.stock_count_entries.get(entryId);
      if (existing) {
        const updated = markUpdated(existing);
        await db.stock_count_entries.update(entryId, {
          counted_quantity: countedQty,
          variance: variance,
          is_counted: countedQty !== null,
          updated_at: new Date().toISOString(),
          sync_status: 'pending_update',
          version: updated.version,
        });
        await syncQueue.enqueue('stock_count_entries', 'update', entryId, { ...existing, counted_quantity: countedQty, variance });
      }
      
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
      const session = await db.stock_count_sessions.get(currentSession.id);
      if (session) {
        const updated = markUpdated(session);
        await db.stock_count_sessions.update(currentSession.id, {
          status: 'submitted',
          counted_by: userProfile?.id || session.counted_by,
          counted_at: new Date().toISOString(),
          sync_status: 'pending_update',
          version: updated.version,
          updated_at: updated.updated_at,
        });
        await syncQueue.enqueue('stock_count_sessions', 'update', currentSession.id, { ...session, status: 'submitted' });
      }
      
      alert('Stock count submitted for approval!');
      fetchStockCountSessions();
      
      // Refresh current session
      const fresh = await db.stock_count_sessions.get(currentSession.id);
      if (fresh) {
        const store = await db.stores.get(fresh.store_id || '');
        setCurrentSession({ ...fresh, stores: store || { name_en: '' } });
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
      const session = await db.stock_count_sessions.get(currentSession.id);
      if (!session) throw new Error('Session not found');

      const entries = await db.stock_count_entries
        .filter((e: any) => e.session_id === currentSession.id && !e.deleted_at)
        .toArray();

      for (const entry of entries) {
        if (entry.is_counted && entry.variance !== null && entry.variance !== 0) {
          // Update product stock
          const existingStock = await db.product_stock
            .filter((ps: any) => ps.product_id === entry.product_id && ps.store_id === session.store_id && !ps.deleted_at)
            .first();
          if (existingStock) {
            const newQty = Math.max(0, (existingStock.stock_quantity || 0) + entry.variance);
            const updated = markUpdated(existingStock);
            await db.product_stock.update(existingStock.id, { stock_quantity: newQty, sync_status: 'pending_update', version: updated.version, updated_at: updated.updated_at });
            await syncQueue.enqueue('product_stock', 'update', existingStock.id, { ...existingStock, stock_quantity: newQty });

            // Record transaction
            const tx = { ...createBaseEntity(), product_id: entry.product_id, store_id: session.store_id, transaction_type: 'count_adjustment', quantity: entry.variance, previous_quantity: existingStock.stock_quantity || 0, new_quantity: newQty, unit_cost: 0, total_cost: 0, reference_number: session.session_number || '', sync_status: 'pending_create' };
            await db.stock_transactions.add(tx);
            await syncQueue.enqueue('stock_transactions', 'create', tx.id, tx);
          }
        }
      }

      // Update session status
      const updatedSession = markUpdated(session);
      await db.stock_count_sessions.update(currentSession.id, {
        status: 'approved',
        reviewed_by: userProfile?.id || session.reviewed_by,
        reviewed_at: new Date().toISOString(),
        sync_status: 'pending_update',
        version: updatedSession.version,
        updated_at: updatedSession.updated_at,
      });
      await syncQueue.enqueue('stock_count_sessions', 'update', currentSession.id, { ...session, status: 'approved' });

      alert('Stock count approved! Stock has been adjusted.');
      fetchStockCountSessions();
      fetchStockOverview();
      fetchProducts();
      
      // Refresh current session
      const fresh = await db.stock_count_sessions.get(currentSession.id);
      if (fresh) {
        const store = await db.stores.get(fresh.store_id || '');
        setCurrentSession({ ...fresh, stores: store || { name_en: '' } });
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
      const session = await db.stock_count_sessions.get(currentSession.id);
      if (session) {
        const updated = markUpdated(session);
        await db.stock_count_sessions.update(currentSession.id, {
          status: 'rejected',
          rejection_reason: reason,
          reviewed_by: userProfile?.id || session.reviewed_by,
          reviewed_at: new Date().toISOString(),
          sync_status: 'pending_update',
          version: updated.version,
          updated_at: updated.updated_at,
        });
        await syncQueue.enqueue('stock_count_sessions', 'update', currentSession.id, { ...session, status: 'rejected', rejection_reason: reason });
      }
      
      alert('Stock count rejected!');
      fetchStockCountSessions();
      
      // Refresh current session
      const fresh = await db.stock_count_sessions.get(currentSession.id);
      if (fresh) {
        const store = await db.stores.get(fresh.store_id || '');
        setCurrentSession({ ...fresh, stores: store || { name_en: '' } });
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
const addAdjustmentItem = () => {
setAdjustItems([...adjustItems, {
id: Date.now().toString(),
product_id: '',
adjustment_type: 'increase',
quantity: '',
reason: '',
search: ''
}]);
};

const updateAdjustmentItem = (id: string, field: keyof AdjustmentItem, value: string) => {
setAdjustItems(items => items.map(item => {
if (item.id === id) {
const updated = { ...item, [field]: value };
if (field === 'product_id' && value) {
const product = products.find(p => p.id === value);
if (product) {
updated.product_name = product.name;
updated.product_barcode = product.barcode;
}
}
return updated;
}
return item;
}));
};

const removeAdjustmentItem = (id: string) => {
setAdjustItems(items => items.filter(item => item.id !== id));
};

// Quick add product for adjustment
const handleQuickAddAdjustmentProduct = () => {
if (!adjustProductSearch.trim()) return;
const search = adjustProductSearch.trim().toLowerCase();
const product = products.find(p =>
p.name.toLowerCase().includes(search) ||
(p.barcode && p.barcode.toLowerCase() === search)
);
if (product) {
const newItem: AdjustmentItem = {
id: Date.now().toString(),
product_id: product.id,
product_name: product.name,
product_barcode: product.barcode,
adjustment_type: 'increase',
quantity: '',
reason: '',
search: ''
};
setAdjustItems(prev => [...prev, newItem]);
setAdjustProductSearch('');
} else {
alert('Product not found. Please check the spelling.');
}
};

const handleCreateAdjustment = async () => {
const validItems = adjustItems.filter(item => item.product_id && item.quantity);
if (validItems.length === 0) {
alert('Please add at least one valid item');
return;
}
if (!adjustStore) {
alert('Please select a store');
return;
}

setAdjustProcessing(true);
let successCount = 0;
let errorMessages: string[] = [];

try {
for (const item of validItems) {
const qty = parseInt(item.quantity);
if (item.adjustment_type === 'decrease') {
// Check current stock
const existingStock = await db.product_stock
.filter((ps: any) => ps.product_id === item.product_id && ps.store_id === adjustStore && !ps.deleted_at)
.first();
const currentQty = existingStock?.stock_quantity || 0;
if (currentQty < qty) {
errorMessages.push(`${item.product_name}: Cannot decrease below 0 (current: ${currentQty})`);
continue;
}
}

// Execute adjustment locally
const existingStock = await db.product_stock
.filter((ps: any) => ps.product_id === item.product_id && ps.store_id === adjustStore && !ps.deleted_at)
.first();
const qtyBefore = existingStock?.stock_quantity || 0;
const newQty = item.adjustment_type === 'increase' ? qtyBefore + qty : Math.max(0, qtyBefore - qty);

// Update product stock
if (existingStock) {
const updated = markUpdated(existingStock);
await db.product_stock.update(existingStock.id, { stock_quantity: newQty, sync_status: 'pending_update', version: updated.version, updated_at: updated.updated_at });
await syncQueue.enqueue('product_stock', 'update', existingStock.id, { ...existingStock, stock_quantity: newQty });
} else {
const entity = { ...createBaseEntity(), product_id: item.product_id, store_id: adjustStore, stock_quantity: newQty, sync_status: 'pending_create' };
await db.product_stock.add(entity);
await syncQueue.enqueue('product_stock', 'create', entity.id, entity);
}

// Create adjustment record
const adjustEntity = { ...createBaseEntity(), product_id: item.product_id, store_id: adjustStore, adjustment_type: item.adjustment_type, quantity_before: qtyBefore, quantity_after: newQty, adjustment_quantity: qty, reason: item.reason || '', reference_number: '', created_by: userProfile?.id || null, sync_status: 'pending_create' };
await db.stock_adjustments.add(adjustEntity);
await syncQueue.enqueue('stock_adjustments', 'create', adjustEntity.id, adjustEntity);

// Record transaction
const tx = { ...createBaseEntity(), product_id: item.product_id, store_id: adjustStore, transaction_type: item.adjustment_type === 'increase' ? 'adjustment_in' : 'adjustment_out', quantity: item.adjustment_type === 'increase' ? qty : -qty, previous_quantity: qtyBefore, new_quantity: newQty, unit_cost: 0, total_cost: 0, reference_number: '', sync_status: 'pending_create' };
await db.stock_transactions.add(tx);
await syncQueue.enqueue('stock_transactions', 'create', tx.id, tx);

successCount++;
}

if (successCount > 0) {
alert(`Stock adjustment completed! ${successCount} item(s) adjusted.${errorMessages.length > 0 ? '\nErrors:\n' + errorMessages.join('\n') : ''}`);
setShowAdjustmentModal(false);
setAdjustItems([]);
setAdjustProductSearch('');
fetchAdjustments();
fetchStockOverview();
fetchProducts();
setRealTimeUpdate(prev => prev + 1);
} else {
alert('No items were adjusted. Errors:\n' + errorMessages.join('\n'));
}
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
    const { data } = await supabase
      .from('order_request_items')
      .select('*, products(name, barcode)')
      .eq('order_request_id', requestId);
    return data || [];
  };

  // Export to CSV
  const exportOrderRequestToCSV = async (request: OrderRequest) => {
    const items = await fetchOrderRequestItems(request.id);
    const storeName = stores.find(s => s.id === request.store_id)?.name_en || 'Unknown';
    
    // Create CSV content
    const headers = ['Product', 'Barcode', 'Quantity', 'Unit Cost', 'Total Cost'];
    const rows = items.map(item => [
      item.products?.name || '',
      item.products?.barcode || '',
      item.quantity,
      (item.unit_cost || 0).toFixed(2),
      (item.quantity * (item.unit_cost || 0)).toFixed(2)
    ]);
    
    const csvContent = [
      `Order Request: ${request.request_number}`,
      `Store: ${storeName}`,
      `Status: ${request.status}`,
      `Date: ${new Date(request.created_at).toLocaleDateString()}`,
      `Requested By: ${(request as any).user_profiles?.full_name || (request as any).user_profiles?.email || '-'}`,
      ...(request.notes ? [`Notes: ${request.notes}`] : []),
      '', // Empty line
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `order-request-${request.request_number}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportOrderRequestToExcel = async (request: OrderRequest) => {
  const items = await fetchOrderRequestItems(request.id);

  const headers = ['Product', 'Barcode', 'Quantity', 'Unit Cost', 'Total Cost'];
  const rows = items.map(item => [
    item.products?.name || '',
    item.products?.barcode || '',
    item.quantity,
    item.unit_cost || 0,
    (item.quantity * (item.unit_cost || 0)).toFixed(2)
  ]);

  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = [{ wch: 30 }, { wch: 15 }, { wch: 10 }, { wch: 12 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Order Request');
  XLSX.writeFile(wb, `order-request-${request.request_number}.xlsx`);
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
    // Fetch items with product details
    const { data: items } = await supabase
      .from('order_request_items')
      .select('*, products(name, barcode)')
      .eq('order_request_id', request.id);
    
    // Fetch user profile for requested_by
    const { data: userProfiles } = await supabase
      .from('user_profiles')
      .select('full_name, email')
      .eq('id', request.requested_by)
      .maybeSingle();
    
    setSelectedOrderRequest({ ...request, items: items || [], user_profiles: userProfiles } as any);
    setShowOrderRequestDetailModal(true);
  };

  // Notification functions
  const markNotificationAsRead = async (notificationId: string) => {
    try {
      const { error } = await supabase
        .from('stock_notifications')
        .update({ is_read: true })
        .eq('id', notificationId);
      if (!error) fetchNotifications();
    } catch (err) {
      console.log('stock_notifications not available');
    }
  };

  const resolveNotification = async (notificationId: string) => {
    try {
      const { error } = await supabase
        .from('stock_notifications')
        .update({ is_resolved: true, resolved_at: new Date().toISOString() })
        .eq('id', notificationId);
      if (!error) fetchNotifications();
    } catch (err) {
      console.log('stock_notifications not available');
    }
  };

  const markAllAsRead = async () => {
    try {
      const { error } = await supabase
        .from('stock_notifications')
        .update({ is_read: true })
        .eq('is_read', false);
      if (!error) fetchNotifications();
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

const totalBulkQuantity = bulkItems.reduce((sum, item) => {
return sum + (parseInt(item.quantity) || 0);
}, 0);

// Get low stock and out of stock counts for badges
const outOfStockCount = allStockOverview.filter(s => s.stock_quantity < 1).length;
const lowStockCount = allStockOverview.filter(s => s.stock_quantity >= 1 && s.stock_quantity <= (s.min_stock_alert || 5)).length;
const inStockCount = allStockOverview.filter(s => s.stock_quantity > (s.min_stock_alert || 5)).length;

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
{/* Stock Status Summary - visible for all users */}
<div className="flex gap-2">
<div className="px-3 py-1.5 bg-emerald-100 text-emerald-700 rounded-lg text-sm font-medium">
{inStockCount} In Stock
</div>
{lowStockCount > 0 && (
<div className="px-3 py-1.5 bg-amber-100 text-amber-700 rounded-lg text-sm font-medium cursor-pointer hover:bg-amber-200"
onClick={() => { setSelectedStatus('low_stock'); setCurrentPage(1); }}>
{lowStockCount} Low Stock
</div>
)}
{outOfStockCount > 0 && (
<div className="px-3 py-1.5 bg-red-100 text-red-700 rounded-lg text-sm font-medium cursor-pointer hover:bg-red-200"
onClick={() => { setSelectedStatus('out_of_stock'); setCurrentPage(1); }}>
{outOfStockCount} Out of Stock
</div>
)}
</div>
</div>
</div>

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
          { key: 'receive-bulk' as ViewMode, label: 'Receive Bulk Items', icon: Package },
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

{/* Quick Status Filter Buttons */}
<div className="flex gap-1 border border-slate-200 rounded-lg p-1 bg-slate-50">
<button
onClick={() => { setSelectedStatus(''); setCurrentPage(1); }}
className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
selectedStatus === '' ? 'bg-white shadow text-primary-700' : 'text-gray-600 hover:text-gray-900'
}`}
>
All
</button>
<button
onClick={() => { setSelectedStatus('in_stock'); setCurrentPage(1); }}
className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
selectedStatus === 'in_stock' ? 'bg-emerald-100 text-emerald-700 shadow' : 'text-gray-600 hover:text-gray-900'
}`}
>
In Stock ({inStockCount})
</button>
<button
onClick={() => { setSelectedStatus('low_stock'); setCurrentPage(1); }}
className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
selectedStatus === 'low_stock' ? 'bg-amber-100 text-amber-700 shadow' : 'text-gray-600 hover:text-gray-900'
}`}
>
Low Stock ({lowStockCount})
</button>
<button
onClick={() => { setSelectedStatus('out_of_stock'); setCurrentPage(1); }}
className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
selectedStatus === 'out_of_stock' ? 'bg-red-100 text-red-700 shadow' : 'text-gray-600 hover:text-gray-900'
}`}
>
Out ({outOfStockCount})
</button>
</div>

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

{/* BULK RECEIVE HISTORY */}
{view === 'receive-bulk' && (
  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
    <div className="p-6 border-b flex justify-between items-center bg-white sticky top-0 z-10">
      <h2 className="text-xl font-bold text-gray-900">Stock Transfer (Receive) History</h2>
      <button onClick={openBulkReceiveModal} className="px-4 py-2 bg-primary-600 text-white rounded-xl font-semibold flex items-center gap-2 hover:bg-primary-700 transition-colors">
        <Package className="w-5 h-5" /> New Stock Receive
      </button>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-slate-50 border-b">
          <tr>
            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Receive Ref</th>
            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Supplier</th>
            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Total Items</th>
            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Total Value</th>
            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Created By</th>
            <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {bulkReceives.length === 0 ? (
            <tr><td colSpan={8} className="px-6 py-12 text-center text-gray-500">No receive history found.</td></tr>
          ) : (
            bulkReceives.map((receive, idx) => (
              <tr key={idx} className="hover:bg-slate-50">
                <td className="px-6 py-4 font-semibold text-gray-900">{receive.reference_number}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{receive.store_name}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{receive.supplier_name || '-'}</td>
                <td className="px-6 py-4 text-sm font-medium text-gray-900">{receive.total_quantity}</td>
                <td className="px-6 py-4 text-sm font-medium text-gray-900">NAD {receive.total_cost.toFixed(2)}</td>
                <td className="px-6 py-4 text-sm text-gray-500">{new Date(receive.created_at).toLocaleString()}</td>
                <td className="px-6 py-4 text-sm text-gray-500">{receive.created_by}</td>
                <td className="px-6 py-4">
                  <button
                    onClick={() => handleViewBulkReceiveDetails(receive)}
                    className="text-primary-600 hover:text-primary-700 text-sm font-medium flex items-center gap-1"
                  >
                    <Eye className="w-4 h-4" /> View Details
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  </div>
)}

      {/* SINGLE RECEIVE VIEW */}
{view === 'receive' && (
  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
    <div className="p-6 border-b">
      <h2 className="text-xl font-bold text-gray-900">Receive Stock</h2>
      <p className="text-gray-500 mt-1">Receive a single item into stock</p>
    </div>
    <div className="p-6 space-y-4">
      {/* Receive Number */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between">
        <span className="text-sm font-semibold text-emerald-700">Receive Number:</span>
        <span className="text-lg font-bold text-emerald-800 font-mono">
          {receiveRef || (receiveStore ? 'Generating...' : 'Select a store')}
        </span>
      </div>

      {/* Store Selection */}
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-1">Store <span className="text-red-500">*</span></label>
        <select
          value={receiveStore}
          onChange={async e => {
            setReceiveStore(e.target.value);
            if (e.target.value) {
              const ref = await getNextReceiveNumber(e.target.value);
              setReceiveRef(ref);
            } else {
              setReceiveRef('');
            }
          }}
          className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white"
        >
          <option value="">Select store...</option>
          {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
        </select>
      </div>

      {/* Product Selection */}
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-1">Product <span className="text-red-500">*</span></label>
        <div className="relative">
          <input
            type="text"
            value={receiveProductSearch}
            onChange={e => setReceiveProductSearch(e.target.value)}
            placeholder="Search product by name or barcode..."
            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
          />
          {receiveProductSearch.trim() && (
            <div className="absolute z-10 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
              {products.filter(p =>
                p.name.toLowerCase().includes(receiveProductSearch.toLowerCase()) ||
                (p.barcode && p.barcode.toLowerCase().includes(receiveProductSearch.toLowerCase()))
              ).slice(0, 10).map(p => (
                <div
                  key={p.id}
                  onClick={() => {
                    setReceiveProduct(p.id);
                    setReceiveProductSearch(p.name);
                  }}
                  className="px-4 py-2 hover:bg-slate-50 cursor-pointer border-b border-gray-100 last:border-b-0"
                >
                  <div className="font-medium text-gray-900">{p.name}</div>
                  <div className="text-xs text-gray-500">
                    {p.barcode ? `Barcode: ${p.barcode}` : ''} {p.category ? ` | ${p.category}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {receiveProduct && (
          <p className="text-xs text-emerald-600 mt-1">Selected: {products.find(p => p.id === receiveProduct)?.name}</p>
        )}
      </div>

      {/* Quantity and Cost */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Quantity <span className="text-red-500">*</span></label>
          <input
            type="number"
            min="1"
            value={receiveQty}
            onChange={e => setReceiveQty(e.target.value)}
            placeholder="Enter quantity"
            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Unit Cost (NAD)</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={receiveCost}
            onChange={e => setReceiveCost(e.target.value)}
            placeholder="0.00"
            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
          />
        </div>
      </div>

      {/* Supplier */}
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-1">Supplier</label>
        <input
          type="text"
          value={receiveSupplier}
          onChange={e => setReceiveSupplier(e.target.value)}
          placeholder="Supplier name (optional)"
          className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
        />
      </div>

      {/* Notes */}
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-1">Notes</label>
        <textarea
          value={receiveNotes}
          onChange={e => setReceiveNotes(e.target.value)}
          placeholder="Add any notes (optional)"
          rows={3}
          className="w-full px-4 py-2.5 border border-slate-200 rounded-xl"
        />
      </div>

      {/* Submit Button */}
      <button
        onClick={handleReceiveStock}
        disabled={processing || !receiveProduct || !receiveStore || !receiveQty}
        className="w-full flex items-center justify-center gap-2 bg-emerald-600 text-white py-3 rounded-xl font-semibold hover:bg-emerald-700 disabled:opacity-50"
      >
        {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
        {processing ? 'Processing...' : 'Receive Stock'}
      </button>
    </div>
  </div>
)}

      {/* Transfer Detail Modal */}
      {showTransferDetailModal && selectedTransfer && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b">
              <h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-600" />
                Transfer Details
              </h3>
              <button onClick={() => { setShowTransferDetailModal(false); setSelectedTransfer(null); }} className="p-2 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl">
                <div>
                  <p className="text-sm text-gray-500">Transfer Number</p>
                  <p className="font-semibold">{selectedTransfer.transfer_number}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Status</p>
                  <p className="font-semibold">{selectedTransfer.status}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">From Store</p>
                  <p className="font-semibold">{(selectedTransfer as any).from_store?.name_en || '-'}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">To Store</p>
                  <p className="font-semibold">{(selectedTransfer as any).to_store?.name_en || '-'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-sm text-gray-500">Date</p>
                  <p className="font-semibold">{new Date(selectedTransfer.created_at).toLocaleString()}</p>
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

{/* Bulk Receive Modal */}
{showBulkReceiveModal && (
<div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
<div className="bg-white rounded-2xl max-w-3xl w-full shadow-xl max-h-[90vh] overflow-y-auto">
<div className="flex items-center justify-between p-5 border-b">
<h3 className="font-bold text-lg text-gray-900 flex items-center gap-2">
<Package className="w-5 h-5 text-emerald-600" />
New Stock Receive
</h3>
<button onClick={() => setShowBulkReceiveModal(false)} className="p-2 hover:bg-slate-100 rounded-lg">
<X className="w-5 h-5" />
</button>
</div>
<div className="p-5 space-y-4">
{/* Receive Number */}
<div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between">
  <span className="text-sm font-semibold text-emerald-700">Receive Number:</span>
  <span className="text-lg font-bold text-emerald-800 font-mono">{bulkRef || 'Generating...'}</span>
</div>
{/* Store and Supplier */}
<div className="grid grid-cols-2 gap-4">
<div>
<label className="block text-sm font-semibold text-gray-700 mb-1">Store <span className="text-red-500">*</span></label>
<select value={bulkStore} onChange={e => setBulkStore(e.target.value)} className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white">
<option value="">Select store...</option>
{stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
</select>
</div>
<div>
<label className="block text-sm font-semibold text-gray-700 mb-1">Supplier</label>
<input type="text" value={bulkSupplier} onChange={e => setBulkSupplier(e.target.value)} placeholder="Supplier name" className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
</div>
</div>

{/* Category Filter */}
<div>
<label className="block text-sm font-semibold text-gray-700 mb-1">Category Filter</label>
<select value={bulkCategory} onChange={e => setBulkCategory(e.target.value)} className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white">
<option value="">All Categories</option>
{categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
</select>
</div>

{/* Quick Product Search */}
<div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
<div className="relative">
<div className="flex gap-2">
<input
type="text"
value={bulkProductSearch}
onChange={e => setBulkProductSearch(e.target.value)}
placeholder="Search product by name, barcode, or category..."
className="flex-1 px-4 py-2.5 border border-blue-200 rounded-xl"
/>
<button
onClick={() => {
if (!bulkProductSearch.trim()) return;
const search = bulkProductSearch.trim().toLowerCase();
const product = products.find(p =>
p.name.toLowerCase().includes(search) ||
(p.barcode && p.barcode.toLowerCase() === search)
);
if (product) {
const newItem: BulkReceiveItem = {
id: Date.now().toString(),
product_id: product.id,
product_name: product.name,
product_barcode: product.barcode,
quantity: '1',
unit_cost: '',
is_new: false,
search: ''
};
setBulkItems(prev => [...prev, newItem]);
setBulkProductSearch('');
} else {
alert('Product not found. Please check the spelling.');
}
}}
className="px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 flex items-center gap-1"
>
<Plus className="w-4 h-4" /> Quick Add
</button>
</div>
{bulkProductSearch.trim() && (
<div className="absolute z-10 w-full mt-1 bg-white border border-blue-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
{getFilteredProductsForBulk().length === 0 ? (
<div className="p-3 text-gray-500 text-sm">No products found</div>
) : (
getFilteredProductsForBulk().map(p => (
<div
key={p.id}
onClick={() => {
const newItem: BulkReceiveItem = {
id: Date.now().toString(),
product_id: p.id,
product_name: p.name,
product_barcode: p.barcode,
quantity: '1',
unit_cost: '',
is_new: false,
search: ''
};
setBulkItems(prev => [...prev, newItem]);
setBulkProductSearch('');
}}
className="px-4 py-2 hover:bg-blue-50 cursor-pointer border-b border-gray-100 last:border-b-0"
>
<div className="font-medium text-gray-900">{p.name}</div>
<div className="text-xs text-gray-500">
{p.barcode ? `Barcode: ${p.barcode}` : ''} {p.category ? ` | ${p.category}` : ''}
</div>
</div>
))
)}
</div>
)}
</div>
</div>

{/* Items List */}
<div>
<div className="flex justify-between items-center mb-2">
<label className="block text-sm font-semibold text-gray-700">Items</label>
<button onClick={addBulkItem} className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1">
<Plus className="w-4 h-4" /> Add Item
</button>
</div>
{bulkItems.length === 0 ? (
<div className="p-8 text-center text-gray-500 border border-dashed border-slate-200 rounded-xl">
<Package className="w-8 h-8 text-gray-300 mx-auto mb-2" />
<p>No items added</p>
</div>
) : (
<div className="space-y-2">
{bulkItems.map((item, index) => {
const itemSearch = (item as any).search || '';
let filteredProds = products;
if (bulkCategory) {
filteredProds = products.filter(p => p.category === bulkCategory);
}
const searchLower = itemSearch.toLowerCase();
if (itemSearch.trim()) {
filteredProds = filteredProds.filter(p =>
p.name.toLowerCase().includes(searchLower) ||
(p.barcode && p.barcode.toLowerCase().includes(searchLower))
);
}
return (
<div key={item.id} className="flex items-center gap-2 p-3 border border-slate-200 rounded-xl">
<span className="text-sm text-gray-500 w-5">{index + 1}.</span>
<div className="flex-1 relative">
<input
type="text"
value={itemSearch}
onChange={e => updateBulkItem(item.id, 'search' as any, e.target.value)}
placeholder="Search product..."
className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm mb-1"
/>
{itemSearch.trim() && (
<div className="absolute z-10 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
{filteredProds.length === 0 ? (
<div className="p-2 text-gray-500 text-sm">No products found</div>
) : (
filteredProds.map(p => (
<div
key={p.id}
onClick={() => {
updateBulkItem(item.id, 'product_id', p.id);
updateBulkItem(item.id, 'product_name', p.name);
updateBulkItem(item.id, 'product_barcode', p.barcode || '');
updateBulkItem(item.id, 'search' as any, '');
}}
className="px-3 py-2 hover:bg-slate-50 cursor-pointer border-b border-gray-100 last:border-b-0 text-sm"
>
{p.name} {p.barcode ? `(${p.barcode})` : ''}
</div>
))
)}
</div>
)}
{item.product_id && !itemSearch && (
<div className="text-xs text-gray-500 mt-1">Selected: <span className="font-medium">{item.product_name}</span></div>
)}
</div>
<div className="w-20">
<input type="number" min="1" value={item.quantity} onChange={e => updateBulkItem(item.id, 'quantity', e.target.value)} placeholder="Qty" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
</div>
<div className="w-24">
<input type="number" min="0" step="0.01" value={item.unit_cost} onChange={e => updateBulkItem(item.id, 'unit_cost', e.target.value)} placeholder="Cost" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
</div>
<button onClick={() => removeBulkItem(item.id)} className="p-2 text-red-500 hover:bg-red-50 rounded-lg">
<Trash2 className="w-4 h-4" />
</button>
</div>
);
})}
</div>
)}
</div>

{/* Total */}
{bulkItems.length > 0 && (
<div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
<div className="flex justify-between items-center mb-2">
<span className="text-emerald-700 font-medium">{bulkItems.filter(i => i.product_id && i.quantity).length} item(s)</span>
<span className="text-xl font-bold text-emerald-700">NAD {totalBulkCost.toFixed(2)}</span>
</div>
<div className="text-sm text-emerald-600">Total Quantity: {totalBulkQuantity}</div>
</div>
)}

<button
onClick={handleBulkReceive}
disabled={bulkProcessing || bulkItems.length === 0 || !bulkStore}
className="w-full flex items-center justify-center gap-2 bg-emerald-600 text-white py-3 rounded-xl font-semibold hover:bg-emerald-700 disabled:opacity-50"
>
{bulkProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
{bulkProcessing ? 'Processing...' : 'Receive All Items'}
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
<Package className="w-5 h-5 text-emerald-600" />
Stock Receive Details
</h3>
<button onClick={() => { setShowBulkReceiveDetailModal(false); setSelectedBulkReceive(null); }} className="p-2 hover:bg-slate-100 rounded-lg">
<X className="w-5 h-5" />
</button>
</div>
<div className="p-5 space-y-4">
<div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl">
<div>
<p className="text-sm text-gray-500">Receive Number</p>
<p className="font-semibold">{selectedBulkReceive.reference_number}</p>
</div>
<div>
<p className="text-sm text-gray-500">Store</p>
<p className="font-semibold">{selectedBulkReceive.store_name}</p>
</div>
<div>
<p className="text-sm text-gray-500">Date</p>
<p className="font-semibold">{new Date(selectedBulkReceive.created_at).toLocaleString()}</p>
</div>
<div>
<p className="text-sm text-gray-500">Supplier</p>
<p className="font-semibold">{selectedBulkReceive.supplier_name || '-'}</p>
</div>
<div className="col-span-2">
<p className="text-sm text-gray-500">Created By</p>
<p className="font-semibold">{selectedBulkReceive.created_by}</p>
</div>
</div>

<div>
<h4 className="font-semibold text-gray-900 mb-2">Received Items</h4>
<div className="border border-slate-200 rounded-xl overflow-hidden">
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
{bulkReceiveItems.map((item: any) => (
<tr key={item.id}>
<td className="px-4 py-2 text-sm">{(item as any).products?.name || '-'}</td>
<td className="px-4 py-2 text-sm text-gray-500">{(item as any).products?.barcode || '-'}</td>
<td className="px-4 py-2 text-sm text-right font-medium">+{item.quantity}</td>
<td className="px-4 py-2 text-sm text-right">NAD {(item.unit_cost || 0).toFixed(2)}</td>
<td className="px-4 py-2 text-sm text-right font-medium">NAD {(item.quantity * (item.unit_cost || 0)).toFixed(2)}</td>
</tr>
))}
</tbody>
<tfoot className="bg-slate-50">
<tr>
<td colSpan={2} className="px-4 py-2 text-right font-semibold">Total</td>
<td className="px-4 py-2 text-right font-bold">+{selectedBulkReceive.total_quantity}</td>
<td className="px-4 py-2"></td>
<td className="px-4 py-2 text-right font-bold">NAD {selectedBulkReceive.total_cost.toFixed(2)}</td>
</tr>
</tfoot>
</table>
</div>
</div>

<button onClick={() => { setShowBulkReceiveDetailModal(false); setSelectedBulkReceive(null); }} className="w-full bg-slate-100 text-gray-700 px-6 py-3 rounded-xl font-bold hover:bg-slate-200 transition-all">
Close
</button>
</div>
</div>
</div>
</div>
)}

      {/* RECEIVE HISTORY VIEW */}
      {view === 'receive-history' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b">
            <h2 className="text-xl font-bold text-gray-900">Receive History</h2>
            <p className="text-gray-500 mt-1">View all stock receive transactions</p>
          </div>
          {loading ? (
            <div className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" /></div>
          ) : transactions.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <History className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p>No receive history found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Ref Number</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Qty</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Unit Cost</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Supplier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.filter(t => t.transaction_type === 'receive').map((tx, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-6 py-4 text-sm text-gray-500">{new Date(tx.created_at).toLocaleString()}</td>
                      <td className="px-6 py-4 font-semibold text-gray-900">{tx.reference_number || '-'}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{tx.products?.name || '-'}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{tx.stores?.name_en || '-'}</td>
                      <td className="px-6 py-4 text-sm font-medium text-emerald-600">+{tx.quantity}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">NAD {(tx.unit_cost || 0).toFixed(2)}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{tx.supplier_name || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {totalPages > 1 && (
            <div className="p-4 border-t flex items-center justify-between">
              <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                className="px-4 py-2 border rounded-lg disabled:opacity-50">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span>Page {currentPage} of {totalPages}</span>
              <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                className="px-4 py-2 border rounded-lg disabled:opacity-50">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* ORDER REQUESTS VIEW */}
      {view === 'order-requests' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b flex justify-between items-center">
            <h2 className="text-xl font-bold text-gray-900">Order Requests</h2>
            <button onClick={() => { setShowOrderRequestModal(true); setOrderRequestStore(selectedStore); }}
              className="px-4 py-2 bg-primary-600 text-white rounded-xl font-semibold flex items-center gap-2 hover:bg-primary-700">
              <Plus className="w-5 h-5" /> New Request
            </button>
          </div>
          {orderRequests.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p>No order requests found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Request #</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Requested By</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orderRequests.map((req, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-6 py-4 font-semibold text-gray-900">{req.request_number}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{req.stores?.name_en || '-'}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                          req.status === 'approved' ? 'bg-emerald-100 text-emerald-700' :
                          req.status === 'rejected' ? 'bg-red-100 text-red-700' :
                          'bg-amber-100 text-amber-700'
                        }`}>{req.status}</span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{(req as any).user_profiles?.full_name || (req as any).user_profiles?.email || '-'}</td>
                      <td className="px-6 py-4 text-sm text-gray-500">{new Date(req.created_at).toLocaleString()}</td>
                      <td className="px-6 py-4">
                        <button onClick={() => handleViewOrderRequestDetails(req)}
                          className="text-primary-600 hover:text-primary-700 text-sm font-medium flex items-center gap-1">
                          <Eye className="w-4 h-4" /> View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* STOCK COUNT VIEW */}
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
                  onClick={() => { setShowNewSessionModal(true); setCountStore(selectedStore); }}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" /> New Count Session
                </button>
              </div>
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
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Created</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stockCountSessions.map((session, i) => (
                          <tr key={i} className="hover:bg-slate-50">
                            <td className="px-6 py-4 font-semibold text-gray-900">{session.session_number}</td>
                            <td className="px-6 py-4 text-sm text-gray-600">{session.stores?.name_en || '-'}</td>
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
                            <td className="px-6 py-4 text-sm text-gray-500">{new Date(session.created_at).toLocaleString()}</td>
                            <td className="px-6 py-4">
                              <button
                                onClick={() => { setCurrentSession(session); fetchCountEntries(session.id); }}
                                className="text-primary-600 hover:text-primary-700 text-sm font-medium flex items-center gap-1"
                              >
                                <Eye className="w-4 h-4" /> View / Count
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
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-4">
                    <button
                      onClick={handleBackToSessions}
                      className="text-gray-600 hover:text-gray-900 flex items-center gap-1"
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
                  <div className="flex items-center gap-2 flex-wrap">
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
                    {currentSession.status === 'pending_approval' && isAdmin && (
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
                              <td className="px-6 py-4 font-medium text-gray-900">{entry.products?.name}</td>
                              <td className="px-6 py-4 text-sm text-gray-500">{entry.products?.barcode || '-'}</td>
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
                                <td className="px-6 py-4 font-medium text-gray-900">{entry.products?.name}</td>
                                <td className="px-6 py-4 text-sm text-gray-500">{entry.products?.barcode || '-'}</td>
                                <td className="px-6 py-4 text-sm text-gray-500">{entry.products?.category || '-'}</td>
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

      {/* STOCK TRANSFER VIEW */}
      {view === 'transfer' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b flex justify-between items-center">
            <h2 className="text-xl font-bold text-gray-900">Stock Transfers</h2>
            <button onClick={() => { setShowTransferModal(true); setTransferFromStore(selectedStore); }}
              className="px-4 py-2 bg-primary-600 text-white rounded-xl font-semibold flex items-center gap-2 hover:bg-primary-700">
              <Plus className="w-5 h-5" /> New Transfer
            </button>
          </div>
          {transfers.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <ArrowRightLeft className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p>No stock transfers found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Transfer #</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">From</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">To</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transfers.map((transfer, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-6 py-4 font-semibold text-gray-900">{transfer.transfer_number}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{(transfer as any).from_store?.name_en || '-'}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{(transfer as any).to_store?.name_en || '-'}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                          transfer.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                          transfer.status === 'cancelled' ? 'bg-red-100 text-red-700' :
                          'bg-amber-100 text-amber-700'
                        }`}>{transfer.status}</span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">{new Date(transfer.created_at).toLocaleString()}</td>
                      <td className="px-6 py-4 flex gap-2">
                        <button onClick={() => handleViewTransferDetails(transfer)}
                          className="text-primary-600 hover:text-primary-700 text-sm font-medium flex items-center gap-1">
                          <Eye className="w-4 h-4" /> View
                        </button>
                        {transfer.status === 'pending' && isAdmin && (
                          <button onClick={() => handleCompleteTransfer(transfer.id)}
                            className="text-emerald-600 hover:text-emerald-700 text-sm font-medium flex items-center gap-1">
                            <Check className="w-4 h-4" /> Complete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ITEM MOVEMENT VIEW */}
      {view === 'item-movement' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b">
            <h2 className="text-xl font-bold text-gray-900">Item Movement Report</h2>
            <p className="text-gray-500 mt-1">Track stock movements for a product</p>
          </div>
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Store</label>
                <select value={movementStore} onChange={e => setMovementStore(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white">
                  <option value="">Select store...</option>
                  {stores.map(s => <option key={s.id} value={s.id}>{s.name_en}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Product</label>
                <select value={movementProduct} onChange={e => setMovementProduct(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white">
                  <option value="">Select product...</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">From Date</label>
                <input type="date" value={movementFromDate} onChange={e => setMovementFromDate(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">To Date</label>
                <input type="date" value={movementToDate} onChange={e => setMovementToDate(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <button onClick={fetchItemMovement}
              disabled={!movementStore || !movementProduct || !movementFromDate || !movementToDate}
              className="px-6 py-2.5 bg-primary-600 text-white rounded-xl font-semibold hover:bg-primary-700 disabled:opacity-50">
              Generate Report
            </button>

            {movementLoading ? (
              <div className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" /></div>
            ) : movementData.length > 0 ? (
              <div className="mt-6">
                <div className="bg-slate-50 p-4 rounded-xl mb-4">
                  <p className="text-sm text-gray-600">Opening Balance: <span className="font-bold">{openingBalance}</span></p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b">
                      <tr>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Type</th>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Reference</th>
                        <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Qty</th>
                        <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {movementData.map((m: any, i: number) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-4 py-2 text-sm text-gray-500">{new Date(m.date).toLocaleString()}</td>
                          <td className="px-4 py-2 text-sm">
                            <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                              m.type === 'Receive' ? 'bg-emerald-100 text-emerald-700' :
                              m.type === 'Sale' ? 'bg-red-100 text-red-700' :
                              m.type === 'Transfer In' ? 'bg-blue-100 text-blue-700' :
                              m.type === 'Transfer Out' ? 'bg-orange-100 text-orange-700' :
                              'bg-purple-100 text-purple-700'
                            }`}>{m.type}</span>
                          </td>
                          <td className="px-4 py-2 text-sm text-gray-600">{m.reference}</td>
                          <td className={`px-4 py-2 text-sm text-right font-medium ${m.quantity > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                            {m.quantity > 0 ? '+' : ''}{m.quantity}
                          </td>
                          <td className="px-4 py-2 text-sm text-right font-bold">{m.balance}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="p-12 text-center text-gray-500">
                <Calendar className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p>Select filters and click Generate Report to view movement data</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ADJUSTMENTS VIEW */}
      {view === 'adjustments' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b flex justify-between items-center">
            <h2 className="text-xl font-bold text-gray-900">Stock Adjustments</h2>
            <button onClick={() => { setShowAdjustmentModal(true); setAdjustStore(selectedStore); }}
              className="px-4 py-2 bg-primary-600 text-white rounded-xl font-semibold flex items-center gap-2 hover:bg-primary-700">
              <Plus className="w-5 h-5" /> New Adjustment
            </button>
          </div>
          {adjustments.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <Edit3 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p>No stock adjustments found</p>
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
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Before</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">After</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adjustments.map((adj, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-6 py-4 font-semibold text-gray-900">{adj.adjustment_number || '-'}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{adj.products?.name || '-'}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{adj.stores?.name_en || '-'}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                          adj.adjustment_type === 'increase' ? 'bg-emerald-100 text-emerald-700' :
                          adj.adjustment_type === 'decrease' ? 'bg-red-100 text-red-700' :
                          'bg-blue-100 text-blue-700'
                        }`}>{adj.adjustment_type}</span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{adj.quantity_before}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{adj.quantity_after}</td>
                      <td className="px-6 py-4 text-sm text-gray-500">{new Date(adj.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ALL TRANSACTIONS VIEW (HISTORY) */}
      {view === 'history' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b">
            <h2 className="text-xl font-bold text-gray-900">All Transactions</h2>
            <p className="text-gray-500 mt-1">View all stock transactions</p>
          </div>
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
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Ref Number</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Store</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Qty</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((tx, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-6 py-4 text-sm text-gray-500">{new Date(tx.created_at).toLocaleString()}</td>
                      <td className="px-6 py-4">
                        {getTypeBadge(tx.transaction_type)}
                      </td>
                      <td className="px-6 py-4 font-semibold text-gray-900">{tx.reference_number || '-'}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{tx.products?.name || '-'}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{tx.stores?.name_en || '-'}</td>
                      <td className={`px-6 py-4 text-sm font-medium ${
                        tx.transaction_type === 'receive' ? 'text-emerald-600' :
                        tx.transaction_type === 'adjustment' ? 'text-purple-600' :
                        'text-gray-900'
                      }`}>
                        {tx.transaction_type === 'receive' ? '+' : ''}{tx.quantity}
                      </td>
                      <td className="px-6 py-4 text-sm font-medium text-gray-900">{tx.new_quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {totalPages > 1 && (
            <div className="p-4 border-t flex items-center justify-between">
              <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                className="px-4 py-2 border rounded-lg disabled:opacity-50">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span>Page {currentPage} of {totalPages}</span>
              <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                className="px-4 py-2 border rounded-lg disabled:opacity-50">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

    </div>
  );
}
}
