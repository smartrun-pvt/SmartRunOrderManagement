package com.smartrun.hub;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Stops the looping native alarm sound when an incoming order notification
 * is swiped away or silenced by the user.
 */
public class OrderAlertActionReceiver extends BroadcastReceiver {

    public static final String ACTION_SILENCE_ALARM = "com.smartrun.hub.ACTION_SILENCE_ALARM";

    @Override
    public void onReceive(Context context, Intent intent) {
        OrderAlertAudioPlayer.stopAlarm();
        if (context == null || intent == null) return;

        if (ACTION_SILENCE_ALARM.equals(intent.getAction())) {
            int notificationId = intent.getIntExtra("notificationId", -1);
            if (notificationId >= 0) {
                try {
                    NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                    if (nm != null) {
                        nm.cancel(notificationId);
                    }
                } catch (Exception ignored) {
                }
            }
        }
    }
}
