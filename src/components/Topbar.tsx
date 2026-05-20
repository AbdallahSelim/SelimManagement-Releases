import { Bell, Search, User, ChevronDown, Menu, LogOut, Package, AlertTriangle, ShoppingCart, ListChecks, TrendingUp, X, Loader2, CheckCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useState, useRef, useEffect } from 'react';
import SyncStatus from './SyncStatus';
import { useNotifications } from '../context/NotificationContext';
import { useNavigate } from 'react-router-dom';

interface TopbarProps {
  onMenuClick: () => void;
}

const typeIcons: Record<string, any> = {
  low_stock: Package,
  out_of_stock: AlertTriangle,
  purchase: ShoppingCart,
  task: ListChecks,
  progress: TrendingUp,
  receipt: ShoppingCart,
};

const typeColors: Record<string, string> = {
  low_stock: 'text-amber-500 bg-amber-50',
  out_of_stock: 'text-red-500 bg-red-50',
  purchase: 'text-blue-500 bg-blue-50',
  task: 'text-indigo-500 bg-indigo-50',
  progress: 'text-emerald-500 bg-emerald-50',
  receipt: 'text-purple-500 bg-purple-50',
};

export default function Topbar({ onMenuClick }: TopbarProps) {
  const { user, userProfile, signOut } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllAsRead, dismissNotification } = useNotifications();
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const handleNotificationClick = async (notif: any) => {
    if (!notif.is_read) {
      await markAsRead(notif.id);
    }
    setIsNotifOpen(false);
    
    if (notif.type === 'low_stock' || notif.type === 'out_of_stock') {
      navigate('/stock');
    } else if (notif.type === 'purchase' || notif.type === 'receipt') {
      navigate('/purchase-notifications');
    } else if (notif.type === 'task') {
      navigate('/tasks');
    }
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setIsUserMenuOpen(false);
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) setIsNotifOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSignOut = async () => { await signOut(); };

  const getTimeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  };

  return (
    <header className="h-20 bg-white/60 backdrop-blur-xl border-b border-white/40 sticky top-0 z-30 shadow-[0_1px_3px_0_rgba(0,0,0,0.02)]">
      <div className="h-full flex items-center justify-between px-4 lg:px-8">
        {/* Left side */}
        <div className="flex items-center gap-4 flex-1">
          <button
            onClick={onMenuClick}
            className="p-2 -ml-2 rounded-xl hover:bg-white text-slate-600 lg:hidden transition-colors shadow-sm bg-white/50 border border-slate-100"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="hidden sm:flex items-center max-w-md w-full relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search anything..."
              className="w-full pl-10 pr-4 py-2.5 bg-white/60 border border-slate-200/80 rounded-2xl
                focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500
                text-sm placeholder-slate-400 transition-all duration-300
                hover:border-slate-300 hover:bg-white shadow-sm"
            />
          </div>
        </div>

        {/* Right side */}
        <div className="flex items-center gap-4 sm:gap-6">
          <SyncStatus />

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setIsNotifOpen(!isNotifOpen)}
              className="p-2.5 rounded-xl text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-all relative group"
            >
              <Bell className="w-5 h-5 group-hover:animate-pulse-slow" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-rose-500 border-2 border-white rounded-full flex items-center justify-center text-[10px] font-bold text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {isNotifOpen && (
              <div className="absolute right-0 mt-3 w-[420px] max-h-[600px] bg-white rounded-2xl shadow-xl border border-slate-100 z-50 overflow-hidden transform opacity-100 scale-100 origin-top-right transition-all">
                {/* Header */}
                <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900">Notifications</h3>
                    <p className="text-xs text-slate-500">{unreadCount} unread</p>
                  </div>
                  {unreadCount > 0 && (
                    <button onClick={markAllAsRead} className="text-xs font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-indigo-50">
                      <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
                    </button>
                  )}
                </div>

                {/* List */}
                <div className="overflow-y-auto max-h-[480px]">
                  {notifications.length === 0 ? (
                    <div className="p-8 text-center">
                      <Bell className="w-10 h-10 text-slate-200 mx-auto mb-2" />
                      <p className="text-sm text-slate-500">No notifications</p>
                    </div>
                  ) : (
                    notifications.slice(0, 50).map((notif) => {
                      const Icon = typeIcons[notif.type] || Bell;
                      const colorClass = typeColors[notif.type] || 'text-slate-500 bg-slate-50';
                      return (
                        <div
                          key={notif.id}
                          onClick={() => handleNotificationClick(notif)}
                          className={`p-4 border-b border-slate-50 hover:bg-slate-50 cursor-pointer transition-colors ${!notif.is_read ? 'bg-indigo-50/30' : ''}`}
                        >
                          <div className="flex gap-3">
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${colorClass}`}>
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <p className={`text-sm font-medium ${!notif.is_read ? 'text-slate-900' : 'text-slate-600'}`}>
                                  {notif.title}
                                </p>
                                <button
                                  onClick={(e) => { e.stopPropagation(); dismissNotification(notif.id); }}
                                  className="p-0.5 text-slate-300 hover:text-slate-500 shrink-0"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{notif.message}</p>
                              <div className="flex items-center gap-2 mt-1.5">
                                <span className="text-[10px] text-slate-400">{getTimeAgo(notif.created_at)}</span>
                                {notif.priority === 'critical' && (
                                  <span className="text-[10px] font-semibold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">Critical</span>
                                )}
                                {notif.priority === 'high' && (
                                  <span className="text-[10px] font-semibold text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded">High</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="h-8 w-px bg-slate-200 hidden sm:block"></div>

          {/* User menu */}
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              className="flex items-center gap-3 p-1.5 rounded-2xl hover:bg-white transition-all border border-transparent hover:border-slate-200 hover:shadow-sm"
            >
              <div className="w-9 h-9 bg-indigo-100 text-indigo-700 rounded-xl flex items-center justify-center font-bold text-sm shadow-sm">
                {user?.email?.[0].toUpperCase() || 'A'}
              </div>
              <div className="hidden md:flex flex-col items-start mr-1 text-left">
                <span className="text-sm font-semibold text-slate-700 leading-tight">
                  {userProfile?.name || user?.email?.split('@')[0] || 'User'}
                </span>
                <span className="text-xs font-medium text-slate-500 capitalize">
                  {userProfile?.is_super_admin ? 'Super Admin' : userProfile?.role || 'User'}
                </span>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400 hidden md:block" />
            </button>

            {isUserMenuOpen && (
              <div className="absolute right-0 mt-3 w-56 bg-white rounded-2xl shadow-xl border border-slate-100 z-50 overflow-hidden transform opacity-100 scale-100 origin-top-right transition-all">
                <div className="p-4 bg-slate-50/50 border-b border-slate-100">
                  <p className="text-sm font-semibold text-slate-900 truncate">{user?.email || 'admin@example.com'}</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-medium capitalize">
                    {userProfile?.is_super_admin ? 'Super Admin' : userProfile?.role || 'User'}
                  </p>
                </div>
                <div className="p-2">
                  <button
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      navigate('/profile');
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-600 rounded-xl hover:bg-slate-50 hover:text-slate-900 transition-colors"
                  >
                    <User className="w-4 h-4 text-slate-400" />
                    My Profile
                  </button>
                  <button onClick={handleSignOut} className="w-full flex items-center gap-3 px-3 py-2 mt-1 text-sm font-medium text-rose-600 rounded-xl hover:bg-rose-50 transition-colors">
                    <LogOut className="w-4 h-4 text-rose-500" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
