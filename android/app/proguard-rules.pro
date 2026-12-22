# R8 / ProGuard rules for SmartRun: Order Management (Capacitor 8 + Firebase Messaging)
# Keeps only reflection/bridge entrypoints so R8 can aggressively optimize and obfuscate DEX code.

# Preserve stack trace line numbers while hiding local source filenames
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Preserve runtime annotations and generic signatures needed by Capacitor/JSON serialization
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# App entrypoints referenced by AndroidManifest.xml
-keep public class com.smartrun.hub.MainActivity { *; }
-keep public class com.smartrun.hub.SmartRunFirebaseMessagingService { *; }
-keep public class com.smartrun.hub.OrderAlertActionReceiver { *; }
-keep public class com.smartrun.hub.OrderAlertAudioPlayer { *; }

# Keep WebView JavaScript bridge methods exposed to the web app
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Capacitor plugins and plugin method annotations accessed via reflection
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod public *;
    @com.getcapacitor.annotation.PermissionCallback *;
    @com.getcapacitor.annotation.ActivityCallback *;
}
-keep public class * extends com.getcapacitor.Plugin {
    public <init>();
}
-keepclassmembers class * extends com.getcapacitor.BridgeActivity { *; }

# Keep custom Notification/Push classes used dynamically by Capacitor plugins
-keep class * extends com.getcapacitor.PluginResult { *; }
-keepclassmembers class com.capacitorjs.plugins.pushnotifications.PushNotificationsPlugin {
    public static void onNewToken(java.lang.String);
    public static void sendRemoteMessage(com.google.firebase.messaging.RemoteMessage);
}

# Keep Google Play In-App Updates API classes
-keep class com.google.android.play.core.appupdate.** { *; }
-keep class com.google.android.play.core.install.** { *; }

# Keep Android Credential Manager and Google ID Sign-In classes
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }

