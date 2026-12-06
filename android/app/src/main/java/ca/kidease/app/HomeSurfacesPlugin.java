package ca.kidease.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.app.PendingIntent;
import android.content.Intent;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;

@CapacitorPlugin(name = "HomeSurfaces")
public class HomeSurfacesPlugin extends Plugin {
    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("kidease.homeWidget", Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void syncHomeSurfaces(PluginCall call) {
        Context context = getContext();
        getActivity().runOnUiThread(() -> {
            JSONObject snapshot = call.getObject("snapshot");
            JSONObject card = call.getObject("card");
            preferences(context).edit()
                .putString("snapshot", snapshot == null ? "{}" : snapshot.toString())
                .putString("tour", card == null ? "{}" : card.toString())
                .putString("locale", call.getString("locale", "en"))
                .apply();
            KidEaseHomeWidget.refresh(context);
            TourDayReceiver.refresh(context);
            call.resolve();
        });
    }

    static JSONObject data(Context context, String key) {
        try {
            return new JSONObject(preferences(context).getString(key, "{}"));
        } catch (org.json.JSONException invalid) {
            return new JSONObject();
        }
    }

    static boolean french(Context context) {
        return "fr".equals(preferences(context).getString("locale", Locale.getDefault().getLanguage()));
    }

    static long time(String iso) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        format.setLenient(false);
        try {
            return format.parse(iso).getTime();
        } catch (ParseException invalid) {
            return 0;
        }
    }

    static PendingIntent link(Context context, int code, String path) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.kidease.ca" + path), context, MainActivity.class);
        return PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
