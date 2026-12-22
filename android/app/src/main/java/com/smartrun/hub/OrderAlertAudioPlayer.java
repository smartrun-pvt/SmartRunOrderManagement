package com.smartrun.hub;

import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

/**
 * Plays loud incoming-order alarm audio using Android's ALARM stream (USAGE_ALARM),
 * bypassing media/ringer mute where allowed by the OS.
 *
 * When override is enabled and permitted, it temporarily boosts STREAM_ALARM to
 * maximum volume and restores the user's previous volume once stopped.
 */
public final class OrderAlertAudioPlayer {

    private static final String TAG = "SmartRunAlarmAudio";
    public static final String PREFS_NAME = "smartrun_alert_prefs";
    public static final String KEY_OVERRIDE_DND_VOLUME = "override_dnd_volume";
    private static final long MAX_LOOP_DURATION_MS = 60_000L;

    private static final Object LOCK = new Object();
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());

    private static MediaPlayer mediaPlayer;
    private static AudioFocusRequest audioFocusRequest;
    private static AudioManager audioManager;
    private static Integer savedAlarmVolume = null;
    private static Runnable autoStopRunnable;

    private OrderAlertAudioPlayer() {
    }

    public static boolean isOverrideEnabled(Context context) {
        if (context == null) return true;
        try {
            SharedPreferences prefs = context.getApplicationContext()
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            return prefs.getBoolean(KEY_OVERRIDE_DND_VOLUME, true);
        } catch (Exception ignored) {
            return true;
        }
    }

    public static void setOverrideEnabled(Context context, boolean enabled) {
        if (context == null) return;
        try {
            SharedPreferences prefs = context.getApplicationContext()
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putBoolean(KEY_OVERRIDE_DND_VOLUME, enabled).apply();
        } catch (Exception e) {
            Log.w(TAG, "Failed saving override preference", e);
        }
    }

    public static boolean isDndAccessGranted(Context context) {
        if (context == null) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            NotificationManager nm = (NotificationManager) context.getApplicationContext()
                .getSystemService(Context.NOTIFICATION_SERVICE);
            return nm != null && nm.isNotificationPolicyAccessGranted();
        } catch (Exception ignored) {
            return false;
        }
    }

    public static int getAlarmVolumePercent(Context context) {
        if (context == null) return 0;
        try {
            AudioManager am = (AudioManager) context.getApplicationContext()
                .getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return 0;
            int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
            int cur = am.getStreamVolume(AudioManager.STREAM_ALARM);
            if (max <= 0) return 0;
            return Math.min(100, Math.max(0, Math.round((cur * 100f) / max)));
        } catch (Exception ignored) {
            return 0;
        }
    }

    public static void startAlarm(Context context, boolean forceMaxVolume, float volume) {
        playInternal(context, forceMaxVolume, volume, true);
    }

    public static void playTestAlarm(Context context, boolean forceMaxVolume, float volume) {
        playInternal(context, forceMaxVolume, volume, false);
    }

    private static void playInternal(
        final Context rawContext,
        final boolean forceMaxVolume,
        final float rawVolume,
        final boolean looping
    ) {
        if (rawContext == null) return;
        final Context context = rawContext.getApplicationContext();
        final float safeVolume = Math.max(0.1f, Math.min(1.0f, Float.isFinite(rawVolume) ? rawVolume : 1.0f));

        synchronized (LOCK) {
            stopInternalLocked(false);

            try {
                audioManager = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
                if (audioManager != null && forceMaxVolume) {
                    int maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                    int currentVolume = audioManager.getStreamVolume(AudioManager.STREAM_ALARM);
                    if (savedAlarmVolume == null && currentVolume < maxVolume) {
                        savedAlarmVolume = currentVolume;
                    }
                    try {
                        audioManager.setStreamVolume(AudioManager.STREAM_ALARM, maxVolume, 0);
                    } catch (SecurityException se) {
                        Log.w(TAG, "OS blocked alarm volume boost (grant DND access in Settings)", se);
                    } catch (Exception e) {
                        Log.w(TAG, "Unable to boost alarm stream volume", e);
                    }
                }

                AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();

                requestAlarmFocusLocked(audioAttributes);

                Uri soundUri = Uri.parse(
                    "android.resource://" + context.getPackageName() + "/" + R.raw.smartrun_order_alert
                );

                MediaPlayer player = new MediaPlayer();
                player.setAudioAttributes(audioAttributes);
                player.setDataSource(context, soundUri);
                player.setLooping(looping);
                final float effectiveVol = forceMaxVolume ? 1.0f : safeVolume;
                player.setVolume(effectiveVol, effectiveVol);
                player.setOnErrorListener((mp, what, extra) -> {
                    Log.w(TAG, "MediaPlayer error what=" + what + " extra=" + extra);
                    stopAlarm();
                    return true;
                });
                if (!looping) {
                    player.setOnCompletionListener(mp -> stopAlarm());
                }
                player.prepare();
                player.start();
                mediaPlayer = player;

                autoStopRunnable = OrderAlertAudioPlayer::stopAlarm;
                MAIN_HANDLER.postDelayed(autoStopRunnable, looping ? MAX_LOOP_DURATION_MS : 10_000L);
            } catch (Throwable t) {
                Log.w(TAG, "Failed starting native alarm audio", t);
                stopInternalLocked(true);
            }
        }
    }

    public static void stopAlarm() {
        synchronized (LOCK) {
            stopInternalLocked(true);
        }
    }

    private static void requestAlarmFocusLocked(AudioAttributes audioAttributes) {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(audioAttributes)
                    .setOnAudioFocusChangeListener(focusChange -> {
                        // Keep ringing for incoming order alerts until stopped or timeout
                    })
                    .build();
                audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                audioManager.requestAudioFocus(
                    null,
                    AudioManager.STREAM_ALARM,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                );
            }
        } catch (Exception e) {
            Log.w(TAG, "Audio focus request skipped", e);
        }
    }

    private static void stopInternalLocked(boolean restoreVolume) {
        if (autoStopRunnable != null) {
            MAIN_HANDLER.removeCallbacks(autoStopRunnable);
            autoStopRunnable = null;
        }

        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.stop();
                }
            } catch (Exception ignored) {
            }
            try {
                mediaPlayer.reset();
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }

        if (audioManager != null) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                    audioManager.abandonAudioFocusRequest(audioFocusRequest);
                }
            } catch (Exception ignored) {
            }
            audioFocusRequest = null;

            if (restoreVolume && savedAlarmVolume != null) {
                try {
                    audioManager.setStreamVolume(AudioManager.STREAM_ALARM, savedAlarmVolume, 0);
                } catch (Exception ignored) {
                }
                savedAlarmVolume = null;
            }
        }
    }
}
