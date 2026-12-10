package com.ba.deckeditor;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ValueCallback;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * 断箭配卡台 · Android 壳
 * 只做三件事：起本地资源服务、把 WebView 指向它、处理返回键。
 */
public class MainActivity extends Activity {

    private static final int BG = 0xFF0D1216;

    private WebView web;
    private AssetServer server;
    private boolean pendingBack;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= 21) {
            getWindow().setStatusBarColor(BG);
            getWindow().setNavigationBarColor(BG);
        }

        // 调试期打开：电脑上 chrome://inspect 可以直接调这个 WebView
        if (Build.VERSION.SDK_INT >= 19) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG);

        web = new WebView(this);
        web.setBackgroundColor(BG);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        try {
            PackageInfo release = getPackageManager().getPackageInfo(getPackageName(), 0);
            s.setUserAgentString(s.getUserAgentString() + " BADeck/" + release.versionName);
            // Image URLs are stable across releases and may still be in WebView's HTTP cache.
            SharedPreferences cache = getSharedPreferences("ba_web_cache", MODE_PRIVATE);
            if (cache.getLong("apkUpdatedAt", -1L) != release.lastUpdateTime) {
                web.clearCache(true);
                cache.edit().putLong("apkUpdatedAt", release.lastUpdateTime).apply();
            }
        } catch (PackageManager.NameNotFoundException ignored) {
            web.clearCache(true);
        }
        if (Build.VERSION.SDK_INT >= 21) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }
        // 视图端口按设备宽度，页面里已经有 viewport meta，这里不再强制缩放
        s.setUseWideViewPort(false);
        s.setLoadWithOverviewMode(false);

        web.addJavascriptInterface(new DurableStorage(getApplicationContext()), "BAStorage");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isLocalAppUrl(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !isLocalAppUrl(Uri.parse(url));
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        root.addView(web);
        setContentView(root);

        try {
            server = new AssetServer(getAssets());
            server.start();
            web.loadUrl("http://127.0.0.1:" + server.getPort() + "/index.html");
        } catch (Exception e) {
            showError(root, e);
        }
    }

    private boolean isLocalAppUrl(Uri uri) {
        return server != null && uri != null
            && "http".equals(uri.getScheme())
            && "127.0.0.1".equals(uri.getHost())
            && uri.getPort() == server.getPort()
            && uri.getUserInfo() == null;
    }

    private void showError(FrameLayout root, Exception e) {
        TextView tv = new TextView(this);
        tv.setTextColor(Color.parseColor("#F3F1EB"));
        tv.setBackgroundColor(BG);
        tv.setPadding(48, 160, 48, 48);
        tv.setTextSize(14);
        tv.setText("本地资源服务启动失败\n\n" + e.getClass().getSimpleName() + ": " + e.getMessage());
        root.addView(tv);
    }

    @Override
    public void onBackPressed() {
        if (pendingBack) return;
        if (web == null) {
            super.onBackPressed();
            return;
        }
        pendingBack = true;
        // The page owns its sheets, dialogs and unsaved draft. WebView history
        // does not represent navigation in this single-page application.
        web.evaluateJavascript(
            "(function(){try{return !!(window.BA_NAV && window.BA_NAV.back());}catch(e){return false;}})()",
            new ValueCallback<String>() {
                @Override public void onReceiveValue(String handled) {
                    pendingBack = false;
                    if (!"true".equals(handled) && !isFinishing()) {
                        MainActivity.super.onBackPressed();
                    }
                }
            });
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        if (web != null) {
            web.loadUrl("about:blank");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
