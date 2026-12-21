package com.smartrun.hub;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    public static final String LEGACY_CHANNEL_ID = "smartrun_order_alerts";
    public static final String HIGH_PRIORITY_CHANNEL_ID = "smartrun_order_alerts_v2";

    private volatile int lastTopInsetDp = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Install AndroidX SplashScreen for an instant, seamless handoff to the
        // single animated loading-bar splash screen inside the WebView.
        SplashScreen.installSplashScreen(this);

        // Enable backward-compatible edge-to-edge display (API 24 through Android 15/16+)
        // with light system bar styling (dark icons on light app surfaces)
        EdgeToEdge.enable(
            this,
            SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        );

        super.onCreate(savedInstanceState);

        // 1. Configure WebView to allow immediate audio playback without requiring gesture
        //    and match initial dark green canvas so there is no white flash on cold start.
        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                WebView webView = this.bridge.getWebView();
                webView.setBackgroundColor(Color.parseColor("#0B3423"));
                WebSettings settings = webView.getSettings();
                settings.setMediaPlaybackRequiresUserGesture(false);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }

        // 2. Handle edge-to-edge system bar & display cutout insets safely across all Android versions
        applyEdgeToEdgeInsets();

        // 3. Create high priority alarm notification channel with custom loud bell sound
        createNotificationChannel();

        // 4. Route cold-start notification tap directly to the order detail page
        handleOrderNotificationIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleOrderNotificationIntent(intent);
    }

    private void handleOrderNotificationIntent(Intent intent) {
        if (intent == null) return;
        String rawOrderId = intent.getStringExtra("orderId");
        if (rawOrderId == null || rawOrderId.trim().isEmpty()) {
            rawOrderId = intent.getStringExtra("order_id");
        }
        if (rawOrderId == null || rawOrderId.trim().isEmpty()) return;

        final String safeOrderId = rawOrderId.trim();
        if (!safeOrderId.matches("[A-Za-z0-9_-]{1,64}")) return;

        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().postDelayed(() -> {
                    try {
                        String js = "window.location.assign('/orders/" + safeOrderId + "');";
                        bridge.getWebView().evaluateJavascript(js, null);
                    } catch (Exception ignored) {
                    }
                }, 400);
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (lastTopInsetDp > 0) {
            pushStatusBarInsetToWebView(lastTopInsetDp);
        }
    }

    private void applyEdgeToEdgeInsets() {
        final View rootView = findViewById(android.R.id.content);
        if (rootView == null) return;

        ViewCompat.setOnApplyWindowInsetsListener(rootView, (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );

            view.setPadding(insets.left, 0, insets.right, insets.bottom);

            float density = getResources().getDisplayMetrics().density;
            int topInsetDp = density > 0 ? Math.round(insets.top / density) : 0;
            lastTopInsetDp = topInsetDp;
            pushStatusBarInsetToWebView(topInsetDp);

            return windowInsets;
        });

        ViewCompat.requestApplyInsets(rootView);
    }

    private void pushStatusBarInsetToWebView(final int topInsetDp) {
        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().post(() -> {
                    try {
                        String js =
                            "document.documentElement.style.setProperty('--android-status-bar-gap', '" +
                            topInsetDp +
                            "px');" +
                            "document.documentElement.classList.add('is-android-app');";
                        bridge.getWebView().evaluateJavascript(js, null);
                    } catch (Exception ignored) {
                    }
                });
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            CharSequence name = "SmartRun Order Alerts";
            String description = "Loud ringing popup alerts for incoming warehouse orders";
            int importance = NotificationManager.IMPORTANCE_HIGH;

            NotificationManager notificationManager = getSystemService(NotificationManager.class);
            if (notificationManager != null) {
                // Remove legacy v1 channel once instead of deleting the active v2 channel on every launch
                try {
                    notificationManager.deleteNotificationChannel(LEGACY_CHANNEL_ID);
                } catch (Exception ignored) {
                }

                if (notificationManager.getNotificationChannel(HIGH_PRIORITY_CHANNEL_ID) == null) {
                    Uri soundUri = Uri.parse(
                        ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + getPackageName() + "/" + R.raw.smartrun_order_alert
                    );
                    AudioAttributes audioAttributes = new AudioAttributes.Builder()
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .build();

                    NotificationChannel channel = new NotificationChannel(HIGH_PRIORITY_CHANNEL_ID, name, importance);
                    channel.setDescription(description);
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
        }
    }
}
