import { Bell, Search, User, LogOut, ChevronDown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useState } from 'react';

export default function Navbar() {
  const { user, signOut } = useAuth();
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
  };

  return (
    <header className="h-16 bg-white/80 backdrop-blur-sm border-b border-slate-100 px-4 lg:px-6 sticky top-0 z-30 shadow-sm">
      <div className="h-full flex items-center justify-between">
        {/* Left side */}
        <div className="flex items-center gap-4">
          {/* Logo/Brand */}
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-white shadow-sm flex items-center justify-center p-1.5">
              <img src="/logo.png" alt="Selim Management" className="w-full h-full object-contain" />
            </div>
            <span className="font-semibold text-slate-900 text-lg">Selim Management</span>
          </div>
          
          {/* Search */}
          <div className="flex items-center flex-1 lg:w-1/3 max-w-xl">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search products, customers, orders..."
                className="pl-10 pr-4 py-2 w-full bg-slate-50 border border-slate-200 rounded-lg
                  focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent
                  text-sm placeholder-slate-400 transition-all duration-200
                  hover:border-slate-300 hover:bg-white"
              />
            </div>
          </div>
        </div>

        {/* Right side */}
        <div className="flex items-center gap-3">
          {/* Notifications */}
          <div className="relative">
            <button 
              className="p-2 rounded-lg hover:bg-slate-100 transition-colors duration-200"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5 text-slate-600" />
              <span className="absolute top-0 right-0 w-2 h-2 bg-rose-500 rounded-full" />
            </button>
          </div>

          {/* User menu */}
          <div className="relative">
            <button
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              className="flex items-center gap-2 p-2 rounded-lg hover:bg-slate-100 transition-colors duration-200"
              aria-label="User menu"
            >
              <div className="w-9 h-9 bg-gradient-to-br from-indigo-500 via-indigo-600 to-purple-600 rounded-xl flex items-center justify-center">
                <User className="w-4 h-4 text-white" />
              </div>
              <div className="hidden md:block">
                <span className="text-sm font-medium text-slate-700">
                  {user?.email?.split('@')[0] || 'Admin'}
                </span>
                <ChevronDown className="ml-1 h-4 w-4 text-slate-400" />
              </div>
            </button>

            {/* User menu dropdown */}
            {isUserMenuOpen && (
              <div className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-lg border border-slate-100 z-20">
                <div className="px-4 py-2">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {user?.email || 'Admin'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {user?.email?.split('@')[1] || 'example.com'}
                  </p>
                </div>
                <div className="border-t border-slate-50"></div>
                <nav className="space-y-1">
                  <button
                    onClick={handleSignOut}
                    className="w-full text-left px-4 py-3 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    Sign Out
                  </button>
                </nav>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
