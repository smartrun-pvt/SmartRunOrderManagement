import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Copy,
  UserX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { safeJsonParseArray } from '../utils/securityHelpers';

const PRESET_REASONS = [
  'Resigning or changing operational role',
  'No longer using SmartRun: Order Management',
  'Privacy or data retention concerns',
  'Switching to a different operator account',
  'Other',
];

export const DeleteAccountPolicyPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [reason, setReason] = useState(PRESET_REASONS[0]);
  const [otherReason, setOtherReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [understandChecked, setUnderstandChecked] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successNotice, setSuccessNotice] = useState(false);

  // Match mobile browser / Android status bar tint to grey navbar
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previousColor = meta?.getAttribute('content') || '#0f172a';
    if (meta) {
      meta.setAttribute('content', '#e2e8f0');
    }
    return () => {
      if (meta) {
        meta.setAttribute('content', previousColor);
      }
    };
  }, []);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/profile');
    }
  };

  const handleCopyDeleteWord = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText('Delete');
      } else {
        const helper = document.createElement('textarea');
        helper.value = 'Delete';
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMessage('Could not copy automatically. Please type Delete manually.');
    }
  };

  const isConfirmMatch = confirmText.trim().toLowerCase() === 'delete';
  const isOtherValid = reason !== 'Other' || otherReason.trim().length > 0;
  const canSubmit = !submitting && isConfirmMatch && understandChecked && isOtherValid;

  const handleSubmitDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (reason === 'Other' && !otherReason.trim()) {
      setErrorMessage('Please enter your reason for deleting the account.');
      return;
    }

    if (!isConfirmMatch) {
      setErrorMessage('Please type Delete to confirm.');
      return;
    }

    if (!understandChecked) {
      setErrorMessage('Please confirm that you understand this action is irreversible.');
      return;
    }

    setSubmitting(true);
    const finalReason = reason === 'Other' ? otherReason.trim() : reason;

    try {
      const existing = safeJsonParseArray(
        localStorage.getItem('smartrun_account_deletion_requests'),
        9
      );
      existing.push({
        email: (user?.email || '').trim().toLowerCase().slice(0, 254),
        reason: finalReason.slice(0, 240),
        requestedAt: new Date().toISOString(),
        status: 'pending_purge',
      });
      localStorage.setItem('smartrun_account_deletion_requests', JSON.stringify(existing));
    } catch {
      // Ignore storage errors and proceed safely
    }

    window.setTimeout(() => {
      setSubmitting(false);
      setSuccessNotice(true);
    }, 450);
  };

  const deletionMailtoHref = (() => {
    const accountEmail = (user?.email || '').trim();
    const finalReason = reason === 'Other' ? otherReason.trim() : reason;
    const subject = encodeURIComponent(
      `Account Deletion Request - SmartRun: Order Management${accountEmail ? ` (${accountEmail})` : ''}`
    );
    const body = encodeURIComponent(
      [
        'Hello SmartRun Material Pvt. Ltd. Support,',
        '',
        'Please permanently delete my SmartRun: Order Management account and associated personal data.',
        '',
        `Account Email: ${accountEmail || 'Please fill in your registered email'}`,
        `Reason: ${finalReason}`,
        `Requested At: ${new Date().toISOString()}`,
      ].join('\n')
    );
    return `mailto:support@smartrun.in?subject=${subject}&body=${body}`;
  })();

  return (
    <div className="min-h-screen bg-white text-[#111111] font-sans">
      {/* Fixed Grey Navbar with Android status bar safe-area padding */}
      <header
        id="delete-account-navbar"
        className="fixed top-0 inset-x-0 z-30 bg-slate-200 border-b border-slate-300 shadow-2xs pt-safe"
      >
        <div className="max-w-xl mx-auto px-4 h-[56px] sm:h-[60px] flex items-center gap-2.5">
          <button
            id="delete-account-back-btn"
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="w-9 h-9 -ml-2 flex items-center justify-center text-[#111111] active:opacity-60 transition cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2]" />
          </button>

          <h1 className="text-[17px] sm:text-lg font-semibold text-[#111111] tracking-tight leading-none truncate">
            Account Delete
          </h1>
        </div>
      </header>

      {/* Main Minimalist Content (no outer card box) */}
      <main className="pt-safe">
        <div className="max-w-xl mx-auto px-5 pt-[76px] sm:pt-[84px] pb-12">
          {/* Heading + Logo + Short Description */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <UserX className="w-6 h-6 text-red-600 stroke-[2] shrink-0" />
              <h2 className="text-xl sm:text-2xl font-bold text-[#111111] tracking-tight">
                Account Delete
              </h2>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Request permanent deletion of your{' '}
              <strong className="font-semibold text-[#111111]">
                SmartRun: Order Management
              </strong>{' '}
              account operated by{' '}
              <strong className="font-semibold text-[#111111]">
                SmartRun Material Pvt. Ltd.
              </strong>
              . Approved requests disable login, revoke active sessions, and permanently delete
              personal account data within 30 days (billing and statutory records may be retained
              where required by law).
            </p>
          </div>

          {successNotice ? (
            <div
              id="account-deletion-success"
              className="mt-8 pt-6 border-t border-slate-200 space-y-4 text-sm text-slate-700"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#111111]">
                    Complete Your Deletion Request via Email
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                    To verify ownership and permanently remove your account from{' '}
                    <strong className="font-semibold text-[#111111]">
                      SmartRun Material Pvt. Ltd.
                    </strong>{' '}
                    systems, please send your pre-filled request to{' '}
                    <a
                      href={deletionMailtoHref}
                      className="font-medium text-[#111111] underline underline-offset-2 hover:opacity-75 transition"
                    >
                      support@smartrun.in
                    </a>
                    . Requests are acknowledged within 24 business hours and processed within 30
                    days.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <a
                  href={deletionMailtoHref}
                  className="flex-1 py-3 px-4 bg-[#111111] hover:bg-slate-800 text-white font-semibold text-sm text-center rounded-md transition"
                >
                  Email support@smartrun.in
                </a>
                {user && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await logout();
                      } catch {
                        // Ensure navigation even if sign-out encounters a transient error
                      }
                      navigate('/login', { replace: true });
                    }}
                    className="py-3 px-4 border border-slate-300 bg-white hover:bg-slate-50 text-[#111111] font-semibold text-sm rounded-md transition cursor-pointer"
                  >
                    Sign Out
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form
              id="account-deletion-form-card"
              onSubmit={handleSubmitDeletion}
              className="mt-8 space-y-6"
              noValidate
            >
              {/* Reason of deletion sub-heading + minimalist horizontal line dropdown */}
              <div>
                <label
                  htmlFor="delete-reason-select"
                  className="block text-sm font-semibold text-[#111111] mb-2"
                >
                  Reason of deletion
                </label>

                <div className="relative">
                  <select
                    id="delete-reason-select"
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      if (e.target.value !== 'Other') {
                        setOtherReason('');
                      }
                      if (errorMessage) setErrorMessage(null);
                    }}
                    className="w-full appearance-none bg-transparent pl-3.5 pr-9 py-2.5 text-sm text-[#111111] border border-slate-300 rounded-md focus:outline-none focus:border-[#111111] transition-colors cursor-pointer"
                  >
                    {PRESET_REASONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-600 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                </div>

                {/* Resizable box shown only when "Other" is selected */}
                {reason === 'Other' && (
                  <div className="mt-3">
                    <textarea
                      id="delete-reason-other-input"
                      rows={3}
                      value={otherReason}
                      onChange={(e) => {
                        setOtherReason(e.target.value);
                        if (errorMessage) setErrorMessage(null);
                      }}
                      placeholder="Write your reason..."
                      maxLength={240}
                      className="w-full min-h-[84px] max-h-[240px] resize-y px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-slate-400 bg-transparent border border-slate-300 rounded-md focus:outline-none focus:border-[#111111] transition-colors leading-relaxed"
                    />
                  </div>
                )}
              </div>

              {/* Type Delete [copy button] to confirm: + input box */}
              <div className="space-y-2.5">
                <div className="flex items-center flex-wrap gap-1.5 text-sm text-slate-700">
                  <span>Type</span>
                  <span className="font-bold text-[#111111]">Delete</span>
                  <button
                    id="btn-copy-delete-word"
                    type="button"
                    onClick={handleCopyDeleteWord}
                    aria-label="Copy Delete"
                    title={copied ? 'Copied' : 'Copy Delete'}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-xs text-slate-600 hover:text-[#111111] active:opacity-60 transition cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-600 font-medium">Copied</span>
                      </>
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <span>to confirm:</span>
                </div>

                <input
                  id="input-confirm-delete-word"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  value={confirmText}
                  onChange={(e) => {
                    setConfirmText(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Type Delete"
                  className="w-full px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-slate-400 bg-transparent border border-slate-300 rounded-md focus:outline-none focus:border-[#111111] transition-colors"
                />
              </div>

              {/* Agree checkbox line */}
              <label
                htmlFor="chk-understand"
                className="flex items-start gap-2.5 cursor-pointer select-none pt-1"
              >
                <input
                  id="chk-understand"
                  type="checkbox"
                  checked={understandChecked}
                  onChange={(e) => {
                    setUnderstandChecked(e.target.checked);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  className="mt-0.5 w-4 h-4 accent-red-600 cursor-pointer shrink-0"
                />
                <span className="text-xs sm:text-sm text-slate-600 leading-snug">
                  I understand that this action is irreversible and will permanently delete my account and credentials.
                </span>
              </label>

              {errorMessage && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-600"
                >
                  {errorMessage}
                </p>
              )}

              {/* Centered full-width Delete Account button (touches both ends on phone with page margin) */}
              <div className="pt-2 flex justify-center">
                <button
                  id="btn-submit-account-deletion"
                  type="submit"
                  disabled={!canSubmit}
                  className="w-full py-3.5 px-4 bg-red-600 hover:bg-red-700 disabled:bg-red-300 disabled:cursor-not-allowed text-white font-semibold text-sm text-center rounded-md transition active:scale-[0.99] cursor-pointer"
                >
                  {submitting ? 'Deleting Account...' : 'Delete Account'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
