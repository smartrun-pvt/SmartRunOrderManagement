package com.smartrun.hub;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import com.capacitorjs.plugins.pushnotifications.PushNotificationsPlugin;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.List;
import java.util.Map;

/**
 * Single owner of com.google.firebase.MESSAGING_EVENT for SmartRun: Order Management.
 * - Forwards token refreshes and foreground messages to Capacitor PushNotificationsPlugin.
 * - Wakes the device and rings loudly with res/raw/smartrun_order_alert.wav even when
 *   the app is backgrounded or completely closed (requires high-priority FCM data payloads).
 */
public class SmartRunFirebaseMessagingService extends FirebaseMessagingService {

    private static final String TAG = "SmartRunFCM";
    public static final String LEGACY_CHANNEL_ID = "smartrun_order_alerts";
    public static final String CHANNEL_ID = "smartrun_order_alerts_v2";

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        Log.d(TAG, "New FCM Device Registration Token received");
        try {
            PushNotificationsPlugin.onNewToken(token);
        } catch (Throwable t) {
            Log.w(TAG, "Failed forwarding FCM token to Capacitor plugin", t);
        }
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        Log.d(TAG, "FCM message received from: " + remoteMessage.getFrom());

        // Forward to Capacitor JS listeners when the WebView is running
        boolean foregroundHandled = false;
        boolean inForeground = isAppInForeground();
        try {
            PushNotificationsPlugin.sendRemoteMessage(remoteMessage);
            foregroundHandled = inForeground;
        } catch (Throwable t) {
            Log.w(TAG, "Failed forwarding FCM message to Capacitor plugin", t);
        }

        Map<String, String> data = remoteMessage.getData();
        String title = "New Order Received!";
        String body = "An incoming order is waiting for fulfillment. Tap to open and pack.";
        String orderId = null;

        if (data != null && !data.isEmpty()) {
            if (data.containsKey("title") && data.get("title") != null) title = data.get("title");
            if (data.containsKey("body") && data.get("body") != null) body = data.get("body");
            if (data.containsKey("order_id") && data.get("order_id") != null) orderId = data.get("order_id");
            if (data.containsKey("orderId") && data.get("orderId") != null) orderId = data.get("orderId");
        }

        if (remoteMessage.getNotification() != null) {
            if (remoteMessage.getNotification().getTitle() != null) {
                title = remoteMessage.getNotification().getTitle();
            }
            if (remoteMessage.getNotification().getBody() != null) {
                body = remoteMessage.getNotification().getBody();
            }
        }

        // When the app is actively open, NotificationContext already handles the continuous
        // ringing alarm, popup banner, and heads-up alert without duplicating system banners.
        if (foregroundHandled && orderId != null && !orderId.trim().isEmpty()) {
            return;
        }

        // Briefly wake CPU when backgrounded or closed so the ringing alert fires promptly
        PowerManager.WakeLock wakeLock = null;
        if (!inForeground) {
            try {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SmartRun:OrderAlertWakeLock");
                    wakeLock.acquire(5000L);
                }
            } catch (Exception e) {
                Log.w(TAG, "WakeLock acquisition skipped", e);
            }
        }

        try {
            showIncomingOrderNotification(title, body, orderId);
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try {
                    wakeLock.release();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private boolean isAppInForeground() {
        try {
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) return false;
            List<ActivityManager.RunningAppProcessInfo> processes = am.getRunningAppProcesses();
            if (processes == null) return false;
            String pkg = getPackageName();
            for (ActivityManager.RunningAppProcessInfo info : processes) {
                if (info.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
                        && pkg.equals(info.processName)) {
                    return true;
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    private void showIncomingOrderNotification(String title, String body, String orderId) {
        NotificationManager notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (notificationManager == null) return;

        Uri soundUri = Uri.parse(
                ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + getPackageName() + "/" + R.raw.smartrun_order_alert
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                notificationManager.deleteNotificationChannel(LEGACY_CHANNEL_ID);
            } catch (Exception ignored) {
            }

            if (notificationManager.getNotificationChannel(CHANNEL_ID) == null) {
                AudioAttributes audioAttributes = new AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .build();

                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "SmartRun: Order Management Alerts",
                        NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Loud ringing popup alerts for incoming warehouse orders");
                channel.enableLights(true);
                channel.enableVibration(true);
                channel.setVibrationPattern(new long[]{0, 600, 250, 600, 250, 800});
                channel.setSound(soundUri, audioAttributes);
                channel.setShowBadge(true);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                channel.setBypassDnd(true);

                notificationManager.createNotificationChannel(channel);
            }
        }

        String safeTitle = (title != null ? title : "New Order Received!").replaceAll("[\\u0000-\\u001F\\u007F]+", " ").trim();
        String safeBody = (body != null ? body : "An incoming order is waiting for fulfillment.").replaceAll("[\\u0000-\\u001F\\u007F]+", " ").trim();
        if (safeTitle.length() > 120) safeTitle = safeTitle.substring(0, 120);
        if (safeBody.length() > 240) safeBody = safeBody.substring(0, 240);

        String validOrderId = null;
        if (orderId != null) {
            String trimmedOrderId = orderId.trim();
            if (trimmedOrderId.matches("[A-Za-z0-9_-]{1,64}")) {
                validOrderId = trimmedOrderId;
            }
        }

        int baseId = (validOrderId != null)
                ? (Math.abs(validOrderId.hashCode() % 100000))
                : (int) (System.currentTimeMillis() % 100000);
        int notificationId = Math.max(1, baseId);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);

        Intent intent = new Intent(this, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (validOrderId != null) {
            intent.putExtra("orderId", validOrderId);
            intent.putExtra("orderAction", "view");
            intent.putExtra("notificationId", notificationId);
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(this, notificationId, intent, flags);

        Intent deleteIntent = new Intent(this, OrderAlertActionReceiver.class);
        deleteIntent.setAction(OrderAlertActionReceiver.ACTION_SILENCE_ALARM);
        deleteIntent.putExtra("notificationId", notificationId);
        PendingIntent deletePendingIntent = PendingIntent.getBroadcast(
                this,
                notificationId + 300000,
                deleteIntent,
                flags
        );

        NotificationCompat.Builder notificationBuilder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
                .setAutoCancel(true)
                .setSound(soundUri)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setDefaults(NotificationCompat.DEFAULT_LIGHTS | NotificationCompat.DEFAULT_VIBRATE)
                .setContentIntent(pendingIntent)
                .setDeleteIntent(deletePendingIntent)
                .setVibrate(new long[]{0, 600, 250, 600, 250, 800});

        if (validOrderId != null) {
            Intent acceptIntent = new Intent(this, MainActivity.class);
            acceptIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            acceptIntent.putExtra("orderId", validOrderId);
            acceptIntent.putExtra("orderAction", "accept");
            acceptIntent.putExtra("notificationId", notificationId);
            PendingIntent acceptPendingIntent = PendingIntent.getActivity(
                    this,
                    notificationId + 100000,
                    acceptIntent,
                    flags
            );

            Intent viewIntent = new Intent(this, MainActivity.class);
            viewIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            viewIntent.putExtra("orderId", validOrderId);
            viewIntent.putExtra("orderAction", "view");
            viewIntent.putExtra("notificationId", notificationId);
            PendingIntent viewPendingIntent = PendingIntent.getActivity(
                    this,
                    notificationId + 200000,
                    viewIntent,
                    flags
            );

            notificationBuilder.addAction(0, "Accept", acceptPendingIntent);
            notificationBuilder.addAction(0, "View Details", viewPendingIntent);
        }

        notificationManager.notify(notificationId, notificationBuilder.build());

        // Override DND / lowered phone volume with ALARM stream loop when enabled
        if (OrderAlertAudioPlayer.isOverrideEnabled(this)) {
            OrderAlertAudioPlayer.startAlarm(this, true, 1.0f);
        }
    }
}
