package app.focusforest;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Shows the bundled web app from a private https address, so storage belongs to a stable, secure origin. */
public class MainActivity extends Activity {
  static final String HOST = "appassets.androidplatform.net", HOME = "https://" + HOST + "/index.html";
  static final int SAVE = 1, PICK = 2;
  WebView web;
  FrameLayout root;
  String pending;
  ValueCallback<Uri[]> picker;
  int top, bottom;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
    root = new FrameLayout(this);
    root.setBackgroundColor(0xFF08150F);
    setContentView(root);
    root.setOnApplyWindowInsetsListener((v, in) -> {
      int keyboard = 0, left, right;
      if (Build.VERSION.SDK_INT >= 30) {
        android.graphics.Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
        top = b.top; bottom = b.bottom; left = b.left; right = b.right;
        keyboard = in.getInsets(WindowInsets.Type.ime()).bottom;
      } else { top = in.getSystemWindowInsetTop(); bottom = in.getSystemWindowInsetBottom(); left = in.getSystemWindowInsetLeft(); right = in.getSystemWindowInsetRight(); }
      v.setPadding(left, 0, right, keyboard);
      if (keyboard > 0) bottom = 0;
      insets();
      return in;
    });
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    open();
  }

  void open() {
    web = new WebView(this);
    web.setBackgroundColor(Color.TRANSPARENT);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    web.setVerticalScrollBarEnabled(false);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    web.addJavascriptInterface(new Shell(), "Shell");
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (picker != null) picker.onReceiveValue(null);
        picker = cb;
        try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK); return true; }
        catch (ActivityNotFoundException e) { picker = null; return false; }
      }
    });
    root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    web.loadUrl(HOME);
  }

  void insets() {
    if (web == null) return;
    float d = getResources().getDisplayMetrics().density;
    web.evaluateJavascript("document.documentElement.style.setProperty('--inset-top','" + Math.round(top / d) + "px');document.documentElement.style.setProperty('--inset-bottom','" + Math.round(bottom / d) + "px')", null);
  }
  void back() { web.evaluateJavascript("!!(window.__back&&window.__back())", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
  @Override public void onBackPressed() { back(); }
  @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }
  @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
  @Override protected void onDestroy() { if (web != null) { root.removeView(web); web.destroy(); web = null; } super.onDestroy(); }

  class Client extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (!HOST.equals(u.getHost())) return null;
      String p = u.getPath() == null || "/".equals(u.getPath()) ? "/index.html" : u.getPath();
      try { return new WebResourceResponse(type(p), p.endsWith(".woff") || p.endsWith(".png") ? null : "utf-8", getAssets().open("www" + p)); }
      catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Collections.emptyMap(), null); }
    }
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      if (HOST.equals(r.getUrl().getHost())) return false;
      if ("https".equals(r.getUrl().getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { /* no browser */ }
      return true;
    }
    @Override public void onPageFinished(WebView v, String url) { insets(); }
    @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { // low memory: start the page again, the timer is stored
      if (v != web) return true;
      root.removeView(web); web.destroy(); open();
      return true;
    }
  }
  static String type(String p) { return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".woff") ? "font/woff" : p.endsWith(".png") ? "image/png" : p.endsWith(".webmanifest") ? "application/manifest+json" : "text/plain"; }

  /** Called from the web app as window.Shell. Only bundled pages are ever loaded, so no other site can reach it. */
  class Shell {
    @JavascriptInterface public void alarm(String id, double at, String title, String text) { Alarms.set(MainActivity.this, id, (long) at, title, text); }
    @JavascriptInterface public void cancel(String id) { Alarms.cancel(MainActivity.this, id); }
    @JavascriptInterface public void running(double base, String title) { if (notify_()) Alarms.running(MainActivity.this, (long) base, title); }
    @JavascriptInterface public void idle() { getSystemService(NotificationManager.class).cancel(Alarms.RUN_ID); }
    @JavascriptInterface public boolean canNotify() { return notify_(); }
    @JavascriptInterface public void askNotify() {
      runOnUiThread(() -> {
        boolean asked = getSharedPreferences("shell", MODE_PRIVATE).getBoolean("asked", false);
        if (Build.VERSION.SDK_INT >= 33 && (!asked || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
          getSharedPreferences("shell", MODE_PRIVATE).edit().putBoolean("asked", true).apply();
          requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 3);
        } else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
      });
    }
    @JavascriptInterface public void save(String name, String text) {
      runOnUiThread(() -> {
        pending = text;
        try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE); } catch (ActivityNotFoundException e) { pending = null; }
      });
    }
    @JavascriptInterface public void buzz(double ms) { getSystemService(Vibrator.class).vibrate(VibrationEffect.createOneShot(Math.max(1, Math.min(200, (long) ms)), VibrationEffect.DEFAULT_AMPLITUDE)); }
  }
  boolean notify_() { return getSystemService(NotificationManager.class).areNotificationsEnabled(); }

  @Override protected void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (code == PICK && picker != null) { picker.onReceiveValue(uri == null ? null : new Uri[] { uri }); picker = null; }
    if (code == SAVE && pending != null) {
      if (uri != null) try (OutputStream o = getContentResolver().openOutputStream(uri, "wt")) { o.write(pending.getBytes(StandardCharsets.UTF_8)); } catch (IOException | RuntimeException e) { android.widget.Toast.makeText(this, "The backup could not be saved there.", android.widget.Toast.LENGTH_LONG).show(); }
      pending = null;
    }
  }
}
