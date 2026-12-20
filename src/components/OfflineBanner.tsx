import React from 'react';
import { WifiOff } from 'lucide-react';

interface OfflineBannerProps {
  visible?: boolean;
  message?: string;
}

export const OfflineBanner: React.FC<OfflineBannerProps> = ({
  visible = true,
  message = 'Offline - showing saved data',
}) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-amber-100 border border-amber-300 text-amber-950 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2"
    >
      <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
      <span>{message}</span>
    </div>
  );
};
