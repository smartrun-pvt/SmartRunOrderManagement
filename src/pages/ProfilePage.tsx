import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Bell,
  Settings,
  Lock,
  FileText,
  RotateCcw,
  Trash2,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BottomNavBar } from '../components/BottomNavBar';
import { isSafeImageUrl } from '../utils/securityHelpers';

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { user, email, role, logout } = useAuth();

  const [avatarImgError, setAvatarImgError] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Safely determine user's display name from metadata or email (never show email as the name)
  const displayName = (() => {
    // 1. Google OAuth or Supabase metadata full_name / name
    if (user?.user_metadata?.full_name) return user.user_metadata.full_name;
    if (user?.user_metadata?.name) return user.user_metadata.name;

    // 2. Formatted human-friendly name derived from email prefix
    const targetEmail = user?.email || email || '';
    if (!targetEmail) return 'SmartRun: Order Management Operator';

    const prefix = targetEmail.split('@')[0];
    const withoutNumbers = prefix.replace(/[0-9]/g, '').trim();
    const base = withoutNumbers.length >= 2 ? withoutNumbers : prefix;

    if (base.includes('.') || base.includes('_') || base.includes('-')) {
      return base
        .split(/[._-]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(' ');
    }

    return base.charAt(0).toUpperCase() + base.slice(1).toLowerCase();
  })();

  const userEmail = user?.email || email || '';

  // Gmail avatar image URL if provided by Google OAuth (strictly validated)
  const rawAvatarUrl =
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    user?.photoURL ||
    null;
  const googleAvatarUrl = isSafeImageUrl(rawAvatarUrl) ? rawAvatarUrl : null;

  // Single initial for fallback avatar
  const avatarInitial = displayName.charAt(0).toUpperCase() || 'O';

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      if (logout) {
        await logout();
      }
      navigate('/login', { replace: true });
    } catch (err) {
      console.error('Sign out failed:', err);
      navigate('/login', { replace: true });
    } finally {
      setIsSigningOut(false);
    }
  };

  // Menu items styled to match the reference design:
  // Settings, Privacy Policy, Terms of Service, Refund Policy, Account Delete
  const menuItems = [
    {
      id: 'profile-tab-notifications',
      label: 'Notification',
      path: '/notifications',
      icon: Bell,
      iconBg: 'bg-amber-100 text-amber-700',
    },
    {
      id: 'profile-tab-setting',
      label: 'Setting',
      path: '/settings',
      icon: Settings,
      iconBg: 'bg-cyan-100 text-cyan-700',
    },
    {
      id: 'profile-tab-privacy',
      label: 'Privacy Policy',
      path: '/privacy-policy',
      icon: Lock,
      iconBg: 'bg-teal-100 text-teal-700',
    },
    {
      id: 'profile-tab-terms',
      label: 'Terms of Service',
      path: '/terms-of-service',
      icon: FileText,
      iconBg: 'bg-indigo-100 text-indigo-700',
    },
    {
      id: 'profile-tab-refund',
      label: 'Refund Policy',
      path: '/refund-policy',
      icon: RotateCcw,
      iconBg: 'bg-emerald-100 text-emerald-700',
    },
    {
      id: 'profile-tab-delete-account',
      label: 'Account Delete',
      path: '/delete-account-policy',
      icon: Trash2,
      iconBg: 'bg-rose-100 text-rose-700',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-28 sm:pb-32">
      {/* Profile Details displayed directly on background page without box design */}
      <div
        id="profile-header-banner"
        className="px-4 sm:px-6 pt-safe-top sm:pt-6 pb-2 transition-all"
      >
        <div className="max-w-xl mx-auto">
          {/* Burgundy, Gold & White Profile Card */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#6B1228] via-[#540E1F] to-[#3B0815] border border-[#D4AF37]/45 shadow-[0_12px_30px_rgba(59,8,21,0.28)] p-5 sm:p-6">
            {/* Subtle warm gold corner sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full bg-[#D4AF37]/12 blur-2xl"
            />

            {/* Top Row: Avatar Left + Name & Email Right */}
            <div className="relative flex items-center gap-4 sm:gap-5">
              {/* User Avatar Circle with Gold Ring */}
              <div
                id="profile-avatar-circle"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden shrink-0 ring-2 ring-[#D4AF37] ring-offset-2 ring-offset-[#540E1F] bg-[#3B0815] shadow-md flex items-center justify-center select-none"
              >
                {googleAvatarUrl && !avatarImgError ? (
                  <img
                    src={googleAvatarUrl}
                    alt={displayName}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarImgError(true)}
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-tr from-[#3B0815] to-[#7A1830] text-[#F5DC8E] font-bold text-2xl sm:text-3xl flex items-center justify-center">
                    {avatarInitial}
                  </div>
                )}
              </div>

              {/* Name & Email */}
              <div className="min-w-0 flex-1 text-left">
                <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-white leading-snug truncate">
                  {displayName}
                </h1>

                {userEmail && (
                  <div className="flex items-center gap-1.5 mt-1 min-w-0">
                    <span className="font-mono-code text-xs sm:text-sm text-white/85 truncate select-all">
                      {userEmail}
                    </span>
                    <span
                      title="Verified Account"
                      aria-label="Verified Account"
                      className="inline-flex items-center justify-center w-[18px] h-[18px] shrink-0"
                    >
                      <svg
                        viewBox="0 0 22 22"
                        className="w-full h-full drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)]"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="x-gold-verified" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor="#F4E72A" />
                            <stop offset="100%" stopColor="#CD8105" />
                          </linearGradient>
                        </defs>
                        <path
                          fill="url(#x-gold-verified)"
                          d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816z"
                        />
                        <path
                          fill="#2D1B00"
                          d="M9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"
                        />
                      </svg>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Centered Role Tag Below */}
            {role && (
              <div className="relative mt-4 pt-3.5 border-t border-[#D4AF37]/30 flex items-center justify-center">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-[#F5DC8E]">
                  {role === 'super_admin'
                    ? 'Super Admin'
                    : role === 'admin'
                    ? 'Admin'
                    : 'Staff'}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Options Container */}
      <div className="max-w-xl mx-auto px-4 mt-5 sm:mt-6 space-y-4">
        {/* Group 1: Notification & Setting */}
        <div
          id="profile-menu-card"
          className="bg-white rounded-2xl shadow-xs border border-slate-200/80 overflow-hidden divide-y divide-slate-100"
        >
          {menuItems
            .filter(
              (item) =>
                item.id === 'profile-tab-notifications' ||
                item.id === 'profile-tab-setting'
            )
            .map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  id={item.id}
                  to={item.path}
                  className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-slate-50 transition active:bg-slate-100/80 cursor-pointer group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${item.iconBg} flex items-center justify-center shrink-0 shadow-2xs transition group-hover:scale-105`}
                    >
                      <Icon className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                    </div>
                    <span className="font-semibold text-slate-800 text-sm sm:text-base tracking-tight">
                      {item.label}
                    </span>
                  </div>
                </Link>
              );
            })}
        </div>

        {/* Group 2: Privacy, Terms of Service & Refund Policy */}
        <div
          id="profile-legal-card"
          className="bg-white rounded-2xl shadow-xs border border-slate-200/80 overflow-hidden divide-y divide-slate-100"
        >
          {menuItems
            .filter(
              (item) =>
                item.id !== 'profile-tab-notifications' &&
                item.id !== 'profile-tab-setting' &&
                item.id !== 'profile-tab-delete-account'
            )
            .map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  id={item.id}
                  to={item.path}
                  className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-slate-50 transition active:bg-slate-100/80 cursor-pointer group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${item.iconBg} flex items-center justify-center shrink-0 shadow-2xs transition group-hover:scale-105`}
                    >
                      <Icon className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                    </div>
                    <span className="font-semibold text-slate-800 text-sm sm:text-base tracking-tight">
                      {item.label}
                    </span>
                  </div>
                </Link>
              );
            })}
        </div>

        {/* Separate Account Delete Card */}
        {menuItems
          .filter((item) => item.id === 'profile-tab-delete-account')
          .map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl shadow-xs border border-slate-200/80 overflow-hidden"
              >
                <Link
                  id={item.id}
                  to={item.path}
                  className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-slate-50 transition active:bg-slate-100/80 cursor-pointer group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${item.iconBg} flex items-center justify-center shrink-0 shadow-2xs transition group-hover:scale-105`}
                    >
                      <Icon className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                    </div>
                    <span className="font-semibold text-slate-800 text-sm sm:text-base tracking-tight">
                      {item.label}
                    </span>
                  </div>
                </Link>
              </div>
            );
          })}

        {/* Sign Out Button - Redesigned like reference image: bold solid bright red pill button */}
        <div className="pt-2">
          <button
            id="btn-profile-signout"
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="w-full rounded-full bg-[#e50010] hover:bg-[#c9000e] text-white py-3.5 sm:py-4 px-6 font-semibold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.985] transition-all cursor-pointer select-none disabled:opacity-75"
          >
            <LogOut className="w-5 h-5 stroke-[2.4]" />
            <span>{isSigningOut ? 'Signing Out...' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
      <BottomNavBar />
    </div>
  );
};
