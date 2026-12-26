package iq.mrcar.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import android.content.Context;
import java.util.List;

/**
 * Tells the web pages whether this build carries Firebase (a google-services.json for its flavor). Registering
 * for push without Firebase crashes the app, so the pages only register when this says yes. Builds older
 * than this plugin don't have it at all, which the pages read as "no".
 */
@CapacitorPlugin(name = "PushSupport")
public class PushSupportPlugin extends Plugin {
    @PluginMethod
    public void check(PluginCall call) {
        boolean ok;
        try {
            // Firebase comes in through the push plugin (not on this module's compile path), so it is looked up by name.
            Class<?> app = Class.forName("com.google.firebase.FirebaseApp");
            List<?> apps = (List<?>) app.getMethod("getApps", Context.class).invoke(null, getContext());
            ok = apps != null && !apps.isEmpty();
        } catch (Throwable t) { ok = false; }
        JSObject r = new JSObject();
        r.put("firebase", ok);
        call.resolve(r);
    }
}
