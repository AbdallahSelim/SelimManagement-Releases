import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { db } from '../db/database';
import { nowISO } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from './AuthContext';

export interface AppNotification {
  id: string;
  type: 'low_stock' | 'out_of_stock' | 'purchase' | 'task' | 'progress' | 'receipt';
  title: string;
  message: string;
  reference_id?: string;
  reference_type?: string;
  is_read: boolean;
  created_at: string;
  priority?: 'low' | 'medium' | 'high' | 'critical';
}

interface NotificationContextType {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  dismissNotification: (id: string) => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { userProfile } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAllNotifications = useCallback(async () => {
    if (!userProfile) return;
    setLoading(true);

    try {
      const allNotifications: AppNotification[] = [];
      const now = new Date().toISOString();

      // 1. Low stock & out of stock products
      try {
        const allStores = await db.stores.filter((s: any) => s.is_active === true && !s.deleted_at).toArray();
        const visibleStoreIds = userProfile.store_id
          ? [userProfile.store_id]
          : allStores.map((store: any) => store.id);
        const storeMap = new Map(allStores.map((store: any) => [store.id, store.name_en || store.name_ar || store.id]));

        const stockData = await db.product_stock
          .filter((s: any) => {
            if (s.deleted_at) return false;
            if (!visibleStoreIds.includes(s.store_id)) return false;
            return s.stock_quantity <= 10;
          })
          .toArray();

        if (stockData && stockData.length > 0) {
          const productIds = [...new Set(stockData.map(s => s.product_id))];
          const prodData = await db.products
            .filter((p: any) => productIds.includes(p.id) && !p.deleted_at)
            .toArray();

          const productMap = new Map(prodData?.map((p: any) => [p.id, p]) || []);

          stockData.forEach(item => {
            const product: any = productMap.get(item.product_id);
            const pName = product?.name || 'Unknown';
            const threshold = product?.min_stock_alert ?? 5;
            const storeName = storeMap.get(item.store_id) || 'Unknown Store';

            if (item.stock_quantity <= 0) {
              allNotifications.push({
                id: `out-${item.store_id}-${item.product_id}`,
                type: 'out_of_stock',
                title: 'Out of Stock',
                message: `${pName} is out of stock in ${storeName}`,
                reference_id: item.product_id,
                reference_type: 'product',
                is_read: false,
                created_at: item.updated_at || now,
                priority: 'critical'
              });
            } else if (item.stock_quantity <= threshold) {
              allNotifications.push({
                id: `low-${item.store_id}-${item.product_id}`,
                type: 'low_stock',
                title: 'Low Stock',
                message: `${pName} has only ${item.stock_quantity} units left in ${storeName}`,
                reference_id: item.product_id,
                reference_type: 'product',
                is_read: false,
                created_at: item.updated_at || now,
                priority: 'high'
              });
            }
          });
        }
      } catch (e) {
        console.error('Error fetching stock notifications:', e);
      }

      // 2. Purchase notifications (receipts/deliveries)
      try {
        const purchaseNotifs = await db.purchase_notifications
          .filter((n: any) => !n.deleted_at)
          .reverse()
          .sortBy('created_at');
        const limitedNotifs = purchaseNotifs.reverse().slice(0, 20);

        if (limitedNotifs) {
          limitedNotifs.forEach(n => {
            allNotifications.push({
              id: `purchase-${n.id}`,
              type: 'purchase',
              title: n.title || 'Purchase Update',
              message: n.message || '',
              reference_id: n.reference_id,
              reference_type: n.reference_type,
              is_read: n.is_read || false,
              created_at: n.created_at,
              priority: 'medium'
            });
          });
        }
      } catch (e) {
        console.error('Error fetching purchase notifications:', e);
      }

      // 3. Tasks
      try {
        let tasks = await db.tasks
          .orderBy('created_at')
          .reverse()
          .limit(20)
          .toArray();

        if (userProfile.role !== 'admin' && userProfile.role !== 'super_admin') {
          tasks = tasks.filter((t: any) => t.assigned_to === userProfile.user_id);
        }

        if (tasks) {
          tasks.forEach((t: any) => {
            const isOverdue = t.due_date && new Date(t.due_date) < new Date() && t.status !== 'completed';
            allNotifications.push({
              id: `task-${t.id}`,
              type: 'task',
              title: isOverdue ? 'Overdue Task' : 'Task Update',
              message: `${t.title} - ${t.status === 'completed' ? 'Completed' : t.status === 'in_progress' ? 'In Progress' : t.status === 'partial' ? 'Partially Complete' : 'Pending'}`,
              reference_id: t.id,
              reference_type: 'task',
              is_read: false,
              created_at: t.updated_at || t.created_at,
              priority: isOverdue ? 'critical' : 'medium'
            });
          });
        }
      } catch (e) {
        console.error('Error fetching task notifications:', e);
      }

      // Sort by date descending, limit to 50
      allNotifications.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setNotifications(allNotifications.slice(0, 50));
    } catch (err) {
      console.error('Error in notification fetch:', err);
    } finally {
      setLoading(false);
    }
  }, [userProfile]);

  useEffect(() => {
    fetchAllNotifications();
    const interval = setInterval(fetchAllNotifications, 30000);
    return () => clearInterval(interval);
  }, [fetchAllNotifications]);

  const unreadCount = notifications.filter(n => !n.is_read).length;

  const markAsRead = async (id: string) => {
    setNotifications(prev =>
      prev.map(n => n.id === id ? { ...n, is_read: true } : n)
    );

    const prefix = id.split('-')[0];
    const actualId = id.substring(prefix.length + 1);

    if (prefix === 'purchase') {
      await db.purchase_notifications.update(actualId, { is_read: true, sync_status: 'pending_update' } as any);
      await syncQueue.enqueue('purchase_notifications', 'UPDATE', actualId, { is_read: true }, { id: actualId });
    }
  };

  const markAllAsRead = async () => {
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));

    // Mark all purchase_notifications as read in DB
    try {
      const unreadPurchase = await db.purchase_notifications.filter((n: any) => !n.is_read).toArray();
      for (const n of unreadPurchase) {
        await db.purchase_notifications.update(n.id!, { is_read: true, read_at: new Date().toISOString(), sync_status: 'pending_update' } as any);
        await syncQueue.enqueue('purchase_notifications', 'UPDATE', n.id!, { is_read: true }, { id: n.id });
      }
    } catch (e) {
      console.error('Error marking all as read:', e);
    }
  };

  const dismissNotification = async (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  const refreshNotifications = async () => {
    await fetchAllNotifications();
  };

  return (
    <NotificationContext.Provider value={{
      notifications, unreadCount, loading,
      markAsRead, markAllAsRead, dismissNotification, refreshNotifications
    }}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used within NotificationProvider');
  return context;
}
