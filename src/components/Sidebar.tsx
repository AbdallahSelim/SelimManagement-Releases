import { Fragment } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  CreditCard,
  FileBarChart,
  Settings,
  TrendingUp,
  X,
  Activity,
  UserCog,
  Building2,
  Tags,
  ArrowDownToLine,
  RotateCcw,
  BookOpen,
  ClipboardCheck,
  TrendingDown,
  Wallet,
  Banknote,
  List,
  Database,
  FileText,
  DollarSign,
  Calculator,
  LogOut,
  Lock,
  ArrowRightLeft,
  History,
  Truck,
  UserCheck,
  Bell,
  Receipt,
  Shield,
  Target,
  BarChart3,
  Briefcase,
  Gift,
  MinusCircle,
  Clock,
  Calendar,
  MapPin,
  AlertCircle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const adminMenuSections = [
  {
    title: 'Main',
    items: [
      { path: '/', label: 'Dashboard', icon: LayoutDashboard },
    ]
  },
  {
    title: 'Inventory',
    items: [
      { path: '/products', label: 'Products', icon: Package },
      { path: '/categories', label: 'Categories', icon: Tags },
      { path: '/stock', label: 'Stock Management', icon: ArrowDownToLine },
    ]
  },
  {
    title: 'Sales',
    items: [
      { path: '/sales', label: 'Sales', icon: ShoppingCart },
      { path: '/returns', label: 'Sales Returns', icon: RotateCcw },
      { path: '/installments', label: 'Installments', icon: CreditCard },
      { path: '/collections-payments', label: 'Collections & Payments', icon: DollarSign },
      { path: '/customers', label: 'Customers', icon: Users },
    ]
  },
  {
    title: 'Purchasing',
    items: [
      { path: '/purchases', label: 'Purchase Invoices', icon: TrendingUp },
      { path: '/suppliers', label: 'Suppliers', icon: UserCheck },
      { path: '/supplier-accounts', label: 'Supplier Accounts', icon: DollarSign },
      { path: '/deliveries', label: 'Deliveries', icon: Truck },
      { path: '/purchase-notifications', label: 'Notifications', icon: Bell },
    ]
  },
  {
    title: 'HR & Performance',
    items: [
      { path: '/employees', label: 'Employees', icon: Users },
      { path: '/positions', label: 'Positions', icon: Briefcase },
      { path: '/attendance', label: 'Attendance', icon: Clock },
      { path: '/field-marketing', label: 'Field Marketing', icon: MapPin },
      { path: '/leave-requests', label: 'Leave Requests', icon: Calendar },
      { path: '/payroll', label: 'Payroll', icon: DollarSign },
      { path: '/sales-targets', label: 'Sales Targets', icon: Target },
      { path: '/commission-report', label: 'Commission Report', icon: FileText },
      { path: '/employee-performance', label: 'Employee Performance', icon: BarChart3 },
    ]
  },
  {
    title: 'Financial',
    items: [
      { path: '/expenses', label: 'Expenses', icon: TrendingDown },
      { path: '/expense-categories', label: 'Expense Categories', icon: List },
      { path: '/tasks', label: 'Tasks', icon: ClipboardCheck },
      { path: '/money-tracker', label: 'Money Tracker', icon: Calculator },
      { path: '/accounting', label: 'Accounting', icon: BookOpen },
      { path: '/reconciliation', label: 'Daily Reconciliation', icon: ClipboardCheck },
      { path: '/employee-daily', label: 'Daily Session Report', icon: Wallet },
      { path: '/cash-handovers', label: 'Cash Handover', icon: Banknote },
    ]
  },
  {
    title: 'Reports',
    items: [
      { path: '/reports', label: 'Reports', icon: FileBarChart },
    ]
  },
  {
    title: 'Administration',
    items: [
      { path: '/users', label: 'Users & Roles', icon: UserCog },
      { path: '/stores', label: 'Stores', icon: Building2 },
      { path: '/payment-methods', label: 'Payment Methods', icon: CreditCard },
      { path: '/settings', label: 'Settings', icon: Settings },
      { path: '/database', label: 'Database', icon: Database },
      { path: '/sync-conflicts', label: 'Sync Conflicts', icon: AlertCircle },
    ]
  },
];

const employeeMenuSections = [
  {
    title: 'Main',
    items: [
      { path: '/', label: 'Dashboard', icon: LayoutDashboard },
    ]
  },
  {
    title: 'Inventory',
    items: [
      { path: '/products', label: 'Products', icon: Package },
      { path: '/stock', label: 'Stock Management', icon: ArrowDownToLine },
      { path: '/order-requests', label: 'Order Requests', icon: FileText },
      { path: '/receive-history', label: 'Receive History', icon: History },
      { path: '/stock-count', label: 'Stock Count', icon: ClipboardCheck },
      { path: '/stock-transfers', label: 'Stock Transfers', icon: ArrowRightLeft },
    ]
  },
  {
    title: 'Sales',
    items: [
      { path: '/sales', label: 'Sales', icon: ShoppingCart },
      { path: '/returns', label: 'Sales Returns', icon: RotateCcw },
      { path: '/installments', label: 'Installments', icon: CreditCard },
    ]
  },
  {
    title: 'HR & Performance',
    items: [
      { path: '/employees', label: 'Employees', icon: Users },
      { path: '/attendance', label: 'Attendance', icon: Clock },
      { path: '/field-marketing', label: 'Field Marketing', icon: MapPin },
      { path: '/leave-requests', label: 'Leave Requests', icon: Calendar },
      { path: '/payroll', label: 'Payroll', icon: DollarSign },
      { path: '/sales-targets', label: 'Sales Targets', icon: Target },
      { path: '/commission-report', label: 'Commission Report', icon: FileText },
      { path: '/employee-performance', label: 'Employee Performance', icon: BarChart3 },
    ]
  },
  {
    title: 'Financial',
    items: [
      { path: '/expenses', label: 'Expenses', icon: TrendingDown },
      { path: '/money-tracker', label: 'Money Tracker', icon: Calculator },
      { path: '/cash-handovers', label: 'Cash Handover', icon: Banknote },
    ]
  },
];

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
}

export default function Sidebar({ isOpen, setIsOpen }: SidebarProps) {
  const { userProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'super_admin';
  const isSuperAdmin = userProfile?.is_super_admin === true;
  const menuSections = isAdmin ? adminMenuSections : employeeMenuSections;
  const superAdminItems = [
    { path: '/super-admin', label: 'Super Admin Panel', icon: Shield },
  ];

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 lg:hidden transition-opacity"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Sidebar Content */}
      <aside 
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-white/80 backdrop-blur-xl border-r border-slate-200/60 transform transition-transform duration-300 ease-in-out flex flex-col shadow-2xl lg:shadow-none lg:translate-x-0 lg:static lg:flex-shrink-0
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Logo Area */}
        <div className="h-20 flex items-center justify-between px-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-white shadow-md flex items-center justify-center p-1.5">
              <img src="/side.png" alt="Selim Management" className="w-full h-full object-contain" />
            </div>
            <div>
              <h1 className="text-xl font-bold bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent">Selim Management</h1>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">{isSuperAdmin ? 'Super Admin' : isAdmin ? 'Administrator' : 'Employee'}</p>
            </div>
          </div>
          <button 
            onClick={() => setIsOpen(false)}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 lg:hidden transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-6 px-4 space-y-1.5 sidebar-scroll">
          {isSuperAdmin && (
            <>
              <div className="text-xs font-semibold text-red-400 uppercase tracking-wider mb-2 px-3 mt-2">
                Super Admin
              </div>
              {superAdminItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsOpen(false)}
                  className={({ isActive }) => `
                    flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 group relative
                    ${isActive 
                      ? 'bg-red-50 text-red-700 font-semibold shadow-sm' 
                      : 'text-slate-600 hover:bg-red-50 hover:text-red-900'
                    }
                  `}
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <div className="absolute left-0 w-1 h-8 bg-red-600 rounded-r-full" />
                      )}
                      <item.icon className={`w-5 h-5 transition-colors ${isActive ? 'text-red-600' : 'text-slate-400 group-hover:text-red-600'}`} />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </>
          )}
          {menuSections.map((section) => (
            <Fragment key={section.title}>
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 px-3 mt-2">
                {section.title}
              </div>
              {section.items.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsOpen(false)}
                  className={({ isActive }) => `
                    flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 group relative
                    ${isActive 
                      ? 'bg-indigo-50 text-indigo-700 font-semibold shadow-sm' 
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }
                  `}
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <div className="absolute left-0 w-1 h-8 bg-indigo-600 rounded-r-full" />
                      )}
                      <item.icon className={`w-5 h-5 transition-colors ${isActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-600'}`} />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </Fragment>
          ))}
        </nav>
        
        {/* Footer Area */}
        <div className="p-4 border-t border-slate-100 space-y-2">
          <NavLink
            to="/change-password"
            onClick={() => setIsOpen(false)}
            className={({ isActive }) => `
              flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 group
              ${isActive 
                ? 'bg-indigo-50 text-indigo-700 font-semibold' 
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }
            `}
          >
            {({ isActive }) => (
              <>
                <Lock className={`w-5 h-5 transition-colors ${isActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-600'}`} />
                <span>Change Password</span>
              </>
            )}
          </NavLink>

          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 text-slate-600 hover:bg-red-50 hover:text-red-600 group"
          >
            <LogOut className="w-5 h-5 text-slate-400 group-hover:text-red-500 transition-colors" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
