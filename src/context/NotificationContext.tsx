import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import {
  SoundType,
  SOUND_OPTIONS,
  playSoundEffect,
  startSoundLoop,
  stopSoundLoop,
  unlockAudioContext,
} from '../utils/audioNotification';
import { Order, RealtimeConnectionState } from '../types';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { useAuth } from './AuthContext';
import { getRegisteredPushToken, setRegisteredPushToken } from '../utils/pushTokenStore';
import { buildSafeOrderPath, isValidOrderId, safeJsonParseObject, stripControlChars } from '../utils/securityHelpers';

const LEGACY_ORDER_ALERT_CHANNEL_ID = 'smartrun_order_alerts';
const ORDER_ALERT_CHANNEL_ID = 'smartrun_order_alerts_v2';
const ORDER_NOTIFICATION_ACTION_TYPE_ID = 'SMARTRUN_ORDER_ACTIONS';

interface SmartRunAlertsBridge {
  getStatus?: () => string;
  setOverrideEnabled?: (enabled: boolean) => void;
  openDndSettings?: () => void;
  openChannelSettings?: () => void;
  startAlarm?: (forceMaxVolume: boolean, volume: number) => void;
  playTestAlarm?: (forceMaxVolume: boolean, volume: number) => void;
  stopAlarm?: () => void;
}

export interface DndOverrideStatus {
  isNativeSupported: boolean;
  dndAccessGranted: boolean;
  overrideEnabled: boolean;
  alarmVolumePercent: number;
}

function getSmartRunAlertsBridge(): SmartRunAlertsBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { SmartRunAlerts?: SmartRunAlertsBridge }).SmartRunAlerts;
  return candidate && typeof candidate === 'object' ? candidate : null;
}

function stopAllAlertAudio(): void {
  stopSoundLoop();
  try {
    getSmartRunAlertsBridge()?.stopAlarm?.();
  } catch (err) {
    console.warn('[SmartRunAlerts] stopAlarm error:', err);
  }
}

function parseNativeAlertStatus(raw: string | undefined | null, fallbackOverride: boolean): DndOverrideStatus {
  const parsed = safeJsonParseObject(raw ?? null);
  const rawPct = Number(parsed.alarmVolumePercent);
  return {
    isNativeSupported: Boolean(parsed.isSupported ?? true),
    dndAccessGranted: Boolean(parsed.dndAccessGranted),
    overrideEnabled:
      typeof parsed.overrideEnabled === 'boolean' ? parsed.overrideEnabled : fallbackOverride,
    alarmVolumePercent: Number.isFinite(rawPct) ? Math.min(100, Math.max(0, Math.round(rawPct))) : 100,
  };
}

function readNativeAlertStatus(fallbackOverride: boolean): DndOverrideStatus {
  const bridge = getSmartRunAlertsBridge();
  if (!bridge || typeof bridge.getStatus !== 'function') {
    return {
      isNativeSupported: false,
      dndAccessGranted: false,
      overrideEnabled: fallbackOverride,
      alarmVolumePercent: 100,
    };
  }
  try {
    return parseNativeAlertStatus(bridge.getStatus(), fallbackOverride);
  } catch (err) {
    console.warn('[SmartRunAlerts] getStatus error:', err);
    return {
      isNativeSupported: true,
      dndAccessGranted: false,
      overrideEnabled: fallbackOverride,
      alarmVolumePercent: 100,
    };
  }
}

const PENDING_STATUS_VARIANTS = [
  'pending',
  'confirmed',
  'placed',
  'Pending',
  'Confirmed',
  'Placed',
  'PENDING',
  'CONFIRMED',
  'PLACED',
];

const isPendingStatus = (status?: string | null): boolean => {
  const s = (status || '').toLowerCase().trim();
  return !s || s === 'pending' || s === 'confirmed' || s === 'placed';
};

export interface NotificationSettings {
  soundEnabled: boolean;
  soundType: SoundType;
  volume: number; // 0.1 to 1.0
  repeatUntilDismissed: boolean;
  desktopNotifications: boolean;
  overrideDndAndVolume: boolean;
}

const DEFAULT_SETTINGS: NotificationSettings = {
  soundEnabled: true,
  soundType: 'service_bell',
  volume: 1.0,
  repeatUntilDismissed: true, // Continuous ring until accepted or cancelled
  desktopNotifications: true,
  overrideDndAndVolume: true,
};

const STORAGE_KEY = 'giriraj_admin_notification_settings_v2';
const VALID_SOUND_TYPES = new Set<SoundType>(SOUND_OPTIONS.map((opt) => opt.id));

function parseStoredNotificationSettings(raw: string | null): NotificationSettings {
  const parsed = safeJsonParseObject(raw);
  const rawSoundType = typeof parsed.soundType === 'string' ? (parsed.soundType as SoundType) : 'service_bell';
  const soundType: SoundType =
    rawSoundType !== 'melody' && VALID_SOUND_TYPES.has(rawSoundType) ? rawSoundType : 'service_bell';
  const rawVolume = Number(parsed.volume);
  const volume = Number.isFinite(rawVolume) ? Math.min(1.0, Math.max(0.1, rawVolume)) : DEFAULT_SETTINGS.volume;
  return {
    soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    soundType,
    volume,
    repeatUntilDismissed: true,
    desktopNotifications:
      typeof parsed.desktopNotifications === 'boolean'
        ? parsed.desktopNotifications
        : DEFAULT_SETTINGS.desktopNotifications,
    overrideDndAndVolume:
      typeof parsed.overrideDndAndVolume === 'boolean'
        ? parsed.overrideDndAndVolume
        : DEFAULT_SETTINGS.overrideDndAndVolume,
  };
}

interface NotificationContextType {
  settings: NotificationSettings;
  updateSettings: (newSettings: Partial<NotificationSettings>) => void;
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  playCurrentSound: () => void;
  previewSound: (type: SoundType) => void;
  activeAlert: Order | null;
  dismissAlert: () => void;
  testOrderNotification: () => void;
  requestDesktopPermission: () => Promise<boolean>;
  desktopPermissionState: NotificationPermission | 'unsupported';
  isAudioUnlocked: boolean;
  enableAudioOnGesture: () => Promise<void>;
  newOrderCountSinceOpen: number;
  resetNewOrderCount: () => void;
  realtimeStatus: RealtimeConnectionState;
  lastSyncTime: Date | null;
  reconnectRealtime: () => void;
  dndOverrideStatus: DndOverrideStatus;
  refreshDndStatus: () => void;
  openDndSettings: () => void;
  openAlertChannelSettings: () => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<NotificationSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('giriraj_admin_notification_settings_v1');
      if (saved) {
        return parseStoredNotificationSettings(saved);
      }
    } catch (e) {
      console.warn('Failed to parse saved notification settings:', e);
    }
    return DEFAULT_SETTINGS;
  });

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeAlert, setActiveAlert] = useState<Order | null>(null);
  const [newOrderCountSinceOpen, setNewOrderCountSinceOpen] = useState(0);
  const [isAudioUnlocked, setIsAudioUnlocked] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeConnectionState>('connecting');
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(new Date());
  const [reconnectNonce, setReconnectNonce] = useState(0);

  const [desktopPermissionState, setDesktopPermissionState] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });

  const [dndOverrideStatus, setDndOverrideStatus] = useState<DndOverrideStatus>(() =>
    readNativeAlertStatus(DEFAULT_SETTINGS.overrideDndAndVolume)
  );

  const { user, isAdmin } = useAuth();

  // Track known order IDs to prevent duplicate sound/alert triggers
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const isInitializedRef = useRef(false);
  const isPollingRef = useRef(false);
  const triggerNewOrderAlertRef = useRef<((order: Order) => Promise<void>) | null>(null);
  const nativeListenersAttachedRef = useRef(false);

  // Sync device push token to Supabase once authenticated as admin
  const syncPushToken = useCallback(async (rawToken: string) => {
    const tokenValue = (rawToken || '').trim();
    if (!tokenValue) return;
    setRegisteredPushToken(tokenValue);
    try {
      const { error: regErr } = await supabase.rpc('register_push_token', {
        p_token: tokenValue,
        p_platform: 'android',
      });
      if (regErr) {
        console.warn('[FCM] register_push_token error:', regErr.message);
      }
    } catch (err) {
      console.warn('[FCM] register_push_token exception:', err);
    }
  }, []);

  // Setup Android high priority notification channel & request notification permission
  useEffect(() => {
    const initNotifications = async () => {
      // AudioContext is unlocked silently on the first user gesture by audioNotification.ts
      // to avoid browser autoplay policy console warnings on initial page load.

      // 2. Android Capacitor Notification Channel & Permissions
      if (Capacitor.isNativePlatform()) {
        try {
          // Check local notification permissions
          const permStatus = await LocalNotifications.checkPermissions();
          if (permStatus.display !== 'granted') {
            const req = await LocalNotifications.requestPermissions();
            if (req.display === 'granted') {
              setDesktopPermissionState('granted');
            }
          } else {
            setDesktopPermissionState('granted');
          }

          // Remove legacy v1 channel once (never delete the active v2 channel on launch)
          try {
            await LocalNotifications.deleteChannel({ id: LEGACY_ORDER_ALERT_CHANNEL_ID });
          } catch {
            // Legacy channel may not exist
          }

          // Create high-priority alarm-style sound channel for Android with custom bell sound
          await LocalNotifications.createChannel({
            id: ORDER_ALERT_CHANNEL_ID,
            name: 'SmartRun: Order Management Alerts',
            description: 'Loud ringing popup alerts for incoming warehouse orders',
            importance: 5, // High importance (heads-up popups on screen)
            visibility: 1, // Public on lockscreen
            sound: 'smartrun_order_alert.wav',
            vibration: true,
            lights: true,
            lightColor: '#F59E0B',
          });

          // Register Accept / View Details action buttons for local notifications
          try {
            await LocalNotifications.registerActionTypes({
              types: [
                {
                  id: ORDER_NOTIFICATION_ACTION_TYPE_ID,
                  actions: [
                    { id: 'accept', title: 'Accept', foreground: true },
                    { id: 'view', title: 'View Details', foreground: true },
                  ],
                },
              ],
            });
          } catch (actErr) {
            console.warn('[LocalNotifications] registerActionTypes note:', actErr);
          }

          // Register for Background Remote Push Notifications (Firebase Cloud Messaging)
          try {
            // CRITICAL: Attach ALL listeners BEFORE calling PushNotifications.register()
            // so cached/immediate FCM tokens are never dropped.
            if (!nativeListenersAttachedRef.current) {
              nativeListenersAttachedRef.current = true;

              await PushNotifications.addListener('registration', (token) => {
                const tokenValue = (token?.value || '').trim();
                if (!tokenValue) return;
                void syncPushToken(tokenValue);
              });

              await PushNotifications.addListener('registrationError', (err) => {
                console.warn('[FCM] Registration error:', err);
              });

              await PushNotifications.addListener('pushNotificationReceived', (notification) => {
                const data = notification.data || {};
                const orderId = String(data.orderId || data.order_id || '').trim();
                if (!isValidOrderId(orderId)) return;
                // Deduplicate against Supabase Realtime / polling
                if (knownOrderIdsRef.current.has(orderId)) return;
                knownOrderIdsRef.current.add(orderId);
                const handler = triggerNewOrderAlertRef.current;
                if (handler) {
                  void handler({
                    id: orderId,
                    status: 'pending',
                    recipient_name: stripControlChars(data.customer_name || notification.title || 'New Order', 100),
                    total_amount: Number.isFinite(parseFloat(data.amount)) ? Math.max(0, parseFloat(data.amount)) : 0,
                    city: stripControlChars(data.city || '', 60),
                    placed_at: new Date().toISOString(),
                  } as Order);
                }
              });

              await PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
                stopAllAlertAudio();
                const data = notification.notification.data || {};
                const orderId = String(data.orderId || data.order_id || '').trim();
                const isAccept = notification.actionId === 'accept';
                if (isValidOrderId(orderId) && typeof window !== 'undefined') {
                  const basePath = buildSafeOrderPath(orderId);
                  window.location.assign(
                    isAccept && basePath.startsWith('/orders/') && basePath.length > 8
                      ? `${basePath}?action=accept`
                      : basePath
                  );
                }
              });

              await LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
                stopAllAlertAudio();
                const orderId = String(action.notification.extra?.orderId || '').trim();
                const isAccept = action.actionId === 'accept';
                if (isValidOrderId(orderId) && typeof window !== 'undefined') {
                  const basePath = buildSafeOrderPath(orderId);
                  window.location.assign(
                    isAccept && basePath.startsWith('/orders/') && basePath.length > 8
                      ? `${basePath}?action=accept`
                      : basePath
                  );
                }
              });
            }

            const pushPerm = await PushNotifications.checkPermissions();
            if (pushPerm.receive !== 'granted') {
              await PushNotifications.requestPermissions();
            }
            await PushNotifications.register();
          } catch (pushErr) {
            console.warn('[FCM] Push notification initialization note:', pushErr);
          }
        } catch (e) {
          console.warn('[LocalNotifications] Native setup error:', e);
        }
      } else if (typeof window !== 'undefined' && 'Notification' in window) {
        setDesktopPermissionState(Notification.permission);
      }
    };

    initNotifications();
  }, [syncPushToken]);

  const refreshDndStatus = useCallback(() => {
    setDndOverrideStatus(readNativeAlertStatus(settings.overrideDndAndVolume));
  }, [settings.overrideDndAndVolume]);

  const openDndSettings = useCallback(() => {
    try {
      getSmartRunAlertsBridge()?.openDndSettings?.();
    } catch (err) {
      console.warn('[SmartRunAlerts] openDndSettings error:', err);
    }
  }, []);

  const openAlertChannelSettings = useCallback(() => {
    try {
      getSmartRunAlertsBridge()?.openChannelSettings?.();
    } catch (err) {
      console.warn('[SmartRunAlerts] openChannelSettings error:', err);
    }
  }, []);

  // Keep native DND/alarm status in sync when returning from Android Settings
  useEffect(() => {
    setDndOverrideStatus(readNativeAlertStatus(settings.overrideDndAndVolume));

    const handleNativeStatusChanged = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (typeof detail === 'string') {
        setDndOverrideStatus(parseNativeAlertStatus(detail, settings.overrideDndAndVolume));
      } else if (detail && typeof detail === 'object') {
        setDndOverrideStatus(parseNativeAlertStatus(JSON.stringify(detail), settings.overrideDndAndVolume));
      } else {
        setDndOverrideStatus(readNativeAlertStatus(settings.overrideDndAndVolume));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setDndOverrideStatus(readNativeAlertStatus(settings.overrideDndAndVolume));
      }
    };

    window.addEventListener('smartrun-alert-status-changed', handleNativeStatusChanged);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('smartrun-alert-status-changed', handleNativeStatusChanged);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [settings.overrideDndAndVolume]);

  const updateSettings = (newSettings: Partial<NotificationSettings>) => {
    if (typeof newSettings.overrideDndAndVolume === 'boolean') {
      try {
        getSmartRunAlertsBridge()?.setOverrideEnabled?.(newSettings.overrideDndAndVolume);
      } catch (err) {
        console.warn('[SmartRunAlerts] setOverrideEnabled error:', err);
      }
    }
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn('Could not save notification settings:', e);
      }
      setDndOverrideStatus(readNativeAlertStatus(updated.overrideDndAndVolume));
      return updated;
    });
  };

  const enableAudioOnGesture = async () => {
    const ok = await unlockAudioContext();
    if (ok) {
      setIsAudioUnlocked(true);
    }
  };

  const playCurrentSound = () => {
    enableAudioOnGesture();
    playSoundEffect(settings.soundType, settings.volume);
  };

  const previewSound = (type: SoundType) => {
    enableAudioOnGesture();
    playSoundEffect(type, settings.volume);
  };

  const dispatchBrowserNotification = useCallback(
    async (order: Order, customTitle?: string, customBody?: string) => {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        return;
      }

      // Check current permission state
      const perm = Notification.permission;
      if (perm !== 'granted') {
        return;
      }

      const shortId = isValidOrderId(order.id) ? `#${order.id.slice(0, 8).toUpperCase()}` : '';
      const notifTitle = customTitle || `⚡ New Order Received ${shortId}`;
      const notifBody =
        customBody ||
        `${stripControlChars(order.recipient_name || 'Customer', 80)} • ₹${Number(order.total_amount) || 0} • ${stripControlChars(order.city || 'Express Delivery', 60)}`;
      const targetUrl = buildSafeOrderPath(order.id);

      const options: any = {
        body: notifBody,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        vibrate: [300, 150, 300, 150, 600],
        tag: isValidOrderId(order.id) ? `smartrun-order-${order.id}` : 'smartrun-order',
        renotify: true,
        requireInteraction: true,
        data: {
          url: targetUrl,
          orderId: order.id,
        },
      };

      // 1. Try Service Worker showNotification first (Required on Chrome Android & works in PWA/Desktop)
      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.ready;
          if (reg && typeof reg.showNotification === 'function') {
            const swOptions =
              isValidOrderId(order.id) && order.id !== 'preview'
                ? {
                    ...options,
                    actions: [
                      { action: 'accept', title: 'Accept' },
                      { action: 'view', title: 'View Details' },
                    ],
                  }
                : options;
            await reg.showNotification(notifTitle, swOptions);
            return;
          }
        } catch (swErr) {
          console.warn('[BrowserNotification] Service worker showNotification error:', swErr);
        }
      }

      // 2. Fallback to standard window.Notification constructor
      try {
        const notification = new Notification(notifTitle, options);
        notification.onclick = () => {
          window.focus();
          window.location.href = targetUrl;
        };
      } catch (err) {
        console.warn('[BrowserNotification] Notification constructor error:', err);
      }
    },
    []
  );

  const requestDesktopPermission = async (): Promise<boolean> => {
    let granted = false;

    // 1. Android Capacitor LocalNotifications
    if (Capacitor.isNativePlatform()) {
      try {
        const res = await LocalNotifications.requestPermissions();
        granted = res.display === 'granted';
      } catch (e) {
        console.warn('Capacitor notification permission request failed:', e);
      }
    }

    // 2. Web Browser Notification API
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const permission = await Notification.requestPermission();
        setDesktopPermissionState(permission);
        if (permission === 'granted') {
          granted = true;
          // Send an immediate confirmation notification to demonstrate browser notification active
          dispatchBrowserNotification(
            {
              id: 'active-' + Date.now().toString(36).slice(-4),
              status: 'pending',
              recipient_name: 'SmartRun: Order Management',
              total_amount: 1250,
              city: 'Warehouse Hub',
            } as Order,
            '🔔 Browser Notifications Enabled!',
            'Instant ringing alerts and popup notifications will appear for every new order.'
          );
        }
      } catch (err) {
        console.warn('Notification permission error:', err);
      }
    }

    updateSettings({ desktopNotifications: granted });
    return granted;
  };

  const dismissAlert = () => {
    stopAllAlertAudio();
    setActiveAlert(null);
  };

  const resetNewOrderCount = () => {
    setNewOrderCountSinceOpen(0);
  };

  const reconnectRealtime = useCallback(() => {
    setRealtimeStatus('connecting');
    setReconnectNonce((n) => n + 1);
  }, []);

  // Trigger alert workflow when a new order is received
  const triggerNewOrderAlert = useCallback(
    async (order: Order) => {
      // 1. Immediately show in-app popup modal / banner
      setActiveAlert(order);
      setNewOrderCountSinceOpen((prev) => prev + 1);
      setLastSyncTime(new Date());

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('new-order-received', { detail: order }));
      }

      // 2. Play sound if configured - use native Android alarm stream when available to bypass DND/volume-down
      if (settings.soundEnabled) {
        const bridge = getSmartRunAlertsBridge();
        if (typeof bridge?.startAlarm === 'function') {
          try {
            bridge.startAlarm(settings.overrideDndAndVolume, settings.volume);
          } catch (err) {
            console.warn('[SmartRunAlerts] startAlarm error:', err);
            await enableAudioOnGesture();
            const option = SOUND_OPTIONS.find((s) => s.id === settings.soundType);
            const interval = (option?.durationSec || 1.6) + 0.8;
            startSoundLoop(
              settings.soundType,
              settings.overrideDndAndVolume ? 1.0 : settings.volume,
              interval
            );
          }
        } else {
          await enableAudioOnGesture();
          const option = SOUND_OPTIONS.find((s) => s.id === settings.soundType);
          const interval = (option?.durationSec || 1.6) + 0.8;
          startSoundLoop(
            settings.soundType,
            settings.overrideDndAndVolume ? 1.0 : settings.volume,
            interval
          );
        }
      }

      const shortId = order.id ? `#${order.id.slice(0, 8).toUpperCase()}` : '';
      const notifTitle = `⚡ New Order Received ${shortId}`;
      const notifBody = `${order.recipient_name || 'Customer'} • ₹${order.total_amount || 0} • ${order.city || 'Express Delivery'}`;

      // 3. Android Native Push / Heads-up Popup Notification via LocalNotifications
      if (Capacitor.isNativePlatform()) {
        try {
          const numericId = Math.abs(
            order.id
              .split('')
              .reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)
          ) % 100000;

          await LocalNotifications.schedule({
            notifications: [
              {
                id: numericId || Math.floor(Math.random() * 10000),
                title: notifTitle,
                body: notifBody,
                channelId: ORDER_ALERT_CHANNEL_ID,
                smallIcon: 'ic_launcher',
                iconColor: '#F59E0B',
                sound: 'smartrun_order_alert.wav',
                actionTypeId: ORDER_NOTIFICATION_ACTION_TYPE_ID,
                extra: {
                  orderId: order.id,
                },
              },
            ],
          });
        } catch (err) {
          console.warn('[LocalNotifications] Schedule error on Android:', err);
        }
      }

      // 4. Desktop & Mobile Web Browser System Notification
      if (settings.desktopNotifications) {
        await dispatchBrowserNotification(order, notifTitle, notifBody);
      }
    },
    [settings, dispatchBrowserNotification]
  );

  // Keep ref pointed at latest triggerNewOrderAlert for native push listeners
  useEffect(() => {
    triggerNewOrderAlertRef.current = triggerNewOrderAlert;
  }, [triggerNewOrderAlert]);

  // Ensure push token is always requested and registered once authenticated as admin
  useEffect(() => {
    if (!user || !isAdmin || !Capacitor.isNativePlatform()) return;
    const token = getRegisteredPushToken();
    if (token) {
      void syncPushToken(token);
    }
    PushNotifications.checkPermissions()
      .then((perm) => {
        if (perm.receive === 'granted') {
          return PushNotifications.register();
        }
      })
      .catch(() => {});
  }, [user?.id, isAdmin, syncPushToken]);

  // Sound / notification preview helper (does not touch the database)
  const testOrderNotification = () => {
    const bridge = getSmartRunAlertsBridge();
    if (typeof bridge?.playTestAlarm === 'function') {
      try {
        bridge.playTestAlarm(settings.overrideDndAndVolume, settings.volume);
      } catch (err) {
        console.warn('[SmartRunAlerts] playTestAlarm error:', err);
        enableAudioOnGesture();
        playSoundEffect(settings.soundType, settings.overrideDndAndVolume ? 1.0 : settings.volume);
      }
    } else {
      enableAudioOnGesture();
      playSoundEffect(settings.soundType, settings.overrideDndAndVolume ? 1.0 : settings.volume);
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        dispatchBrowserNotification(
          {
            id: 'preview',
            status: 'pending',
            recipient_name: 'SmartRun Alert Preview',
            total_amount: 0,
            city: '',
          } as Order,
          'SmartRun Alert Sound Preview',
          'Notifications and audio alerts are configured on this device.'
        );
      } else if (Notification.permission === 'default') {
        requestDesktopPermission();
      }
    }
  };

  // Initial fetch to populate known order IDs once authenticated as admin
  useEffect(() => {
    if (!user || !isAdmin) {
      knownOrderIdsRef.current.clear();
      isInitializedRef.current = false;
      return;
    }

    let isCancelled = false;
    isInitializedRef.current = false;

    const initOrders = async () => {
      try {
        const { data, error } = await supabase
          .from('orders')
          .select('id')
          .order('placed_at', { ascending: false })
          .limit(150);

        if (error) {
          console.warn('[NotificationContext] Initial orders query error:', error);
          return;
        }

        if (data && !isCancelled) {
          knownOrderIdsRef.current = new Set(data.map((o: any) => o.id).filter(Boolean));
        }
      } catch (e) {
        console.warn('Initial orders check for notification listener failed:', e);
      } finally {
        if (!isCancelled) {
          isInitializedRef.current = true;
          setLastSyncTime(new Date());
          // Force Realtime channel to reconnect with the authenticated admin JWT
          setReconnectNonce((n) => n + 1);
        }
      }
    };

    initOrders();

    return () => {
      isCancelled = true;
    };
  }, [user?.id, isAdmin]);

  // Listen for local order status changes (e.g. accepted, packed, cancelled, deleted)
  useEffect(() => {
    const handleStatusChanged = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (
        detail &&
        (detail.status === 'packing' ||
          detail.status === 'packed' ||
          detail.status === 'cancelled' ||
          detail.status === 'deleted' ||
          detail.status === 'shipped')
      ) {
        stopAllAlertAudio();
        setActiveAlert((curr) => (curr?.id === detail.orderId ? null : curr));
      }
    };

    window.addEventListener('order-status-changed', handleStatusChanged);
    window.addEventListener('order_status_updated', handleStatusChanged);
    return () => {
      window.removeEventListener('order-status-changed', handleStatusChanged);
      window.removeEventListener('order_status_updated', handleStatusChanged);
    };
  }, []);

  // Polling fallback to guarantee orders are detected even if WebSocket drops on Android
  useEffect(() => {
    if (!user || !isAdmin) return;

    const pollInterval = setInterval(async () => {
      if (!isInitializedRef.current || isPollingRef.current) return;
      isPollingRef.current = true;

      try {
        const { data, error } = await supabase
          .from('orders')
          .select('id, recipient_name, recipient_phone, city, total_amount, status, placed_at')
          .in('status', PENDING_STATUS_VARIANTS)
          .order('placed_at', { ascending: false })
          .limit(15);

        if (error) {
          console.warn('[Polling Fallback] Orders query error:', error.message || error);
          return;
        }
        if (!data) return;

        for (const o of data) {
          if (o?.id && !knownOrderIdsRef.current.has(o.id)) {
            knownOrderIdsRef.current.add(o.id);
            triggerNewOrderAlert(o as Order);
            break;
          }
        }
      } catch (err) {
        console.warn('[Polling Fallback] Check error:', err);
      } finally {
        isPollingRef.current = false;
      }
    }, 60000); // Check every 60 seconds in background

    return () => clearInterval(pollInterval);
  }, [user?.id, isAdmin, triggerNewOrderAlert]);

  // Supabase Realtime Subscription for incoming orders & order status changes
  useEffect(() => {
    if (!user || !isAdmin) {
      setRealtimeStatus('disconnected');
      return;
    }

    setRealtimeStatus('connecting');

    const channel = supabase
      .channel(`realtime_orders_notifications_${user.id}_${reconnectNonce}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders' },
        (payload) => {
          const newOrder = payload.new as Order;
          if (!newOrder || !newOrder.id) return;

          // De-duplicate: ignore if already processed
          if (knownOrderIdsRef.current.has(newOrder.id)) return;
          knownOrderIdsRef.current.add(newOrder.id);

          // Only trigger alert if initial load is done and order is pending
          if (isInitializedRef.current && isPendingStatus(newOrder.status)) {
            if (import.meta.env.DEV) {
              console.log('[Notification] New order received in realtime:', newOrder.id);
            }
            triggerNewOrderAlert(newOrder);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders' },
        (payload) => {
          setLastSyncTime(new Date());
          const updated = payload.new as Order;
          // If order is no longer pending (i.e. accepted or cancelled), stop alarm ring
          if (updated && !isPendingStatus(updated.status)) {
            stopAllAlertAudio();
            setActiveAlert((curr) => (curr?.id === updated.id ? null : curr));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'orders' },
        (payload) => {
          setLastSyncTime(new Date());
          stopAllAlertAudio();
          setActiveAlert((curr) => (curr?.id === payload.old?.id ? null : curr));
        }
      )
      .subscribe((status) => {
        if (import.meta.env.DEV) {
          console.log('[Supabase Realtime] Channel status:', status);
        }
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
          setLastSyncTime(new Date());
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('error');
        } else if (status === 'CLOSED') {
          setRealtimeStatus('disconnected');
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, isAdmin, reconnectNonce, triggerNewOrderAlert]);

  // Clean up sound on unmount
  useEffect(() => {
    return () => {
      stopAllAlertAudio();
    };
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        settings,
        updateSettings,
        isSettingsOpen,
        openSettings: () => setIsSettingsOpen(true),
        closeSettings: () => setIsSettingsOpen(false),
        playCurrentSound,
        previewSound,
        activeAlert,
        dismissAlert,
        testOrderNotification,
        requestDesktopPermission,
        desktopPermissionState,
        isAudioUnlocked,
        enableAudioOnGesture,
        newOrderCountSinceOpen,
        resetNewOrderCount,
        realtimeStatus,
        lastSyncTime,
        reconnectRealtime,
        dndOverrideStatus,
        refreshDndStatus,
        openDndSettings,
        openAlertChannelSettings,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};
