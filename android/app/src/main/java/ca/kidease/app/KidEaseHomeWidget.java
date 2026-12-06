package ca.kidease.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;
import java.util.Date;

public class KidEaseHomeWidget extends AppWidgetProvider {
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        update(context, manager, manager.getAppWidgetIds(new ComponentName(context, KidEaseHomeWidget.class)));
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        update(context, manager, ids);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        update(context, manager, new int[] { id });
    }

    private static void update(Context context, AppWidgetManager manager, int[] ids) {
        JSONObject data = HomeSurfacesPlugin.data(context, "snapshot");
        boolean fr = HomeSurfacesPlugin.french(context);
        JSONObject tour = data.optJSONObject("nextTour");
        long start = tour == null ? 0 : HomeSurfacesPlugin.time(tour.optString("startAt"));
        boolean upcoming = start > System.currentTimeMillis() && !tour.optString("centreName").isEmpty();
        int saved = data.optInt("savedCentres");
        int spots = data.optInt("openSpotAlerts");
        for (int id : ids) {
            int width = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
            RemoteViews views = new RemoteViews(context.getPackageName(),
                width >= 300 ? R.layout.kidease_home_widget_wide : R.layout.kidease_home_widget);
            line(views, R.id.widget_search, !upcoming && saved <= 0 && spots <= 0
                ? (fr ? "Chercher un service de garde agréé" : "Search licensed childcare") : null);
            line(views, R.id.widget_tour, upcoming
                ? android.text.format.DateFormat.getMediumDateFormat(context).format(new Date(start)) + " · " +
                  android.text.format.DateFormat.getTimeFormat(context).format(new Date(start)) + "\n" + tour.optString("centreName")
                : null);
            line(views, R.id.widget_saved, saved > 0 ? (fr ? "Garderies enregistrées · " : "Saved centres · ") + saved : null);
            line(views, R.id.widget_spots, spots > 0 ? (fr ? "Alertes de places · " : "Open-spot alerts · ") + spots : null);
            views.setOnClickPendingIntent(R.id.widget_root, HomeSurfacesPlugin.link(context, 710,
                upcoming ? "/parent?tab=tours" : (fr ? "/fr/search" : "/search")));
            manager.updateAppWidget(id, views);
        }
    }

    private static void line(RemoteViews views, int id, String text) {
        views.setTextViewText(id, text == null ? "" : text);
        views.setViewVisibility(id, text == null ? View.GONE : View.VISIBLE);
    }
}
