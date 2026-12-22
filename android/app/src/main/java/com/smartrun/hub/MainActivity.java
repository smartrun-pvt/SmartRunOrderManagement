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
import android.os.CancellationSignal;
import android.provider.Settings;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.GetCredentialUnsupportedException;
import androidx.credentials.exceptions.NoCredentialException;
import com.getcapacitor.BridgeActivity;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallState;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    public static final String LEGACY_CHANNEL_ID = "smartrun_order_alerts";
    public static final String HIGH_PRIORITY_CHANNEL_ID = "smartrun_order_alerts_v2";

    private volatile int lastTopInsetDp = 0;

    // Google Play In-App Updates (Flexible flow)
    private AppUpdateManager appUpdateManager;
    private AppUpdateInfo pendingUpdateInfo;
    private boolean updatePromptShownThisSession = false;

    // Native Google Sign-In (Android Credential Manager)
    private CredentialManager credentialManager;
    private CancellationSignal googleAuthCancelSignal;

    private final ActivityResultLauncher<IntentSenderRequest> appUpdateLauncher =
        registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            if (result.getResultCode() != RESULT_OK) {
                dispatchUpdateEvent("smartrun-play-update-dismiss", "{}");
            }
        });

    private final InstallStateUpdatedListener installStateUpdatedListener = (InstallState state) -> {
        int status = state.installStatus();
        if (status == InstallStatus.DOWNLOADING) {
            long downloaded = state.bytesDownloaded();
            long total = state.totalBytesToDownload();
            int pct = (total > 0) ? (int) Math.min(100, Math.round((downloaded * 100.0) / total)) : 0;
            dispatchUpdateEvent("smartrun-play-update-downloading", "{\"progress\":" + pct + "}");
        } else if (status == InstallStatus.DOWNLOADED) {
            dispatchUpdateEvent("smartrun-play-update-downloaded", "{}");
        } else if (status == InstallStatus.INSTALLING) {
            dispatchUpdateEvent("smartrun-play-update-installing", "{}");
        } else if (status == InstallStatus.FAILED || status == InstallStatus.CANCELED) {
            dispatchUpdateEvent("smartrun-play-update-dismiss", "{}");
        }
    };

    private boolean isTrustedWebViewOrigin() {
        try {
            if (this.bridge == null || this.bridge.getWebView() == null) {
                return false;
            }
            String currentUrl = this.bridge.getWebView().getUrl();
            if (currentUrl == null || currentUrl.isEmpty()) {
                return false;
            }
            Uri uri = Uri.parse(currentUrl);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) {
                return false;
            }
            return "https".equalsIgnoreCase(scheme)
                && ("localhost".equalsIgnoreCase(host) || "order.smartrun.in".equalsIgnoreCase(host));
        } catch (Exception ignored) {
            return false;
        }
    }

    private final class AppUpdateJsBridge {
        @JavascriptInterface
        public void startUpdate() {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                startFlexibleUpdate();
            });
        }

        @JavascriptInterface
        public void completeUpdate() {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                try {
                    if (appUpdateManager != null) {
                        dispatchUpdateEvent("smartrun-play-update-installing", "{}");
                        appUpdateManager.completeUpdate();
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void openPlayStore() {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                try {
                    Intent marketIntent = new Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("market://details?id=" + getPackageName())
                    );
                    marketIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(marketIntent);
                } catch (Exception e) {
                    try {
                        Intent webIntent = new Intent(
                            Intent.ACTION_VIEW,
                            Uri.parse("https://play.google.com/store/apps/details?id=" + getPackageName())
                        );
                        startActivity(webIntent);
                    } catch (Exception ignored) {
                    }
                }
            });
        }
    }

    private final class GoogleAuthJsBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            return resolveDefaultWebClientId() != null;
        }

        @JavascriptInterface
        public void signIn(final String hashedNonce) {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                startNativeGoogleSignIn(hashedNonce);
            });
        }

        @JavascriptInterface
        public void signOut() {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                clearNativeGoogleCredentialState();
            });
        }
    }

    private final class AlertJsBridge {
        @JavascriptInterface
        public String getStatus() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("isSupported", true);
                obj.put("dndAccessGranted", OrderAlertAudioPlayer.isDndAccessGranted(MainActivity.this));
                obj.put("overrideEnabled", OrderAlertAudioPlayer.isOverrideEnabled(MainActivity.this));
                obj.put("alarmVolumePercent", OrderAlertAudioPlayer.getAlarmVolumePercent(MainActivity.this));
            } catch (JSONException ignored) {
            }
            return obj.toString();
        }

        @JavascriptInterface
        public void setOverrideEnabled(final boolean enabled) {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                OrderAlertAudioPlayer.setOverrideEnabled(MainActivity.this, enabled);
                dispatchAlertStatusChanged();
            });
        }

        @JavascriptInterface
        public void openDndSettings() {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                        return;
                    }
                } catch (Exception ignored) {
                }
                openAppNotificationSettingsFallback();
            });
        }

        @JavascriptInterface
        public void openChannelSettings() {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        Intent intent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
                        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                        intent.putExtra(Settings.EXTRA_CHANNEL_ID, HIGH_PRIORITY_CHANNEL_ID);
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                        return;
                    }
                } catch (Exception ignored) {
                }
                openAppNotificationSettingsFallback();
            });
        }

        @JavascriptInterface
        public void startAlarm(final boolean forceMaxVolume, final float volume) {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                OrderAlertAudioPlayer.startAlarm(MainActivity.this, forceMaxVolume, volume);
            });
        }

        @JavascriptInterface
        public void playTestAlarm(final boolean forceMaxVolume, final float volume) {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                OrderAlertAudioPlayer.playTestAlarm(MainActivity.this, forceMaxVolume, volume);
            });
        }

        @JavascriptInterface
        public void stopAlarm() {
            runOnUiThread(() -> {
                if (!isTrustedWebViewOrigin()) return;
                OrderAlertAudioPlayer.stopAlarm();
            });
        }
    }

    private void openAppNotificationSettingsFallback() {
        try {
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            } else {
                intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    private void dispatchAlertStatusChanged() {
        try {
            JSONObject obj = new JSONObject();
            obj.put("isSupported", true);
            obj.put("dndAccessGranted", OrderAlertAudioPlayer.isDndAccessGranted(this));
            obj.put("overrideEnabled", OrderAlertAudioPlayer.isOverrideEnabled(this));
            obj.put("alarmVolumePercent", OrderAlertAudioPlayer.getAlarmVolumePercent(this));
            dispatchUpdateEvent("smartrun-alert-status-changed", obj.toString());
        } catch (JSONException ignored) {
        }
    }

    private String resolveDefaultWebClientId() {
        try {
            int resId = getResources().getIdentifier("default_web_client_id", "string", getPackageName());
            if (resId == 0) return null;
            String value = getString(resId);
            if (value == null || value.trim().isEmpty()) return null;
            return value.trim();
        } catch (Exception ignored) {
            return null;
        }
    }

    private void startNativeGoogleSignIn(final String hashedNonce) {
        final String serverClientId = resolveDefaultWebClientId();
        if (serverClientId == null) {
            dispatchGoogleAuthEvent("fallback", null, "Native Google Sign-In is not configured.");
            return;
        }

        if (hashedNonce == null || !hashedNonce.matches("[0-9a-f]{64}")) {
            dispatchGoogleAuthEvent("error", null, "Invalid sign-in nonce. Please try again.");
            return;
        }

        try {
            if (credentialManager == null) {
                credentialManager = CredentialManager.create(this);
            }

            // Cancel any previous in-flight credential request
            if (googleAuthCancelSignal != null && !googleAuthCancelSignal.isCanceled()) {
                googleAuthCancelSignal.cancel();
            }
            googleAuthCancelSignal = new CancellationSignal();

            GetGoogleIdOption googleIdOption = new GetGoogleIdOption.Builder()
                .setServerClientId(serverClientId)
                .setFilterByAuthorizedAccounts(false)
                .setAutoSelectEnabled(false)
                .setNonce(hashedNonce)
                .build();

            GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(googleIdOption)
                .build();

            credentialManager.getCredentialAsync(
                this,
                request,
                googleAuthCancelSignal,
                ContextCompat.getMainExecutor(this),
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(@NonNull GetCredentialResponse response) {
                        googleAuthCancelSignal = null;
                        handleNativeGoogleCredential(response);
                    }

                    @Override
                    public void onError(@NonNull GetCredentialException e) {
                        googleAuthCancelSignal = null;
                        if (e instanceof GetCredentialCancellationException) {
                            dispatchGoogleAuthEvent("cancelled", null, null);
                            return;
                        }
                        if (
                            e instanceof NoCredentialException
                            || e instanceof GetCredentialUnsupportedException
                            || e instanceof GetCredentialProviderConfigurationException
                        ) {
                            dispatchGoogleAuthEvent("fallback", null, e.getMessage());
                            return;
                        }
                        String msg = e.getMessage() != null ? e.getMessage() : "Google sign-in failed.";
                        // Play Services SHA-1 / developer errors: fall back smoothly to Chrome Custom Tab
                        if (msg.contains("10:") || msg.contains("DEVELOPER_ERROR") || msg.contains("No credentials")) {
                            dispatchGoogleAuthEvent("fallback", null, msg);
                            return;
                        }
                        dispatchGoogleAuthEvent("error", null, msg);
                    }
                }
            );
        } catch (Throwable t) {
            googleAuthCancelSignal = null;
            dispatchGoogleAuthEvent("fallback", null, t.getMessage());
        }
    }

    private void handleNativeGoogleCredential(@NonNull GetCredentialResponse response) {
        try {
            Credential credential = response.getCredential();
            if (credential instanceof CustomCredential) {
                CustomCredential customCredential = (CustomCredential) credential;
                if (GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(customCredential.getType())) {
                    GoogleIdTokenCredential googleCredential =
                        GoogleIdTokenCredential.createFrom(customCredential.getData());
                    String idToken = googleCredential.getIdToken();
                    if (idToken != null && !idToken.trim().isEmpty()) {
                        dispatchGoogleAuthEvent("success", idToken, null);
                        return;
                    }
                }
            }
            dispatchGoogleAuthEvent("error", null, "Unable to read Google account token.");
        } catch (Throwable t) {
            if (t instanceof GoogleIdTokenParsingException) {
                dispatchGoogleAuthEvent("error", null, "Failed to parse Google sign-in token.");
                return;
            }
            dispatchGoogleAuthEvent("error", null, t.getMessage() != null ? t.getMessage() : "Google sign-in failed.");
        }
    }

    private void clearNativeGoogleCredentialState() {
        try {
            if (credentialManager == null) {
                credentialManager = CredentialManager.create(this);
            }
            credentialManager.clearCredentialStateAsync(
                new ClearCredentialStateRequest(),
                null,
                ContextCompat.getMainExecutor(this),
                new CredentialManagerCallback<Void, ClearCredentialException>() {
                    @Override
                    public void onResult(Void unused) {
                    }

                    @Override
                    public void onError(@NonNull ClearCredentialException e) {
                    }
                }
            );
        } catch (Throwable ignored) {
        }
    }

    private void dispatchGoogleAuthEvent(final String status, final String idToken, final String error) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("status", status != null ? status : "error");
            if (idToken != null) {
                payload.put("idToken", idToken);
            }
            if (error != null) {
                String safeError = error.replaceAll("[\\u0000-\\u001F\\u007F]+", " ").trim();
                if (safeError.length() > 200) {
                    safeError = safeError.substring(0, 200);
                }
                payload.put("error", safeError);
            }
            dispatchUpdateEvent("smartrun-google-auth-result", payload.toString());
        } catch (JSONException ignored) {
        }
    }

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

        // 1. Configure WebView to allow immediate audio playback, avoid cold-start white flash,
        //    and expose the Play In-App Update bridge.
        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                WebView webView = this.bridge.getWebView();
                webView.setBackgroundColor(Color.parseColor("#0B3423"));
                WebSettings settings = webView.getSettings();
                settings.setMediaPlaybackRequiresUserGesture(false);
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                    settings.setAllowFileAccessFromFileURLs(false);
                    settings.setAllowUniversalAccessFromFileURLs(false);
                }
                webView.addJavascriptInterface(new AppUpdateJsBridge(), "SmartRunAppUpdate");
                webView.addJavascriptInterface(new GoogleAuthJsBridge(), "SmartRunGoogleAuth");
                webView.addJavascriptInterface(new AlertJsBridge(), "SmartRunAlerts");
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

        // 5. Check Google Play for app updates (Flexible in-app update flow)
        initPlayInAppUpdates();
    }

    private void initPlayInAppUpdates() {
        try {
            appUpdateManager = AppUpdateManagerFactory.create(this);
            appUpdateManager.registerListener(installStateUpdatedListener);
            checkForPlayUpdate();
        } catch (Throwable ignored) {
            // Silently skip on devices without Google Play Store
        }
    }

    private void checkForPlayUpdate() {
        if (appUpdateManager == null) return;
        try {
            appUpdateManager.getAppUpdateInfo().addOnSuccessListener(appUpdateInfo -> {
                if (appUpdateInfo.installStatus() == InstallStatus.DOWNLOADED) {
                    dispatchUpdateEvent("smartrun-play-update-downloaded", "{}");
                    return;
                }

                boolean isUpdateAvailable =
                    appUpdateInfo.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
                    && appUpdateInfo.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE);

                if (isUpdateAvailable && !updatePromptShownThisSession) {
                    updatePromptShownThisSession = true;
                    pendingUpdateInfo = appUpdateInfo;
                    startFlexibleUpdate();
                }
            }).addOnFailureListener(e -> {
                // Non-Play-Store or offline installs fail quietly
            });
        } catch (Throwable ignored) {
        }
    }

    private void startFlexibleUpdate() {
        if (appUpdateManager == null || pendingUpdateInfo == null) return;
        try {
            appUpdateManager.startUpdateFlowForResult(
                pendingUpdateInfo,
                appUpdateLauncher,
                AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build()
            );
        } catch (Exception ignored) {
        }
    }

    private void dispatchUpdateEvent(final String eventName, final String jsonDetail) {
        if (eventName == null || !eventName.matches("[a-z0-9-]+")) {
            return;
        }
        final String safeDetail = (jsonDetail != null ? jsonDetail : "{}")
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029");
        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().post(() -> {
                    try {
                        String js =
                            "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: " + safeDetail + " }));";
                        bridge.getWebView().evaluateJavascript(js, null);
                    } catch (Exception ignored) {
                    }
                });
            }
        } catch (Exception ignored) {
        }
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

        final String rawAction = intent.getStringExtra("orderAction");
        final boolean isAcceptAction = "accept".equalsIgnoreCase(rawAction != null ? rawAction.trim() : "");
        final int notificationId = intent.getIntExtra("notificationId", -1);

        // Immediately silence ringing alarm and clear matching system notification
        OrderAlertAudioPlayer.stopAlarm();
        if (notificationId >= 0) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.cancel(notificationId);
                }
            } catch (Exception ignored) {
            }
        }

        // Consume extras so rotation or resume never replays the action
        intent.removeExtra("orderId");
        intent.removeExtra("order_id");
        intent.removeExtra("orderAction");
        intent.removeExtra("notificationId");

        final String targetPath = "/orders/" + safeOrderId + (isAcceptAction ? "?action=accept" : "");

        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().postDelayed(() -> {
                    try {
                        String js = "window.location.assign('" + targetPath + "');";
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
        dispatchAlertStatusChanged();
        // Re-check if a flexible update finished downloading while app was in background
        try {
            if (appUpdateManager != null) {
                appUpdateManager.getAppUpdateInfo().addOnSuccessListener(appUpdateInfo -> {
                    if (appUpdateInfo.installStatus() == InstallStatus.DOWNLOADED) {
                        dispatchUpdateEvent("smartrun-play-update-downloaded", "{}");
                    }
                });
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onDestroy() {
        try {
            OrderAlertAudioPlayer.stopAlarm();
            if (googleAuthCancelSignal != null && !googleAuthCancelSignal.isCanceled()) {
                googleAuthCancelSignal.cancel();
                googleAuthCancelSignal = null;
            }
            if (appUpdateManager != null) {
                appUpdateManager.unregisterListener(installStateUpdatedListener);
            }
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }

    private void applyEdgeToEdgeInsets() {
        final View rootView = findViewById(android.R.id.content);
        if (rootView == null) return;

        ViewCompat.setOnApplyWindowInsetsListener(rootView, (view, windowInsets) -> {
            Insets systemInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            int bottomInset = Math.max(systemInsets.bottom, imeInsets.bottom);

            view.setPadding(systemInsets.left, 0, systemInsets.right, bottomInset);

            float density = getResources().getDisplayMetrics().density;
            int topInsetDp = density > 0 ? Math.round(systemInsets.top / density) : 0;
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
            CharSequence name = "SmartRun: Order Management Alerts";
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
