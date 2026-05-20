import { useState, useEffect } from 'react';
import { Wifi, WifiOff, RefreshCw, Cloud, CloudOff } from 'lucide-react';
import { useSync } from '../hooks/useSync';

export default function SyncStatus() {
  const { isOnline, isSyncing, pendingCount, lastSyncTime, syncNow } = useSync();
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setShowTooltip(!showTooltip)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
          isOnline
            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            : 'bg-red-50 text-red-700 hover:bg-red-100'
        }`}
        title={isOnline ? 'Online' : 'Offline'}
      >
        {isOnline ? (
          <Wifi className="w-3.5 h-3.5" />
        ) : (
          <WifiOff className="w-3.5 h-3.5" />
        )}
        <span>{isOnline ? 'Online' : 'Offline'}</span>
        {isSyncing && (
          <RefreshCw className="w-3 h-3 animate-spin ml-1" />
        )}
        {pendingCount > 0 && (
          <span className="ml-1 px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[10px] font-bold">
            {pendingCount}
          </span>
        )}
      </button>

      {showTooltip && (
        <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-100 z-50 p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-gray-700">Status</span>
              <span className={`flex items-center gap-1 text-xs font-semibold ${
                isOnline ? 'text-emerald-600' : 'text-red-600'
              }`}>
                {isOnline ? <Cloud className="w-3.5 h-3.5" /> : <CloudOff className="w-3.5 h-3.5" />}
                {isOnline ? 'Connected' : 'Disconnected'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-gray-700">Pending Changes</span>
              <span className={`text-xs font-bold ${
                pendingCount > 0 ? 'text-amber-600' : 'text-emerald-600'
              }`}>
                {pendingCount}
              </span>
            </div>
            {lastSyncTime && (
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700">Last Sync</span>
                <span className="text-xs text-gray-500">
                  {lastSyncTime.toLocaleTimeString()}
                </span>
              </div>
            )}
            <button
              onClick={syncNow}
              disabled={isSyncing || !isOnline}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing...' : 'Sync Now'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
