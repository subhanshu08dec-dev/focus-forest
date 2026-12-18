package app.focusforest;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import java.util.Map;
import org.json.JSONObject;

/** Reminders the web app has asked for. They are kept in preferences so they survive a restart of the phone. */
public class Alarms extends BroadcastReceiver {
  static final String FIRE = "app.focusforest.FIRE", REMIND = "reminders", RUN = "running";
  static final int RUN_ID = 1;

  static SharedPreferences store(Context c) { return c.getSharedPreferences("alarms", Context.MODE_PRIVATE); }

  static PendingIntent fire(Context c, String id) {
    Intent i = new Intent(c, Alarms.class).setAction(FIRE).setData(Uri.parse("alarm:" + Uri.encode(id))).putExtra("id", id);
    return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }
  static void set(Context c, String id, long at, String title, String text) {
    try { store(c).edit().putString(id, new JSONObject().put("at", at).put("title", title).put("text", text).toString()).apply(); } catch (org.json.JSONException e) { return; }
    c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire(c, id));
  }
  static void cancel(Context c, String id) {
    store(c).edit().remove(id).apply();
    c.getSystemService(AlarmManager.class).cancel(fire(c, id));
  }
  static void channels(Context c) {
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel(REMIND, "Reminders", NotificationManager.IMPORTANCE_HIGH));
    NotificationChannel run = new NotificationChannel(RUN, "Running session", NotificationManager.IMPORTANCE_LOW);
    run.setShowBadge(false);
    m.createNotificationChannel(run);
  }
  static PendingIntent open(Context c) {
    return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }
  static Notification.Builder note(Context c, String channel) {
    return new Notification.Builder(c, channel).setSmallIcon(R.drawable.note).setColor(0xFF0F6E48).setContentIntent(open(c));
  }
  /** While a session is paused, its "time reached" reminders wait. */
  static void freeze(Context c) {
    for (String id : new String[] { "goal", "target" }) try { String raw = store(c).getString(id, null); if (raw == null) continue; JSONObject o = new JSONObject(raw); o.put("left", o.getLong("at") - System.currentTimeMillis()); cancel(c, id); FloatService.store(c).edit().putString("wait-" + id, o.toString()).apply(); } catch (org.json.JSONException e) { /* skip */ }
  }
  static void thaw(Context c) {
    for (String id : new String[] { "goal", "target" }) try { String raw = FloatService.store(c).getString("wait-" + id, null); if (raw == null) continue; FloatService.store(c).edit().remove("wait-" + id).apply(); JSONObject o = new JSONObject(raw); if (o.getLong("left") > 0) set(c, id, System.currentTimeMillis() + o.getLong("left"), o.getString("title"), o.getString("text")); } catch (org.json.JSONException e) { /* skip */ }
  }

  @Override public void onReceive(Context c, Intent in) {
    if (FIRE.equals(in.getAction())) {
      String id = in.getStringExtra("id"), raw = id == null ? null : store(c).getString(id, null);
      if (raw == null) return;
      store(c).edit().remove(id).apply();
      try {
        JSONObject o = new JSONObject(raw);
        channels(c);
        c.getSystemService(NotificationManager.class).notify(id.hashCode(), note(c, REMIND).setContentTitle(o.getString("title")).setContentText(o.getString("text")).setStyle(new Notification.BigTextStyle().bigText(o.getString("text"))).setAutoCancel(true).build());
      } catch (org.json.JSONException e) { /* damaged entry: nothing to show */ }
      return;
    }
    // After a restart or an update the system forgets alarms, so set the future ones again.
    for (Map.Entry<String, ?> e : store(c).getAll().entrySet()) {
      try {
        JSONObject o = new JSONObject(String.valueOf(e.getValue()));
        if (o.getLong("at") > System.currentTimeMillis()) set(c, e.getKey(), o.getLong("at"), o.getString("title"), o.getString("text"));
        else store(c).edit().remove(e.getKey()).apply();
      } catch (org.json.JSONException x) { store(c).edit().remove(e.getKey()).apply(); }
    }
  }
}
