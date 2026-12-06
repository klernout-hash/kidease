package ca.kidease.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONObject;
import java.util.Calendar;
import java.util.Date;
import java.util.Collections;
import java.util.TimeZone;

public class TourDayReceiver extends BroadcastReceiver {
    private static final int ID = 711;
    private static final String CHANNEL = "tours_local";

    @Override
    public void onReceive(Context context, Intent intent) {
        refresh(context);
    }

    static void refresh(Context context) {
        JSONObject tour = HomeSurfacesPlugin.data(context, "tour");
        long start = HomeSurfacesPlugin.time(tour.optString("startAt"));
        long end = HomeSurfacesPlugin.time(tour.optString("endAt"));
        long now = System.currentTimeMillis();
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent alarm = PendingIntent.getBroadcast(context, ID, new Intent(context, TourDayReceiver.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(alarm);
        if (start <= 0 || end <= start || end <= now || !NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            notifications.cancel(ID);
            return;
        }

        Calendar morning = Calendar.getInstance(TimeZone.getTimeZone(tour.optString("timeZone")));
        morning.setTimeInMillis(start);
        morning.set(Calendar.HOUR_OF_DAY, 8);
        morning.set(Calendar.MINUTE, 0);
        morning.set(Calendar.SECOND, 0);
        morning.set(Calendar.MILLISECOND, 0);
        long showAt = Math.min(start, morning.getTimeInMillis());
        if (now < showAt) {
            notifications.cancel(ID);
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, showAt, alarm);
            return;
        }

        boolean fr = HomeSurfacesPlugin.french(context);
        String title = fr ? "Visite aujourd’hui" : "Tour today";
        if (Build.VERSION.SDK_INT >= 26) {
            notifications.createNotificationChannel(new NotificationChannel(CHANNEL,
                fr ? "Visites" : "Tours", NotificationManager.IMPORTANCE_DEFAULT));
        }
        java.text.DateFormat time = android.text.format.DateFormat.getTimeFormat(context);
        time.setTimeZone(morning.getTimeZone());
        String centre = tour.optString("centreName");
        String directions = tour.optString("directionsPath", "/parent?tab=tours");
        String message = tour.optString("messagePath", "/inbox");
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_my_calendar)
            .setContentTitle(title)
            .setContentText(time.format(new Date(start)) + (centre.isEmpty() ? "" : " · " + centre))
            .setContentIntent(HomeSurfacesPlugin.link(context, 712, "/parent?tab=tours"))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_my_calendar).setContentTitle(title).build())
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setTimeoutAfter(end - now)
            .addAction(android.R.drawable.ic_menu_directions, fr ? "Itinéraire" : "Directions",
                HomeSurfacesPlugin.link(context, 713, directions))
            .addAction(android.R.drawable.ic_dialog_email, "Message", HomeSurfacesPlugin.link(context, 714, message));
        if (Build.VERSION.SDK_INT >= 36) {
            int duration = (int) Math.max(1, (end - showAt) / 60_000);
            int elapsed = (int) Math.max(0, (now - showAt) / 60_000);
            builder.setStyle(new NotificationCompat.ProgressStyle()
                .setProgressSegments(Collections.singletonList(new NotificationCompat.ProgressStyle.Segment(duration)))
                .setProgress(Math.min(duration, elapsed)))
                .setRequestPromotedOngoing(true);
        }
        try {
            notifications.notify(ID, builder.build());
            alarms.setAndAllowWhileIdle(AlarmManager.RTC, end, alarm);
        } catch (SecurityException revoked) {
            // Permission can be revoked between the check and posting.
        }
    }
}
