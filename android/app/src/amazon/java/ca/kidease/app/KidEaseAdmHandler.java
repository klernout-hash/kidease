package ca.kidease.app;

import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.amazon.device.messaging.ADMMessageHandlerBase;
import com.amazon.device.messaging.ADMMessageHandlerJobBase;
import com.amazon.device.messaging.ADMMessageReceiver;
import java.util.HashMap;
import java.util.Map;

public class KidEaseAdmHandler extends ADMMessageHandlerJobBase {
    public static class Receiver extends ADMMessageReceiver {
        public Receiver() {
            super(Legacy.class);
            try {
                Class.forName("com.amazon.device.messaging.ADMMessageHandlerJobBase");
                registerJobServiceClass(KidEaseAdmHandler.class, 4221);
            } catch (ClassNotFoundException ignored) {
                // Older Fire OS uses the legacy service.
            }
        }
    }

    public static class Legacy extends ADMMessageHandlerBase {
        public Legacy() { super("KidEaseAdm"); }

        @Override protected void onMessage(Intent intent) { deliver(this, intent); }
        @Override protected void onRegistered(String id) { AmazonAdmPlugin.registrationFinished(id); }
        @Override protected void onUnregistered(String id) {}
        @Override protected void onRegistrationError(String error) { AmazonAdmPlugin.registrationFinished(""); }
    }

    @Override protected void onMessage(Context context, Intent intent) { deliver(context, intent); }
    @Override protected void onRegistered(Context context, String id) { AmazonAdmPlugin.registrationFinished(id); }
    @Override protected void onUnregistered(Context context, String id) {}
    @Override protected void onRegistrationError(Context context, String error) { AmazonAdmPlugin.registrationFinished(""); }

    @SuppressLint("MissingPermission") // NotificationManagerCompat checks the user's grant below.
    private static void deliver(Context context, Intent intent) {
        Bundle extras = intent.getExtras();
        if (extras == null) return;
        Map<String, String> data = new HashMap<>();
        for (String key : extras.keySet()) {
            Object value = extras.get(key);
            if (value instanceof String) data.put(key, (String) value);
        }
        if (IncomingCall.handle(context, data) || data.containsKey("type")) return;
        String title = data.get("title");
        String body = data.get("body");
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (title == null || body == null || !manager.areNotificationsEnabled()) return;

        String channel = "kidease_alerts";
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(
                channel, context.getString(R.string.app_name), NotificationManager.IMPORTANCE_DEFAULT
            ));
        }
        Intent launch = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE);
        manager.notify((int) System.nanoTime(), new NotificationCompat.Builder(context, channel)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build());
    }
}
