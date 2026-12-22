import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, ChevronLeft, Play, Volume2 } from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { SOUND_OPTIONS } from '../utils/audioNotification';

export const NotificationsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    settings,
    updateSettings,
    previewSound,
    testOrderNotification,
    requestDesktopPermission,
    desktopPermissionState,
    dndOverrideStatus,
    openDndSettings,
    openAlertChannelSettings,
  } = useNotifications();

  const [popupBannerEnabled, setPopupBannerEnabled] = useState(() => {
    try {
      return localStorage.getItem('smartrun_popup_banner') !== 'false';
    } catch {
      return true;
    }
  });

  const [vibrationEnabled, setVibrationEnabled] = useState(() => {
    try {
      return localStorage.getItem('smartrun_vibration') !== 'false';
    } catch {
      return true;
    }
  });

  const [saveToast, setSaveToast] = useState(false);

  const showSaveNotice = () => {
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), 2000);
  };

  const handleTogglePopupBanner = (val: boolean) => {
    setPopupBannerEnabled(val);
    try {
      localStorage.setItem('smartrun_popup_banner', String(val));
    } catch {
      // ignore
    }
    showSaveNotice();
  };

  const handleToggleVibration = (val: boolean) => {
    setVibrationEnabled(val);
    try {
      localStorage.setItem('smartrun_vibration', String(val));
      if (val && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(100);
      }
    } catch {
      // ignore
    }
    showSaveNotice();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 sm:pb-24">
      {/* Top Navbar with tailless back arrow, Notification heading & Test Alert */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-2xs px-4 sm:px-6 lg:px-8 pt-safe-header pb-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              id="notifications-back-btn"
              type="button"
              onClick={() => navigate('/profile')}
              className="p-1.5 -ml-1.5 rounded-full hover:bg-slate-100 active:scale-90 transition cursor-pointer text-slate-700 shrink-0"
              aria-label="Back to Profile"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2.2]" />
            </button>
            <h1 className="text-base sm:text-lg lg:text-xl font-bold text-slate-900 leading-tight truncate">
              Notification
            </h1>
          </div>

          <button
            id="btn-test-notification"
            type="button"
            onClick={testOrderNotification}
            className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs sm:text-sm shadow-2xs transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Test Alert</span>
          </button>
        </div>
      </div>

      {/* Responsive Notification & Sound Settings Grid */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 items-start">
          {/* Card 1: Sound Alerts */}
          <div
            id="setting-section-sound"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
          >
            <div className="p-3.5 sm:p-4 bg-slate-50/80 border-b border-slate-100 flex items-center gap-2.5">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-cyan-100 text-cyan-700 flex items-center justify-center shrink-0">
                <Volume2 className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-slate-900 text-sm sm:text-base">Sound Alerts</h2>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {/* Enable Sound */}
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-slate-800 text-sm">
                  Order Sound Alert
                </span>
                <button
                  id="toggle-sound-enabled"
                  type="button"
                  onClick={() => {
                    updateSettings({ soundEnabled: !settings.soundEnabled });
                    showSaveNotice();
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    settings.soundEnabled ? 'bg-amber-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                      settings.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {settings.soundEnabled && (
                <>
                  {/* Chime Selection */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-2">
                      Alert Sound
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SOUND_OPTIONS.map((option) => {
                        const isSelected = settings.soundType === option.id;
                        return (
                          <div
                            key={option.id}
                            className={`flex items-center justify-between p-2.5 rounded-xl border transition ${
                              isSelected
                                ? 'bg-amber-50/70 border-amber-400 text-slate-950 font-semibold'
                                : 'bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                updateSettings({ soundType: option.id });
                                previewSound(option.id);
                                showSaveNotice();
                              }}
                              className="flex-1 text-left text-xs cursor-pointer truncate mr-2"
                            >
                              <span>{option.name}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => previewSound(option.id)}
                              className="p-1 rounded-md hover:bg-amber-200/50 text-slate-600 hover:text-slate-950 transition cursor-pointer shrink-0"
                              title="Play Sound"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Volume Slider */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>Volume</span>
                      <span className="font-mono-code tabular-nums text-slate-500">
                        {Math.round(settings.volume * 100)}%
                      </span>
                    </div>
                    <input
                      id="input-alert-volume"
                      type="range"
                      min="0.1"
                      max="1"
                      step="0.05"
                      value={settings.volume}
                      onChange={(e) => {
                        updateSettings({ volume: parseFloat(e.target.value) });
                      }}
                      onMouseUp={() => previewSound(settings.soundType)}
                      onTouchEnd={() => previewSound(settings.soundType)}
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>

                  {/* Continuous Loop */}
                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100">
                    <span className="font-medium text-slate-800 text-sm">
                      Repeat Ringing
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        updateSettings({ repeatUntilDismissed: !settings.repeatUntilDismissed });
                        showSaveNotice();
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        settings.repeatUntilDismissed ? 'bg-amber-500' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                          settings.repeatUntilDismissed ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Vibration Alert */}
                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100">
                    <span className="font-medium text-slate-800 text-sm">
                      Vibration Alert
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleVibration(!vibrationEnabled)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        vibrationEnabled ? 'bg-amber-500' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                          vibrationEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Override DND & Volume Down */}
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <span className="block font-medium text-slate-800 text-sm">
                          Override DND &amp; Volume
                        </span>
                        <span className="block text-[11px] text-slate-500 leading-snug mt-0.5">
                          {dndOverrideStatus.isNativeSupported
                            ? 'Uses alarm stream to play loud alerts even on Silent, DND, or low volume'
                            : 'Full DND & hardware volume override requires the Android app'}
                        </span>
                      </div>
                      <button
                        id="toggle-override-dnd-volume"
                        type="button"
                        role="switch"
                        aria-checked={settings.overrideDndAndVolume}
                        onClick={() => {
                          updateSettings({ overrideDndAndVolume: !settings.overrideDndAndVolume });
                          showSaveNotice();
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out mt-0.5 ${
                          settings.overrideDndAndVolume ? 'bg-amber-500' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                            settings.overrideDndAndVolume ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {dndOverrideStatus.isNativeSupported && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${
                            dndOverrideStatus.dndAccessGranted
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {dndOverrideStatus.dndAccessGranted ? 'DND Access Granted' : 'Permission Needed'}
                        </span>
                        {!dndOverrideStatus.dndAccessGranted && (
                          <button
                            id="btn-allow-dnd-access"
                            type="button"
                            onClick={openDndSettings}
                            className="px-2.5 py-1 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition active:scale-95 cursor-pointer whitespace-nowrap"
                          >
                            Allow DND Access
                          </button>
                        )}
                        <button
                          id="btn-alert-channel-settings"
                          type="button"
                          onClick={openAlertChannelSettings}
                          className="px-2.5 py-1 text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-200 transition active:scale-95 cursor-pointer whitespace-nowrap"
                        >
                          Alert Channel
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Card 2: Notifications */}
          <div
            id="setting-section-notifications"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
          >
            <div className="p-3.5 sm:p-4 bg-slate-50/80 border-b border-slate-100 flex items-center gap-2.5">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-slate-900 text-sm sm:text-base">Notifications</h2>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5">
              {/* In-app Notification Banner */}
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-slate-800 text-sm">
                  In-App Banner Alert
                </span>
                <button
                  type="button"
                  onClick={() => handleTogglePopupBanner(!popupBannerEnabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    popupBannerEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                      popupBannerEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Desktop / Push Notification */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
                <span className="font-medium text-slate-800 text-sm">
                  System Push Notification
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${
                      desktopPermissionState === 'granted'
                        ? 'bg-emerald-100 text-emerald-800'
                        : desktopPermissionState === 'denied'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {desktopPermissionState}
                  </span>
                  {desktopPermissionState !== 'granted' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await requestDesktopPermission();
                      }}
                      className="px-2.5 py-1 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition active:scale-95 cursor-pointer whitespace-nowrap"
                    >
                      Enable
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Save Notice */}
      {saveToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs px-4 py-2 rounded-full shadow-lg flex items-center gap-1.5 animate-in fade-in zoom-in-95">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>Saved</span>
        </div>
      )}
    </div>
  );
};
