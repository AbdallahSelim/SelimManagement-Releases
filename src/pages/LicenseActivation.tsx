import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { activateLicense, createSetupLicense } from '../services/licenseManager';
import { useLicense } from '../context/LicenseContext';
import { Shield, Key, CheckCircle, XCircle, Loader2, Wifi, WifiOff, Settings } from 'lucide-react';

export default function LicenseActivation() {
  const navigate = useNavigate();
  const { licenseStatus, loading } = useLicense();
  const [licenseKey, setLicenseKey] = useState('');
  const [status, setStatus] = useState<'idle' | 'activating' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [isOnline] = useState(navigator.onLine);
  const [shieldClicks, setShieldClicks] = useState(0);
  const [showSetup, setShowSetup] = useState(false);

  useEffect(() => {
    if (!loading && licenseStatus.isValid) {
      navigate('/login', { replace: true });
    }
  }, [loading, licenseStatus.isValid, navigate]);

  const handleActivate = async () => {
    const trimmed = licenseKey.trim();
    if (!trimmed) {
      setStatus('error');
      setMessage('Please enter a license key');
      return;
    }
    setStatus('activating');
    setMessage('');
    const result = await activateLicense(trimmed);
    if (result.success) {
      setStatus('success');
      setMessage('License activated successfully! Redirecting...');
      setTimeout(() => navigate('/login'), 2000);
    } else {
      setStatus('error');
      setMessage(result.error || 'Activation failed. Please check your license key and try again.');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleActivate();
  };

  const handleShieldClick = () => {
    const newCount = shieldClicks + 1;
    setShieldClicks(newCount);
    if (newCount >= 5) {
      setShowSetup(true);
      setShieldClicks(0);
    }
  };

  const handleSetupMode = async () => {
    setStatus('activating');
    setMessage('Setting up first-time configuration...');
    try {
      await createSetupLicense();
      setStatus('success');
      setMessage('Setup mode activated! Redirecting...');
      setTimeout(() => navigate('/login'), 1500);
    } catch (e: any) {
      setStatus('error');
      setMessage(e.message || 'Setup failed');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-white/10 backdrop-blur-xl rounded-3xl p-8 shadow-2xl border border-white/10">
          <div className="text-center mb-8">
            <button onClick={handleShieldClick} className="cursor-pointer">
              <div className="w-44 h-44 bg-white/90 backdrop-blur-sm rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg hover:scale-105 transition-transform p-4">
                <img src="/logo.png" alt="Selim Management" className="w-full h-full object-contain" />
              </div>
            </button>
            <h1 className="text-2xl font-bold text-white">Selim Management</h1>
            <p className="text-indigo-200/70 mt-2 text-sm">
              Activate your license to get started
            </p>
          </div>

          <div className="space-y-4">
            <div className="relative">
              <Key className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-indigo-300/50" />
              <input
                type="text"
                value={licenseKey}
                onChange={e => setLicenseKey(e.target.value.toUpperCase())}
                onKeyDown={handleKeyDown}
                placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX"
                className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-indigo-300/30 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all font-mono text-sm tracking-wider"
                disabled={status === 'activating' || status === 'success'}
                autoFocus
              />
            </div>

            {message && (
              <div className={`p-3 rounded-xl flex items-center gap-3 text-sm ${
                status === 'success'
                  ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                  : status === 'error'
                  ? 'bg-red-500/10 text-red-300 border border-red-500/20'
                  : 'bg-indigo-500/10 text-indigo-300 border border-indigo-500/20'
              }`}>
                {status === 'success' ? <CheckCircle className="w-5 h-5 flex-shrink-0" /> :
                 status === 'error' ? <XCircle className="w-5 h-5 flex-shrink-0" /> :
                 <Loader2 className="w-5 h-5 animate-spin flex-shrink-0" />}
                {message}
              </div>
            )}

            <button
              onClick={handleActivate}
              disabled={status === 'activating' || status === 'success' || !licenseKey.trim()}
              className="w-full py-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:from-slate-600 disabled:to-slate-600 text-white rounded-xl font-semibold transition-all duration-200 disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25"
            >
              {status === 'activating' ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> Activating...</>
              ) : status === 'success' ? (
                <><CheckCircle className="w-5 h-5" /> Activated!</>
              ) : (
                <><Key className="w-5 h-5" /> Activate License</>
              )}
            </button>

            {showSetup && (
              <button
                onClick={handleSetupMode}
                disabled={status === 'activating' || status === 'success'}
                className="w-full py-3 bg-white/5 hover:bg-white/10 border border-white/10 text-white/80 rounded-xl font-semibold transition-all duration-200 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Settings className="w-5 h-5" />
                First-Time Setup (System Administrator)
              </button>
            )}

            <div className="flex items-center justify-center gap-2 text-xs text-indigo-200/50">
              {isOnline ? (
                <><Wifi className="w-3 h-3" /> Connected</>
              ) : (
                <><WifiOff className="w-3 h-3" /> Offline - connection required for activation</>
              )}
            </div>
          </div>

          <div className="mt-6 pt-6 border-t border-white/5">
            <p className="text-xs text-indigo-200/40 text-center leading-relaxed">
              This software is licensed per device. Your license key is unique to your purchase.
              Unauthorized distribution or use is prohibited.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
