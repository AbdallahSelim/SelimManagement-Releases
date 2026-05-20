import { lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { LicenseProvider, useLicense } from './context/LicenseContext';
import { DatabaseProvider } from './db/provider';
import Layout from './components/Layout';
import UpdateNotification from './components/UpdateNotification';
import AndroidUpdateNotification from './components/AndroidUpdateNotification';

const Login = lazy(() => import('./pages/Login'));
const LicenseActivation = lazy(() => import('./pages/LicenseActivation'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Products = lazy(() => import('./pages/Products'));
const Sales = lazy(() => import('./pages/Sales'));
const Purchases = lazy(() => import('./pages/Purchases'));
const Customers = lazy(() => import('./pages/Customers'));
const Installments = lazy(() => import('./pages/Installments'));
const Reports = lazy(() => import('./pages/Reports'));
const Users = lazy(() => import('./pages/Users'));
const Stores = lazy(() => import('./pages/Stores'));
const Categories = lazy(() => import('./pages/Categories'));
const StockManagement = lazy(() => import('./pages/StockManagement'));
const SalesReturns = lazy(() => import('./pages/SalesReturns'));
const Tasks = lazy(() => import('./pages/Tasks'));
const Settings = lazy(() => import('./pages/Settings'));
const DatabaseManagement = lazy(() => import('./pages/DatabaseManagement'));
const DatabaseMigrations = lazy(() => import('./pages/DatabaseMigrations'));
const ChangePassword = lazy(() => import('./pages/ChangePassword'));
const SuperAdminPanel = lazy(() => import('./pages/SuperAdminPanel'));
const SyncConflicts = lazy(() => import('./pages/SyncConflicts'));
const Accounting = lazy(() => import('./pages/Accounting'));
const SalesInvoices = lazy(() => import('./pages/SalesInvoices'));
const Reconciliation = lazy(() => import('./pages/Reconciliation'));
const EmployeeDailyReport = lazy(() => import('./pages/EmployeeDailyReport'));
const Expenses = lazy(() => import('./pages/Expenses'));
const ExpenseCategories = lazy(() => import('./pages/ExpenseCategories'));
const CashHandovers = lazy(() => import('./pages/CashHandovers'));
const PaymentMethods = lazy(() => import('./pages/PaymentMethods'));
const Profile = lazy(() => import('./pages/Profile'));
const CollectionsPayments = lazy(() => import('./pages/CollectionsPayments'));
const MoneyTracker = lazy(() => import('./pages/MoneyTracker'));
const Suppliers = lazy(() => import('./pages/Suppliers'));
const SupplierAccounts = lazy(() => import('./pages/SupplierAccounts'));
const Deliveries = lazy(() => import('./pages/Deliveries'));
const PurchaseNotifications = lazy(() => import('./pages/PurchaseNotifications'));
const Employees = lazy(() => import('./pages/Employees'));
const EmployeeDetail = lazy(() => import('./pages/EmployeeDetail'));
const Positions = lazy(() => import('./pages/Positions'));
const Payroll = lazy(() => import('./pages/Payroll'));
const EmployeeAttendance = lazy(() => import('./pages/EmployeeAttendance'));
const LeaveRequests = lazy(() => import('./pages/LeaveRequests'));
const FieldMarketing = lazy(() => import('./pages/FieldMarketing'));
const Payslip = lazy(() => import('./pages/Payslip'));
const SalesTargets = lazy(() => import('./pages/SalesTargets'));
const CommissionReport = lazy(() => import('./pages/CommissionReport'));
const EmployeePerformance = lazy(() => import('./pages/EmployeePerformance'));

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="text-center">
        <div className="w-44 h-44 bg-white/90 backdrop-blur-sm rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg p-4">
          <img src="/logo.png" alt="Selim Management" className="w-full h-full object-contain" />
        </div>
        <div className="relative mx-auto w-12 h-12">
          <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
        </div>
        <p className="mt-4 text-indigo-200/70 font-medium">Loading...</p>
      </div>
    </div>
  );
}
function DashboardLayout() {
  return (
    <Layout>
      <Suspense fallback={<LoadingScreen />}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/products" element={<Products />} />
        <Route path="/sales" element={<Sales />} />
        <Route path="/employees" element={<Employees />} />
        <Route path="/employees/:id" element={<EmployeeDetail />} />
        <Route path="/positions" element={<Positions />} />
        <Route path="/payroll" element={<Payroll />} />
        <Route path="/attendance" element={<EmployeeAttendance />} />
        <Route path="/field-marketing" element={<FieldMarketing />} />
        <Route path="/leave-requests" element={<LeaveRequests />} />
        <Route path="/payslip/:id" element={<Payslip />} />
        <Route path="/sales-targets" element={<SalesTargets />} />
        <Route path="/commission-report" element={<CommissionReport />} />
        <Route path="/employee-performance" element={<EmployeePerformance />} />
        <Route path="/sales-invoices" element={<SalesInvoices />} />
        <Route path="/purchases" element={<Purchases />} />
        <Route path="/suppliers" element={<Suppliers />} />
        <Route path="/supplier-accounts" element={<SupplierAccounts />} />
        <Route path="/deliveries" element={<Deliveries />} />
        <Route path="/purchase-notifications" element={<PurchaseNotifications />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/installments" element={<Installments />} />
        <Route path="/expenses" element={<Expenses />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/accounting" element={<Accounting />} />
        <Route path="/reconciliation" element={<Reconciliation />} />
        <Route path="/employee-daily" element={<EmployeeDailyReport />} />
        <Route path="/users" element={<Users />} />
        <Route path="/stores" element={<Stores />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/stock" element={<StockManagement />} />
        <Route path="/order-requests" element={<StockManagement />} />
        <Route path="/receive-history" element={<StockManagement />} />
        <Route path="/stock-count" element={<StockManagement />} />
        <Route path="/stock-transfers" element={<StockManagement />} />
        <Route path="/returns" element={<SalesReturns />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/database" element={<DatabaseManagement />} />
        <Route path="/sync-conflicts" element={<SyncConflicts />} />
        <Route path="/migrations" element={<DatabaseMigrations />} />
        <Route path="/payment-methods" element={<PaymentMethods />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/cash-handovers" element={<CashHandovers />} />
        <Route path="/change-password" element={<ChangePassword />} />
        <Route path="/expense-categories" element={<ExpenseCategories />} />
        <Route path="/collections-payments" element={<CollectionsPayments />} />
        <Route path="/money-tracker" element={<MoneyTracker />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/super-admin" element={<SuperAdminPanel />} />
      </Routes>
      </Suspense>
    </Layout>
  );
}

function LicenseGuard({ children }: { children: React.ReactNode }) {
  const { licenseStatus, loading } = useLicense();
  const location = window.location.hash;

  const isActivationRoute = location.includes('/activate');

  if (loading && !isActivationRoute) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="relative mx-auto w-12 h-12">
            <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
          </div>
          <p className="mt-4 text-indigo-200/70 font-medium">Checking license...</p>
        </div>
      </div>
    );
  }

  if (!licenseStatus.isValid && !isActivationRoute) {
    return <Navigate to="/activate" replace />;
  }

  return <>{children}</>;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center font-sans">
        <div className="text-center">
          <div className="relative mx-auto w-12 h-12">
            <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
            <div className="absolute inset-0 w-12 h-12 border-4 border-indigo-200 rounded-full animate-ping opacity-25"></div>
          </div>
          <p className="mt-4 text-slate-500 font-medium tracking-wide">Authenticating...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function App() {
  return (
<DatabaseProvider>
  <LicenseProvider>
    <AuthProvider>
    <NotificationProvider>
    <UpdateNotification />
    <AndroidUpdateNotification />
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
          <Route path="/activate" element={<Suspense fallback={<LoadingScreen />}><LicenseActivation /></Suspense>} />
          <Route path="/login" element={
            <LicenseGuard>
              <Suspense fallback={<LoadingScreen />}><Login /></Suspense>
            </LicenseGuard>
          } />
          <Route 
            path="/*" 
            element={
              <LicenseGuard>
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
              </LicenseGuard>
            } 
          />
        </Routes>
      </HashRouter>
    </NotificationProvider>
    </AuthProvider>
  </LicenseProvider>
    </DatabaseProvider>
  );
}

export default App;
