package co.strbx.crm;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import com.google.firebase.messaging.FirebaseMessaging;

public final class MainActivity extends Activity {
    private static final String CRM_HOST = "crm.strbx.com.co";
    private static final String INBOX_URL = "https://crm.strbx.com.co/inbox";
    private static final String OPEN_INBOX_ACTION = "co.strbx.crm.OPEN_INBOX";
    private static final String STATE_WEBVIEW = "crm-webview-state";

    private WebView webView;
    private ValueCallback<Uri[]> fileChooserCallback;
    private boolean permissionDialogShowing;
    private boolean tokenRequestRunning;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(15, 23, 42));
        getWindow().setNavigationBarColor(Color.rgb(15, 23, 42));

        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(webView);
        configureWebView();

        if (openedFromNotification()) {
            webView.loadUrl(INBOX_URL);
        } else if (savedInstanceState != null && savedInstanceState.getBundle(STATE_WEBVIEW) != null) {
            Bundle webViewState = savedInstanceState.getBundle(STATE_WEBVIEW);
            if (webView.restoreState(webViewState) == null || isLoginPage(webView.getUrl())) {
                webView.loadUrl(INBOX_URL);
            }
        } else {
            webView.loadUrl(INBOX_URL);
        }
    }

    private boolean openedFromNotification() {
        return getIntent() != null && OPEN_INBOX_ACTION.equals(getIntent().getAction());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (OPEN_INBOX_ACTION.equals(intent.getAction()) && webView != null) {
            webView.loadUrl(INBOX_URL);
        }
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (isCrmOrigin(request.getUrl())) {
                    return false;
                }
                if (!request.isForMainFrame()) {
                    return true;
                }
                return routeNavigation(request.getUrl());
            }

            @Override
            public void onReceivedSslError(
                    WebView view,
                    android.webkit.SslErrorHandler handler,
                    android.net.http.SslError error) {
                handler.cancel();
            }

            @Override
            public void onReceivedError(
                    WebView view,
                    WebResourceRequest request,
                    WebResourceError error) {
                if (request.isForMainFrame()) {
                    Toast.makeText(MainActivity.this,
                            "No se pudo cargar Strbx CRM. Revisa tu conexión e inténtalo de nuevo.",
                            Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                syncNotificationsForAuthenticatedPage(url);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (fileChooserCallback != null) {
                    fileChooserCallback.onReceiveValue(null);
                }
                fileChooserCallback = callback;

                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (ActivityNotFoundException exception) {
                    fileChooserCallback = null;
                    callback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this,
                            "No se encontró un selector de archivos en este dispositivo.",
                            Toast.LENGTH_LONG).show();
                    return false;
                }
            }
        });

        webView.setDownloadListener(createDownloadListener());
    }

    private static final int FILE_CHOOSER_REQUEST = 1301;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 1402;
    private static final long NOTIFICATION_PROMPT_INTERVAL_MS = 24L * 60 * 60 * 1000;

    private void syncNotificationsForAuthenticatedPage(String url) {
        if (!BuildConfig.FIREBASE_CONFIGURED) return;
        Uri uri = Uri.parse(url);
        if (!isCrmOrigin(uri) || "/login".equals(uri.getPath())) return;
        CrmMessagingService.createChannels(this);

        boolean runtimePermissionMissing = Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED;
        if (runtimePermissionMissing || !notificationAlertsEnabled()) {
            showNotificationPermissionDialog(false);
            return;
        }
        registerPushToken();
    }

    private boolean notificationAlertsEnabled() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = manager.getNotificationChannel(CrmMessagingService.MESSAGE_CHANNEL);
            return channel != null && channel.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT;
        }
        return true;
    }

    private void showNotificationPermissionDialog(boolean force) {
        if (permissionDialogShowing) return;
        android.content.SharedPreferences preferences = getPreferences(MODE_PRIVATE);
        boolean runtimePermissionMissing = Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED;
        boolean alreadyAsked = preferences.getBoolean("notification-permission-asked", false)
                || !runtimePermissionMissing;
        long lastPromptAt = preferences.getLong("notification-permission-prompted-at", 0L);
        if (!force && lastPromptAt > 0
                && System.currentTimeMillis() - lastPromptAt < NOTIFICATION_PROMPT_INTERVAL_MS) return;

        permissionDialogShowing = true;
        AlertDialog.Builder dialog = new AlertDialog.Builder(this)
                .setOnCancelListener(ignored -> {
                    saveNotificationPromptTime(preferences);
                    permissionDialogShowing = false;
                });
        if (alreadyAsked) {
            dialog.setTitle("Notificaciones desactivadas")
                    .setMessage("Para recibir avisos con la app cerrada, activa las notificaciones de Strbx CRM en los ajustes de Android.")
                    .setNegativeButton("Ahora no", (ignored, which) -> {
                        saveNotificationPromptTime(preferences);
                        permissionDialogShowing = false;
                    })
                    .setPositiveButton("Abrir ajustes", (ignored, which) -> {
                        saveNotificationPromptTime(preferences);
                        permissionDialogShowing = false;
                        openNotificationSettings();
                    });
        } else {
            dialog.setTitle("Activar notificaciones")
                    .setMessage("Recibe avisos cuando llegue un mensaje nuevo o se envíe un recordatorio, incluso con Strbx CRM en segundo plano.")
                    .setNegativeButton("Ahora no", (ignored, which) -> {
                        preferences.edit().putBoolean("notification-permission-asked", true).apply();
                        saveNotificationPromptTime(preferences);
                        permissionDialogShowing = false;
                    })
                    .setPositiveButton("Continuar", (ignored, which) -> {
                        preferences.edit().putBoolean("notification-permission-asked", true).apply();
                        saveNotificationPromptTime(preferences);
                        permissionDialogShowing = false;
                        requestPermissions(
                                new String[]{android.Manifest.permission.POST_NOTIFICATIONS},
                                NOTIFICATION_PERMISSION_REQUEST);
                    });
        }
        dialog.show();
    }

    private static void saveNotificationPromptTime(android.content.SharedPreferences preferences) {
        preferences.edit()
                .putLong("notification-permission-prompted-at", System.currentTimeMillis())
                .apply();
    }

    private void openNotificationSettings() {
        Intent intent;
        if (Build.VERSION.SDK_INT >= 26) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName()));
        }
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException exception) {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName())));
        }
    }

    private void registerPushToken() {
        if (!BuildConfig.FIREBASE_CONFIGURED || tokenRequestRunning) return;
        tokenRequestRunning = true;
        try {
            if (!CrmApplication.initializeFirebase(this)) {
                tokenRequestRunning = false;
                return;
            }
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                tokenRequestRunning = false;
                if (task.isSuccessful()) PushRegistration.sync(task.getResult());
            });
        } catch (RuntimeException exception) {
            tokenRequestRunning = false;
        }
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == NOTIFICATION_PERMISSION_REQUEST
                && grantResults.length > 0) {
            if (grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                registerPushToken();
            } else {
                showNotificationPermissionDialog(true);
            }
        }
    }

    private boolean routeNavigation(Uri uri) {
        String scheme = uri.getScheme();
        if (isCrmOrigin(uri)) {
            return false;
        }

        if ("https".equalsIgnoreCase(scheme)) {
            openExternal(uri);
            return true;
        }

        if ("tel".equalsIgnoreCase(scheme)
                || "mailto".equalsIgnoreCase(scheme)
                || "whatsapp".equalsIgnoreCase(scheme)) {
            openExternal(uri);
            return true;
        }

        if ("http".equalsIgnoreCase(scheme)) {
            Toast.makeText(this, "Se bloqueó un enlace sin conexión segura.", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private boolean isCrmOrigin(Uri uri) {
        return "https".equalsIgnoreCase(uri.getScheme())
                && CRM_HOST.equalsIgnoreCase(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443)
                && uri.getUserInfo() == null;
    }

    private boolean isLoginPage(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return isCrmOrigin(uri) && "/login".equals(uri.getPath());
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, "No hay una aplicación disponible para abrir este enlace.",
                    Toast.LENGTH_SHORT).show();
        }
    }

    private DownloadListener createDownloadListener() {
        return (url, userAgent, contentDisposition, mimeType, contentLength) -> {
            Uri uri = Uri.parse(url);
            if (!isCrmOrigin(uri)) {
                Toast.makeText(this, "Solo se permiten descargas desde Strbx CRM.",
                        Toast.LENGTH_SHORT).show();
                return;
            }

            DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (manager == null) {
                Toast.makeText(this, "No está disponible el gestor de descargas.",
                        Toast.LENGTH_LONG).show();
                return;
            }

            DownloadManager.Request request = new DownloadManager.Request(uri);
            String fileName = android.webkit.URLUtil.guessFileName(url, contentDisposition, mimeType);
            request.setTitle(fileName);
            request.setDescription("Descarga de Strbx CRM");
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS,
                    fileName);
            request.addRequestHeader("User-Agent", userAgent);

            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null && !cookie.isEmpty()) {
                request.addRequestHeader("Cookie", cookie);
            }
            if (mimeType != null && !mimeType.isEmpty()) {
                request.setMimeType(mimeType);
            }

            manager.enqueue(request);
            Toast.makeText(this, "Descarga iniciada. Revisa Notificaciones o Descargas.",
                    Toast.LENGTH_SHORT).show();
        };
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && fileChooserCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            fileChooserCallback.onReceiveValue(results);
            fileChooserCallback = null;
        }
    }

    @Override
    protected void onPause() {
        // Confirma en disco las cookies HttpOnly de Better Auth antes de que
        // Android suspenda o recupere el proceso de la app.
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null && webView.getUrl() != null) {
            syncNotificationsForAuthenticatedPage(webView.getUrl());
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        Bundle webViewState = new Bundle();
        webView.saveState(webViewState);
        outState.putBundle(STATE_WEBVIEW, webViewState);
        super.onSaveInstanceState(outState);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(null);
            fileChooserCallback = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
