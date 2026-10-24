package co.strbx.crm;

import android.webkit.CookieManager;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

final class PushRegistration {
    private static final String REGISTRATION_URL = "https://crm.strbx.com.co/api/notifications/devices";

    private PushRegistration() {}

    static void sync(String token) {
        if (token == null || token.isEmpty()) return;
        String cookie = CookieManager.getInstance().getCookie("https://crm.strbx.com.co/");
        if (cookie == null || cookie.isEmpty()) return;

        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(REGISTRATION_URL).openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(10_000);
                connection.setReadTimeout(10_000);
                connection.setInstanceFollowRedirects(false);
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("Accept", "application/json");
                connection.setRequestProperty("Cookie", cookie);
                connection.setRequestProperty("Origin", "https://crm.strbx.com.co");
                byte[] body = new JSONObject().put("token", token).toString()
                        .getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(body.length);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(body);
                }
                connection.getResponseCode();
            } catch (Exception ignored) {
                // Reintenta al abrir de nuevo la app; no se registra el token ni la cookie.
            } finally {
                if (connection != null) connection.disconnect();
            }
        }, "crm-push-registration").start();
    }
}
