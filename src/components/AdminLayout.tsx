import React, { useEffect, useState } from 'react';
import { BottomNavBar } from './BottomNavBar';
import { NotificationSettingsModal } from './NotificationSettingsModal';
import { OfflineBanner } from './OfflineBanner';

interface AdminLayoutProps {
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ children }) => {
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* Global Sound / Realtime Modals */}
      <NotificationSettingsModal />

      {/* Full-width Main Content Area (Clean layout across all screen sizes with status bar headroom) */}
      <div className="flex-1 flex flex-col w-full">
        <main className="flex-1 p-3 sm:p-6 pt-safe-top sm:pt-6 pb-24 sm:pb-28 max-w-7xl w-full mx-auto">
          {isOffline && (
            <div className="mb-3">
              <OfflineBanner visible />
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Clean Bottom Navigation Bar across all screen sizes */}
      <BottomNavBar />
    </div>
  );
};
