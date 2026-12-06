package ca.kidease.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "KidEaseStore", permissions = {
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class StorePlugin extends Plugin {
    @PluginMethod
    public void notificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && call.getBoolean("request", false)
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationPermissionResult");
            return;
        }
        notificationPermissionResult(call);
    }

    @PermissionCallback
    private void notificationPermissionResult(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", Build.VERSION.SDK_INT < 33
            || getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(result);
    }

    @PluginMethod
    public void openStore(PluginCall call) {
        String url = call.getString("url", "");
        boolean samsung = "samsung".equals(BuildConfig.STORE)
            && "samsungapps://ProductDetail/ca.kidease.app".equals(url);
        boolean amazon = "amazon".equals(BuildConfig.STORE)
            && "amzn://apps/android?p=ca.kidease.app".equals(url);
        boolean huawei = "huawei".equals(BuildConfig.STORE)
            && "appmarket://details?id=ca.kidease.app".equals(url);
        if (!samsung && !amazon && !huawei) {
            call.reject("Unsupported store link");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.setPackage(samsung ? "com.sec.android.app.samsungapps" : huawei ? "com.huawei.appmarket" : "com.amazon.venezia");
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException | SecurityException ignored) {
            call.reject("Store app unavailable");
        }
    }
}
