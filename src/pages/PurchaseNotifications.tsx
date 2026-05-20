import { useState, useEffect } from 'react';
import { db } from '../db/database';
import { createBaseEntity, markUpdated, markDeleted, generateId } from '../db/sync/metadata';
import { syncQueue } from '../db/sync/queue';
import { useAuth } from '../context/AuthContext';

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
  Search, Loader2, Bell, Check, X, Eye, Trash2,
  Package, Truck, AlertCircle, FileText, DollarSign
} from 'lucide-react';

interface Notification {
  id: string;
  notification_type: 'delivery_pending' | 'delivery_received' | 'low_stock_alert' | 'payment_due' | 'invoice_received';
  title: string;
  message: string;
  reference_id: string;
  reference_type: string;
  recipient_store_id: string;
  recipient_user_id: string;
  is_read: boolean;
  read_at: string;
  created_at: string;
}

export default function PurchaseNotifications() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.is_super_admin === true;
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);

  const formatDate = (date: string) => {
    const d = new Date(date);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return d.toLocaleDateString();
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'delivery_pending':
        return <Truck className="w-5 h-5 text-blue-600" />;
      case 'delivery_received':
        return <Check className="w-5 h-5 text-emerald-600" />;
      case 'low_stock_alert':
        return <AlertCircle className="w-5 h-5 text-amber-600" />;
      case 'payment_due':
        return <DollarSign className="w-5 h-5 text-red-600" />;
      case 'invoice_received':
        return <FileText className="w-5 h-5 text-indigo-600" />;
      default:
        return <Bell className="w-5 h-5 text-slate-600" />;
    }
  };

  const getNotificationColor = (type: string) => {
    switch (type) {
      case 'delivery_pending':
        return 'bg-blue-50 border-blue-200';
      case 'delivery_received':
        return 'bg-emerald-50 border-emerald-200';
      case 'low_stock_alert':
        return 'bg-amber-50 border-amber-200';
      case 'payment_due':
        return 'bg-red-50 border-red-200';
      case 'invoice_received':
        return 'bg-indigo-50 border-indigo-200';
      default:
        return 'bg-slate-50 border-slate-200';
    }
  };

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      let data = await db.purchase_notifications
        .filter((n: any) => !n.deleted_at)
        .toArray();

      if (!isAdmin && userProfile?.store_id) {
        data = data.filter((n: any) => n.recipient_store_id === userProfile.store_id);
      }
      data.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
      data = data.slice(0, 100);
      setNotifications(data || []);
    } catch (err) {
      console.error('Error fetching notifications:', err);
      setError('Failed to load notifications');
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (id: string) => {
    try {
      await dbUpdate('purchase_notifications', id, {
        is_read: true,
        read_at: new Date().toISOString()
      });

      setNotifications(prev =>
        prev.map(n => n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n)
      );
    } catch (err) {
      console.error('Error marking notification as read:', err);
    }
  };

  const markAllAsRead = async () => {
    try {
      for (const n of notifications) {
        if (!n.is_read) {
          await dbUpdate('purchase_notifications', n.id, {
            is_read: true,
            read_at: new Date().toISOString()
          });
        }
      }

      setNotifications(prev =>
        prev.map(n => ({ ...n, is_read: true, read_at: new Date().toISOString() }))
      );
    } catch (err) {
      console.error('Error marking all as read:', err);
    }
  };

  const deleteNotification = async (id: string) => {
    try {
      await dbSoftDelete('purchase_notifications', id);

      setNotifications(prev => prev.filter(n => n.id !== id));
    } catch (err) {
      console.error('Error deleting notification:', err);
    }
  };

  const clearAll = async () => {
    if (!confirm('Are you sure you want to clear all notifications?')) return;

    try {
      const all = await db.purchase_notifications
        .filter((n: any) => !n.deleted_at)
        .toArray();
      for (const n of all) {
        await dbSoftDelete('purchase_notifications', n.id);
      }
      setNotifications([]);
    } catch (err) {
      console.error('Error clearing notifications:', err);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const filteredNotifications = notifications.filter(n => {
    const matchesSearch =
      n.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      n.message?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = filterType === 'all' || n.notification_type === filterType;
    const matchesUnread = !showUnreadOnly || !n.is_read;
    return matchesSearch && matchesType && matchesUnread;
  });

  const unreadCount = notifications.filter(n => !n.is_read).length;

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
            <Bell className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
            <p className="text-sm text-gray-500">Purchase order notifications and alerts</p>
          </div>
        </div>
        {unreadCount > 0 && (
          <div className="flex items-center gap-3">
            <button
              onClick={markAllAsRead}
              className="flex items-center gap-2 px-4 py-2 text-primary-600 border border-primary-600 rounded-lg hover:bg-primary-50"
            >
              <Check className="w-4 h-4" />
              Mark All Read
            </button>
            <button
              onClick={clearAll}
              className="flex items-center gap-2 px-4 py-2 text-red-600 border border-red-600 rounded-lg hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" />
              Clear All
            </button>
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <Bell className="w-5 h-5 text-blue-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{notifications.length}</p>
          <p className="text-sm text-slate-500">Total Notifications</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center">
              <AlertCircle className="w-5 h-5 text-red-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{unreadCount}</p>
          <p className="text-sm text-slate-500">Unread</p>
        </div>

        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <Check className="w-5 h-5 text-emerald-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{notifications.length - unreadCount}</p>
          <p className="text-sm text-slate-500">Read</p>
        </div>
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-4 h-4 text-gray-500" />
            <input
              type="text"
              placeholder="Search notifications..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="flex-1 px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500"
          >
            <option value="all">All Types</option>
            <option value="delivery_pending">Delivery Pending</option>
            <option value="delivery_received">Delivery Received</option>
            <option value="low_stock_alert">Low Stock Alert</option>
            <option value="payment_due">Payment Due</option>
            <option value="invoice_received">Invoice Received</option>
          </select>
          <label className="flex items-center gap-2 px-4 py-2">
            <input
              type="checkbox"
              checked={showUnreadOnly}
              onChange={(e) => setShowUnreadOnly(e.target.checked)}
              className="h-4 w-4 text-primary-600 rounded"
            />
            <span className="text-sm">Unread only</span>
          </label>
        </div>
      </div>

      {/* Notifications List */}
      {filteredNotifications.length === 0 ? (
        <div className="glass rounded-xl p-12 text-center">
          <Bell className="w-16 h-16 mx-auto mb-4 text-slate-300" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">No Notifications</h3>
          <p className="text-gray-500">
            {searchTerm || filterType !== 'all' || showUnreadOnly
              ? 'No notifications match your filters'
              : 'You\'re all caught up!'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredNotifications.map((notification) => (
            <div
              key={notification.id}
              className={`glass rounded-xl border p-4 transition-all ${
                getNotificationColor(notification.notification_type)
              } ${!notification.is_read ? 'ring-2 ring-primary-200' : ''}`}
            >
              <div className="flex items-start gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  notification.notification_type === 'delivery_pending' ? 'bg-blue-100' :
                  notification.notification_type === 'delivery_received' ? 'bg-emerald-100' :
                  notification.notification_type === 'low_stock_alert' ? 'bg-amber-100' :
                  notification.notification_type === 'payment_due' ? 'bg-red-100' :
                  'bg-indigo-100'
                }`}>
                  {getNotificationIcon(notification.notification_type)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className={`font-semibold text-gray-900 ${!notification.is_read ? 'text-lg' : ''}`}>
                        {notification.title}
                        {!notification.is_read && (
                          <span className="ml-2 w-2 h-2 bg-primary-600 rounded-full inline-block" />
                        )}
                      </p>
                      {notification.message && (
                        <p className="text-sm text-gray-600 mt-1">{notification.message}</p>
                      )}
                      <p className="text-xs text-gray-400 mt-2">
                        {formatDate(notification.created_at)}
                        {notification.reference_type && (
                          <span className="ml-2">• {notification.reference_type}</span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {!notification.is_read && (
                        <button
                          onClick={() => markAsRead(notification.id)}
                          className="p-2 text-emerald-600 hover:bg-emerald-100 rounded-lg"
                          title="Mark as read"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={() => deleteNotification(notification.id)}
                        className="p-2 text-red-600 hover:bg-red-100 rounded-lg"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}