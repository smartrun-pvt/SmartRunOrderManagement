import React, { useState, useEffect } from 'react';
import { X, KeyRound, ShieldAlert, CheckCircle2, AlertCircle } from 'lucide-react';
import { formatShortId } from '../utils/formatters';

interface OtpDeliveryModalProps {
  isOpen: boolean;
  orderId: string;
  canAdminOverride: boolean;
  onClose: () => void;
  onVerifyOtp: (otp: string) => Promise<void>;
  onAdminOverride: () => Promise<void>;
}

export const OtpDeliveryModal: React.FC<OtpDeliveryModalProps> = ({
  isOpen,
  orderId,
  canAdminOverride,
  onClose,
  onVerifyOtp,
  onAdminOverride,
}) => {
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showOverrideConfirm, setShowOverrideConfirm] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setOtp('');
      setError(null);
      setIsSubmitting(false);
      setShowOverrideConfirm(false);
    }
  }, [isOpen, orderId]);

  if (!isOpen) return null;

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = otp.trim();
    if (!trimmed) {
      setError('Please enter the customer OTP.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onVerifyOtp(trimmed);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Invalid OTP');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmOverride = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await onAdminOverride();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to override delivery status');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-base">
                Confirm Delivery with OTP
              </h3>
              <p className="text-xs text-slate-600 font-mono-code">
                Order #{formatShortId(orderId)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close OTP dialog"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-medium text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {!showOverrideConfirm ? (
            <form onSubmit={handleVerifySubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="input-delivery-otp"
                  className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5"
                >
                  Customer Delivery OTP *
                </label>
                <input
                  id="input-delivery-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="Enter customer OTP"
                  className="w-full px-3.5 py-2.5 text-base font-mono-code tracking-widest border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Ask the customer for their delivery verification OTP to mark this order delivered.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-verify-delivery-otp"
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isSubmitting ? 'Verifying...' : 'Verify & Mark Delivered'}</span>
                </button>
              </div>

              {canAdminOverride && (
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">Customer OTP unavailable?</span>
                  <button
                    id="btn-open-admin-override"
                    type="button"
                    onClick={() => setShowOverrideConfirm(true)}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-amber-950 underline cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Admin override</span>
                  </button>
                </div>
              )}
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldAlert className="w-4 h-4 text-amber-700" />
                  <span>Confirm Admin Override</span>
                </div>
                <p>
                  This will mark order <span className="font-mono-code font-bold">#{formatShortId(orderId)}</span> as delivered without OTP verification. Only proceed if handover has been confirmed.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowOverrideConfirm(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                >
                  Back to OTP
                </button>
                <button
                  id="btn-confirm-admin-override"
                  type="button"
                  onClick={handleConfirmOverride}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Updating...' : 'Confirm Admin Override'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
