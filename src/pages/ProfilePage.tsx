import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Settings,
  Lock,
  FileText,
  RotateCcw,
  Trash2,
  ChevronRight,
  LogOut,
  Check,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BottomNavBar } from '../components/BottomNavBar';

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
    if (!targetEmail) return 'Smartrun Operator';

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

  // Gmail avatar image URL if provided by Google OAuth
  const googleAvatarUrl =
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    user?.photoURL ||
    null;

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
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-24 sm:pb-28">
      {/* Profile Details displayed directly on background page without box design */}
      <div
        id="profile-header-banner"
        className="px-4 sm:px-6 pt-safe-top sm:pt-6 pb-2 transition-all"
      >
        <div className="max-w-xl mx-auto">
          {/* Centered User Info: Avatar in middle of screen -> Name below -> Email with blue tick below */}
          <div className="flex flex-col items-center justify-center text-center pt-1">
            {/* User Avatar Circle */}
            <div
              id="profile-avatar-circle"
              className="w-20 h-20 sm:w-22 sm:h-22 rounded-full overflow-hidden shrink-0 shadow-sm bg-amber-500 flex items-center justify-center select-none"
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
                <div className="w-full h-full bg-gradient-to-tr from-amber-500 to-amber-600 text-white font-bold text-3xl sm:text-4xl flex items-center justify-center">
                  {avatarInitial}
                </div>
              )}
            </div>

            {/* Name below avatar */}
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 mt-3 leading-snug">
              {displayName}
            </h1>

            {/* Email Address with Blue Tick below name */}
            {userEmail && (
              <div className="flex items-center justify-center gap-1.5 mt-1 text-slate-600">
                <span className="font-mono-code text-xs sm:text-sm text-slate-600 select-all">
                  {userEmail}
                </span>
                <span
                  title="Verified Account"
                  className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-500 text-white shrink-0 shadow-2xs"
                >
                  <Check className="w-2.5 h-2.5 stroke-[3.5]" />
                </span>
              </div>
            )}

            {role && (
              <span className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-slate-200 text-slate-700">
                {role.replace('_', ' ')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Options Container */}
      <div className="max-w-xl mx-auto px-4 mt-5 sm:mt-6 space-y-4">
        {/* Menu Options Card */}
        <div
          id="profile-menu-card"
          className="bg-white rounded-2xl shadow-xs border border-slate-200/80 overflow-hidden divide-y divide-slate-100"
        >
          {menuItems
            .filter((item) => item.id !== 'profile-tab-delete-account')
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

                  <ChevronRight className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-slate-400 group-hover:text-slate-600 transition shrink-0 ml-2" />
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

                  <ChevronRight className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-slate-400 group-hover:text-slate-600 transition shrink-0 ml-2" />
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
