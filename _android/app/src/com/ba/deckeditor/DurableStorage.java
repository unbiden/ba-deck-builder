package com.ba.deckeditor;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.nio.charset.StandardCharsets;
import java.util.Iterator;

/**
 * A synchronous snapshot of the app's ba_* string storage.
 *
 * WebView calls @JavascriptInterface methods on its bridge thread, so the
 * commit finishes before JavaScript receives true without doing disk I/O on
 * the Activity's UI thread. An empty object is a valid, durable tombstone.
 */
public final class DurableStorage {
    private static final String PREFERENCES = "ba_durable_storage";
    private static final String SNAPSHOT = "snapshot";
    private static final int MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;
    private static final Object LOCK = new Object();

    private final SharedPreferences preferences;

    public DurableStorage(Context context) {
        preferences = context.getApplicationContext()
            .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    @JavascriptInterface
    public String load() {
        synchronized (LOCK) {
            try {
                return preferences.getString(SNAPSHOT, null);
            } catch (Exception ignored) {
                return null;
            }
        }
    }

    @JavascriptInterface
    public boolean save(String snapshot) {
        try {
            if (snapshot == null || snapshot.length() > MAX_SNAPSHOT_BYTES
                    || snapshot.getBytes(StandardCharsets.UTF_8).length > MAX_SNAPSHOT_BYTES) {
                return false;
            }
            JSONTokener parser = new JSONTokener(snapshot);
            Object parsed = parser.nextValue();
            if (!(parsed instanceof JSONObject) || parser.nextClean() != 0) return false;
            JSONObject values = (JSONObject) parsed;
            Iterator<String> keys = values.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                if (!key.startsWith("ba_") || !(values.get(key) instanceof String)) return false;
            }
            // Canonical JSON keeps load() safe for JSON.parse even though the
            // platform JSONTokener accepts some nonstandard JSON syntax.
            String canonical = values.toString();
            if (canonical.getBytes(StandardCharsets.UTF_8).length > MAX_SNAPSHOT_BYTES) return false;
            synchronized (LOCK) {
                return preferences.edit().putString(SNAPSHOT, canonical).commit();
            }
        } catch (Exception ignored) {
            return false;
        }
    }
}
