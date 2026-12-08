package iq.mrcar.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Arrays;
import java.util.List;

/**
 * The app loads the mrcar server inside the WebView (any host is allowed, because the server address is
 * entered at first launch). Navigation, maps and chat links must still open their own apps, so this
 * plugin sends those hosts to the system instead of the WebView.
 */
@CapacitorPlugin(name = "ExternalLinks")
public class ExternalLinksPlugin extends Plugin {

    private static final List<String> EXTERNAL_HOSTS = Arrays.asList(
        "google.com", "maps.google.com", "maps.app.goo.gl", "goo.gl",
        "waze.com", "ul.waze.com",
        "wa.me", "api.whatsapp.com", "whatsapp.com",
        "play.google.com", "t.me", "facebook.com", "instagram.com", "tiktok.com"
    );

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        String scheme = url.getScheme();
        if (scheme == null) return null;
        if (!"http".equals(scheme) && !"https".equals(scheme)) return null; // tel:, geo:, intent: are already handed to the system
        String host = url.getHost() == null ? "" : url.getHost().toLowerCase();
        if (host.startsWith("www.")) host = host.substring(4);
        if (!EXTERNAL_HOSTS.contains(host)) return null; // stay in the app (server pages, payment gateways)
        // google.com is external only for Maps links
        if ("google.com".equals(host) && (url.getPath() == null || !url.getPath().startsWith("/maps"))) return null;
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, url);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (ActivityNotFoundException e) {
            return null;
        }
        return true;
    }
}
