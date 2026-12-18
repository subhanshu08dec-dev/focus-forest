package app.focusforest;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Keeps the running session alive outside the app: a notification, and the floating timer at the edge of the screen.
 * The web app owns the timer. Pause and resume pressed here are written down with their exact time, and the app
 * applies them as soon as it can, so nothing is lost even if Android has closed the app.
 */
public class FloatService extends Service {
  static final String TOGGLE = "app.focusforest.TOGGLE", SYNC = "app.focusforest.SYNC";
  static FloatService live;
  static boolean appVisible;
  static Runnable onAction; // set while the app's page is loaded
  private Bubble bubble;
  private boolean dismissed;

  static SharedPreferences store(Context c) { return c.getSharedPreferences("timer", MODE_PRIVATE); }
  static synchronized JSONObject timer(Context c) { try { String s = store(c).getString("now", null); return s == null ? null : new JSONObject(s); } catch (JSONException e) { return null; } }
  static synchronized void put(Context c, String json) { store(c).edit().putString("now", json).apply(); }
  static long elapsed(JSONObject t) { long e = t.optLong("elapsed"); return t.optBoolean("running") ? e + Math.max(0, System.currentTimeMillis() - t.optLong("at")) : e; }

  /** Called when the app starts, pauses, resumes or changes a session. */
  static void sync(Context c, String json) {
    put(c, json);
    JSONObject n = timer(c);
    if (n != null && n.optBoolean("running")) store(c).edit().remove("wait-goal").remove("wait-target").apply(); // the app has just set fresh reminders
    if (live != null) { live.refresh(); return; }
    try { c.startForegroundService(new Intent(c, FloatService.class).setAction(SYNC)); } catch (RuntimeException e) { /* not allowed from the background: the next opening starts it */ }
  }
  static void off(Context c) { store(c).edit().remove("now").remove("wait-goal").remove("wait-target").apply(); if (live != null) live.stop(); c.getSystemService(NotificationManager.class).cancel(Alarms.RUN_ID); }
  static synchronized String take(Context c) { String s = store(c).getString("todo", "[]"); store(c).edit().remove("todo").apply(); return s; }

  /** Pause or resume from the floating timer or the notification. */
  static synchronized void toggle(Context c) {
    JSONObject t = timer(c);
    if (t == null) return;
    try {
      long now = System.currentTimeMillis();
      boolean run = !t.optBoolean("running");
      t.put("elapsed", elapsed(t)).put("running", run).put("at", now);
      put(c, t.toString());
      JSONArray q = new JSONArray(store(c).getString("todo", "[]"));
      q.put(new JSONObject().put("id", t.optString("id")).put("act", run ? "resume" : "pause").put("at", now));
      store(c).edit().putString("todo", q.toString()).apply();
      if (run) Alarms.thaw(c); else Alarms.freeze(c);
    } catch (JSONException e) { return; }
    if (live != null) live.refresh();
    if (onAction != null) onAction.run();
  }
  static void visible(Context c, boolean v) { appVisible = v; if (live != null) { if (v) live.dismissed = false; live.refresh(); } }

  @Override public IBinder onBind(Intent i) { return null; }
  @Override public void onCreate() { super.onCreate(); live = this; }
  @Override public int onStartCommand(Intent i, int flags, int id) {
    JSONObject t = timer(this);
    try {
      Alarms.channels(this);
      Notification n = t == null ? Alarms.note(this, Alarms.RUN).setContentTitle("Focus Forest").build() : notice(t);
      if (Build.VERSION.SDK_INT >= 34) startForeground(Alarms.RUN_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(Alarms.RUN_ID, n);
    } catch (RuntimeException e) { stopSelf(); return START_NOT_STICKY; }
    if (t == null) { stop(); return START_NOT_STICKY; }
    if (i != null && TOGGLE.equals(i.getAction())) toggle(this); else refresh();
    return START_STICKY;
  }
  private Notification notice(JSONObject t) {
    boolean run = t.optBoolean("running");
    long e = elapsed(t), s = e / 1000;
    PendingIntent p = PendingIntent.getService(this, 2, new Intent(this, FloatService.class).setAction(TOGGLE), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    return Alarms.note(this, Alarms.RUN).setContentTitle(t.optString("title") + " session").setContentText(run ? "Your land is growing" : "Paused at " + clock(s)).setOngoing(true).setOnlyAlertOnce(true)
      .setUsesChronometer(run).setShowWhen(run).setWhen(System.currentTimeMillis() - e).addAction(new Notification.Action.Builder(null, run ? "Pause" : "Resume", p).build()).build();
  }
  static String clock(long s) { return s >= 3600 ? String.format(java.util.Locale.ROOT, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String.format(java.util.Locale.ROOT, "%02d:%02d", s / 60, s % 60); }

  void refresh() {
    JSONObject t = timer(this);
    if (t == null) { stop(); return; }
    getSystemService(NotificationManager.class).notify(Alarms.RUN_ID, notice(t));
    boolean show = !appVisible && !dismissed && t.optBoolean("floating", true) && Settings.canDrawOverlays(this);
    if (show) { if (bubble == null) { bubble = new Bubble(this); if (!bubble.attach()) { bubble = null; return; } } bubble.set(t); }
    else if (bubble != null) { bubble.detach(); bubble = null; }
  }
  void dismiss() { dismissed = true; refresh(); }
  void stop() { if (bubble != null) { bubble.detach(); bubble = null; } stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); }
  @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (bubble != null) bubble.dock(false); }
  @Override public void onDestroy() { if (bubble != null) { bubble.detach(); bubble = null; } if (live == this) live = null; super.onDestroy(); }
}
