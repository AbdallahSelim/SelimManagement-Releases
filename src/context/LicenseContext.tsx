import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { 
  getLicenseStatus, 
  validateLicense, 
  startPeriodicValidation, 
  stopPeriodicValidation, 
  subscribeToLicenseStatus,
  isLicenseActivated,
  deactivateCurrentDevice,
} from '../services/licenseManager';
import type { LicenseStatus } from '../services/licenseManager';

interface LicenseContextType {
  licenseStatus: LicenseStatus;
  loading: boolean;
  checkLicense: () => Promise<void>;
  deactivate: () => Promise<void>;
}

const LicenseContext = createContext<LicenseContextType | undefined>(undefined);

export function LicenseProvider({ children }: { children: React.ReactNode }) {
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() => getLicenseStatus());
  const [loading, setLoading] = useState(true);

  const checkLicense = useCallback(async () => {
    setLoading(true);
    const status = await validateLicense();
    setLicenseStatus(status);
    setLoading(false);
  }, []);

  const deactivate = useCallback(async () => {
    await deactivateCurrentDevice();
    setLicenseStatus({ isValid: false, reason: 'deactivated' });
  }, []);

  useEffect(() => {
    const init = async () => {
      await checkLicense();
      if (isLicenseActivated()) {
        startPeriodicValidation();
      }
    };
    init();

    const unsub = subscribeToLicenseStatus((status) => {
      setLicenseStatus(status);
    });

    return () => {
      unsub();
      stopPeriodicValidation();
    };
  }, [checkLicense]);

  return (
    <LicenseContext.Provider value={{ licenseStatus, loading, checkLicense, deactivate }}>
      {children}
    </LicenseContext.Provider>
  );
}

export function useLicense() {
  const ctx = useContext(LicenseContext);
  if (!ctx) throw new Error('useLicense must be used within LicenseProvider');
  return ctx;
}

export function useIsLicensed(): boolean {
  const { licenseStatus, loading } = useLicense();
  if (loading) return true;
  return licenseStatus.isValid;
}
