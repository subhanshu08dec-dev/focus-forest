package app.focusforest;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInstaller;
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
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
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
    FloatService.onAction = () -> { if (web != null) web.evaluateJavascript("window.__timer&&window.__timer()", null); };
    android.view.Display.Mode best = null; // ask for the screen's fastest mode at its current size
    android.view.Display.Mode now = getWindowManager().getDefaultDisplay().getMode();
    for (android.view.Display.Mode m : getWindowManager().getDefaultDisplay().getSupportedModes()) if (m.getPhysicalWidth() == now.getPhysicalWidth() && (best == null || m.getRefreshRate() > best.getRefreshRate())) best = m;
    if (best != null) { android.view.WindowManager.LayoutParams a = getWindow().getAttributes(); a.preferredDisplayModeId = best.getModeId(); getWindow().setAttributes(a); }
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
  @Override protected void onStart() { super.onStart(); FloatService.visible(this, true); }
  @Override protected void onStop() { super.onStop(); FloatService.visible(this, false); }
  @Override protected void onDestroy() { FloatService.onAction = null; if (web != null) { root.removeView(web); web.destroy(); web = null; } super.onDestroy(); }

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

  /* ---- updates from this project's GitHub releases ---- */
  static final String INSTALL = "app.focusforest.INSTALL", FROM = "https://github.com/subhanshu08dec-dev/focus-forest/releases/download/";
  volatile boolean loading;
  void tell(String what, String detail) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.__update&&window.__update(" + org.json.JSONObject.quote(what) + "," + org.json.JSONObject.quote(detail) + ")", null); }); }
  void fetchUpdate(String address) {
    PackageInstaller pi = getPackageManager().getPackageInstaller();
    int id = -1;
    try {
      HttpURLConnection c = null;
      URL url = new URL(address);
      for (int hop = 0; hop < 6; hop++) { // GitHub forwards downloads to its file server
        if (!"https".equals(url.getProtocol())) throw new IOException("address");
        c = (HttpURLConnection) url.openConnection();
        c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setRequestProperty("User-Agent", "FocusForest");
        int code = c.getResponseCode();
        if (code < 300 || code > 399) break;
        url = new URL(url, c.getHeaderField("Location")); c.disconnect();
      }
      if (c.getResponseCode() != 200) throw new IOException("status " + c.getResponseCode());
      long size = c.getContentLengthLong(), done = 0;
      PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
      p.setAppPackageName(getPackageName()); // only an update of this app, with the same signing key, can pass
      id = pi.createSession(p);
      try (PackageInstaller.Session s = pi.openSession(id)) {
        try (InputStream in = c.getInputStream(); OutputStream out = s.openWrite("app", 0, size)) {
          byte[] b = new byte[65536]; int last = -1;
          for (int n; (n = in.read(b)) > 0; ) { out.write(b, 0, n); done += n; int pct = size > 0 ? (int) (done * 100 / size) : 0; if (pct != last) { last = pct; tell("pct", String.valueOf(pct)); } }
          if (size > 0 && done != size) throw new IOException("incomplete");
          s.fsync(out);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        s.commit(PendingIntent.getActivity(this, id, new Intent(this, MainActivity.class).setAction(INSTALL), flags).getIntentSender());
      }
      tell("ready", "");
    } catch (IOException | RuntimeException e) { if (id >= 0) try { pi.abandonSession(id); } catch (RuntimeException x) { /* already gone */ } tell("error", "The download failed. Check your connection and try again."); }
    finally { loading = false; }
  }
  @Override protected void onNewIntent(Intent in) {
    super.onNewIntent(in);
    if (!INSTALL.equals(in.getAction())) return;
    int status = in.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent ask = in.getParcelableExtra(Intent.EXTRA_INTENT); if (ask != null) startActivity(ask); }
    else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) tell("error", "The update was cancelled.");
    else if (status != PackageInstaller.STATUS_SUCCESS) tell("error", "Android could not install the update.");
  }

  /** Called from the web app as window.Shell. Only bundled pages are ever loaded, so no other site can reach it. */
  class Shell {
    @JavascriptInterface public void alarm(String id, double at, String title, String text) { Alarms.set(MainActivity.this, id, (long) at, title, text); }
    @JavascriptInterface public void cancel(String id) { Alarms.cancel(MainActivity.this, id); }
    @JavascriptInterface public void timer(String json) { runOnUiThread(() -> FloatService.sync(MainActivity.this, json)); }
    @JavascriptInterface public void idle() { runOnUiThread(() -> FloatService.off(MainActivity.this)); }
    @JavascriptInterface public String takeActions() { return FloatService.take(MainActivity.this); }
    @JavascriptInterface public boolean canFloat() { return Settings.canDrawOverlays(MainActivity.this); }
    @JavascriptInterface public void askFloat() { runOnUiThread(() -> { try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); } catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)); } }); }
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
    @JavascriptInterface public String version() { return BuildConfig.VERSION_CODE + "|" + BuildConfig.VERSION_NAME; }
    @JavascriptInterface public boolean canInstall() { return getPackageManager().canRequestPackageInstalls(); }
    @JavascriptInterface public void allowInstall() { runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())))); }
    @JavascriptInterface public void update(String url) { if (loading || !url.startsWith(FROM)) return; loading = true; new Thread(() -> fetchUpdate(url)).start(); }
    @JavascriptInterface public void bars(boolean dark) { runOnUiThread(() -> { View v = getWindow().getDecorView(); int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR; v.setSystemUiVisibility(dark ? v.getSystemUiVisibility() | f : v.getSystemUiVisibility() & ~f); }); }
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
