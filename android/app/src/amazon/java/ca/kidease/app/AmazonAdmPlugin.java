package ca.kidease.app;

import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.reflect.Method;

/**
 * Amazon Device Messaging registration. Lives ONLY in the amazon source set, so
 * Play, Samsung, and Huawei builds never contain it (CI dex scan enforces this).
 * The ADM SDK is provided by Fire OS at runtime (amazon-device-messaging is a
 * stub jar, never bundled), so we call it by reflection. Off unless the web side
 * asks, and the web side only asks when FEATURE_AMAZON_ADM is on.
 */
@CapacitorPlugin(name = "KidEaseAdm")
public class AmazonAdmPlugin extends Plugin {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static PluginCall pending;

    static void registrationFinished(String id) {
        MAIN.post(() -> {
            PluginCall call = pending;
            pending = null;
            if (call == null) return;
            if (id == null || id.isEmpty()) call.reject("adm-registration-failed");
            else resolveToken(call, id);
        });
    }

    private static void resolveToken(PluginCall call, String id) {
        JSObject out = new JSObject();
        out.put("registrationId", id);
        call.resolve(out);
    }

    @PluginMethod
    public void register(PluginCall call) {
        if (!"amazon".equals(BuildConfig.STORE) || !"Amazon".equalsIgnoreCase(Build.MANUFACTURER)) {
            call.reject("not-amazon-device");
            return;
        }
        MAIN.post(() -> registerOnMain(call));
    }

    private void registerOnMain(PluginCall call) {
        try {
            ComponentName receiver = new ComponentName(getContext(), "ca.kidease.app.KidEaseAdmHandler$Receiver");
            getContext().getPackageManager().getReceiverInfo(receiver, 0);
            try (java.io.InputStream ignored = getContext().getAssets().open("api_key.txt")) {
                // The signed Amazon build has its own key.
            }
            Class<?> admClass = Class.forName("com.amazon.device.messaging.ADM");
            Object adm = admClass.getConstructor(android.content.Context.class).newInstance(getContext());
            Method supported = admClass.getMethod("isSupported");
            if (!(Boolean) supported.invoke(adm)) {
                call.reject("adm-unsupported");
                return;
            }
            String id = (String) admClass.getMethod("getRegistrationId").invoke(adm);
            if (id == null || id.isEmpty()) {
                if (pending != null) {
                    call.reject("adm-registration-in-progress");
                    return;
                }
                pending = call;
                admClass.getMethod("startRegister").invoke(adm);
                MAIN.postDelayed(() -> {
                    if (pending != call) return;
                    pending = null;
                    call.reject("adm-registration-timeout");
                }, 15000);
                return;
            }
            resolveToken(call, id);
        } catch (ClassNotFoundException | PackageManager.NameNotFoundException e) {
            call.reject("adm-missing");
        } catch (Exception e) {
            if (pending == call) pending = null;
            call.reject("adm-failed");
        }
    }
}
