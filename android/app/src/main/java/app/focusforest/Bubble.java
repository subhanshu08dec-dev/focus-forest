package app.focusforest;

import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.view.animation.PathInterpolator;
import org.json.JSONObject;

/**
 * The floating timer. Open: pause button and time, attached to the edge. Closed: a slim tab with an arrow.
 * Tap the tab to open it, the button to pause, the time to return to the app. Drag it anywhere, or down onto the cross to hide it.
 */
@SuppressLint("ViewConstructor")
class Bubble extends View {
  private static final int BODY = 0xF5211D14, INK = 0xFFF6F3E6, GOLD = 0xFFE6B655, GREEN = 0xFF6FC08A;
  private static final PathInterpolator EASE = new PathInterpolator(0.2f, 0.9f, 0.2f, 1f);
  private final FloatService host;
  private final WindowManager wm;
  private final WindowManager.LayoutParams lp;
  private final SharedPreferences mem;
  private final float d;
  private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG), text = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final RectF r = new RectF();
  private final Path path = new Path();
  private final int slop;
  private ValueAnimator morph, slide, icon;
  private JSONObject t;
  private boolean right, attached, dragging, wide;
  private float open = 1, play, downX, downY;
  private int startX, startY, H, TAB, FULL;
  private VelocityTracker speed;
  private Cross cross;
  private final Runnable tick = this::tick, rest = () -> fold(false);

  Bubble(FloatService s) {
    super(s);
    host = s; wm = s.getSystemService(WindowManager.class); d = s.getResources().getDisplayMetrics().density;
    mem = s.getSharedPreferences("bubble", Context.MODE_PRIVATE);
    slop = ViewConfiguration.get(s).getScaledTouchSlop();
    Typeface f; try { f = s.getResources().getFont(R.font.inter); } catch (RuntimeException e) { f = Typeface.DEFAULT_BOLD; }
    text.setTypeface(f); text.setFontFeatureSettings("tnum"); text.setColor(INK);
    H = px(58); TAB = px(30); FULL = px(146); right = mem.getBoolean("right", true);
    lp = new WindowManager.LayoutParams(FULL, H, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED, PixelFormat.TRANSLUCENT);
    lp.gravity = Gravity.TOP | Gravity.START; lp.setTitle("Focus timer");
    setHapticFeedbackEnabled(true);
  }
  private int px(float v) { return Math.round(v * d); }
  private Point screen() { Point q = new Point(); wm.getDefaultDisplay().getRealSize(q); return q; }
  private void move() { if (attached) try { wm.updateViewLayout(this, lp); } catch (IllegalArgumentException e) { attached = false; } }

  boolean attach() {
    Point s = screen();
    lp.x = right ? s.x - FULL : 0; lp.y = Math.max(px(60), Math.min(s.y - H - px(90), Math.round(mem.getFloat("y", 0.55f) * s.y)));
    try { wm.addView(this, lp); } catch (RuntimeException e) { return false; }
    attached = true;
    setAlpha(0f); setTranslationX((right ? 1 : -1) * FULL * 0.6f);
    animate().alpha(1f).translationX(0f).setDuration(380).setInterpolator(EASE).start();
    postDelayed(rest, 4500);
    return true;
  }
  void detach() {
    removeCallbacks(tick); removeCallbacks(rest);
    for (ValueAnimator a : new ValueAnimator[] { morph, slide, icon }) if (a != null) a.cancel();
    if (cross != null) { cross.close(); cross = null; }
    if (attached) { attached = false; try { wm.removeViewImmediate(this); } catch (IllegalArgumentException e) { /* already gone */ } }
  }
  void set(JSONObject j) {
    boolean first = t == null; t = j;
    float to = j.optBoolean("running") ? 0 : 1;
    if (first) play = to;
    else if (to != play) { if (icon != null) icon.cancel(); icon = ValueAnimator.ofFloat(play, to); icon.setDuration(220); icon.setInterpolator(EASE); icon.addUpdateListener(a -> { play = (float) a.getAnimatedValue(); invalidate(); }); icon.start(); }
    removeCallbacks(tick); tick();
  }
  private void tick() {
    if (t == null || !attached) return;
    long e = FloatService.elapsed(t);
    boolean w = e >= 3600000;
    if (w != wide) { wide = w; FULL = px(w ? 168 : 146); if (open == 1 && !dragging) { lp.width = FULL; if (right) lp.x = screen().x - FULL; move(); } }
    setContentDescription(t.optString("title") + ", " + FloatService.clock(e / 1000) + (t.optBoolean("running") ? "" : ", paused"));
    invalidate();
    if (t.optBoolean("running")) postDelayed(tick, 1000 - e % 1000 + 8);
  }

  /** Opens to the full timer or folds to the tab. The window is only as large as what is drawn, so it never blocks other apps. */
  private void fold(boolean o) {
    removeCallbacks(rest);
    if (o) postDelayed(rest, 4500);
    if (dragging || (o ? 1f : 0f) == open) return;
    if (morph != null) morph.cancel();
    if (o) { lp.width = FULL; if (right) lp.x = screen().x - FULL; move(); }
    morph = ValueAnimator.ofFloat(open, o ? 1 : 0); morph.setDuration(o ? 340 : 280); morph.setInterpolator(EASE);
    morph.addUpdateListener(a -> { open = (float) a.getAnimatedValue(); invalidate(); if (!o && open == 0) { lp.width = TAB; if (right) lp.x = screen().x - TAB; move(); } });
    morph.start();
  }
  /** Glides to the nearer edge. */
  void dock(boolean smooth) {
    Point s = screen();
    int w = open > 0 ? FULL : TAB, to = right ? s.x - w : 0, y = Math.max(px(40), Math.min(s.y - H - px(60), lp.y));
    mem.edit().putBoolean("right", right).putFloat("y", (float) y / s.y).apply();
    if (slide != null) slide.cancel();
    if (!smooth) { lp.x = to; lp.y = y; lp.width = w; move(); invalidate(); return; }
    int x0 = lp.x, y0 = lp.y;
    slide = ValueAnimator.ofFloat(0, 1); slide.setDuration(320); slide.setInterpolator(EASE);
    slide.addUpdateListener(a -> { float v = (float) a.getAnimatedValue(); lp.x = Math.round(x0 + (to - x0) * v); lp.y = Math.round(y0 + (y - y0) * v); move(); invalidate(); });
    slide.start();
  }

  @SuppressLint("ClickableViewAccessibility")
  @Override public boolean onTouchEvent(MotionEvent e) {
    float x = e.getRawX(), y = e.getRawY();
    switch (e.getActionMasked()) {
      case MotionEvent.ACTION_DOWN:
        downX = x; downY = y; startX = lp.x; startY = lp.y; dragging = false; removeCallbacks(rest); if (slide != null) slide.cancel();
        speed = VelocityTracker.obtain(); return true;
      case MotionEvent.ACTION_MOVE: {
        track(e);
        float dx = x - downX, dy = y - downY;
        if (!dragging && Math.hypot(dx, dy) > slop) {
          if (open == 0 && Math.abs(dx) > Math.abs(dy)) { if ((dx < 0) == right) { downX = -1e6f; fold(true); } return true; } // pull the tab out
          if (downX < -1e5f) return true;
          dragging = true; startX = lp.x; startY = lp.y; downX = x; downY = y; performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP); if (cross == null) cross = new Cross(getContext(), wm, d); cross.show(); return true;
        }
        if (dragging) { lp.x = Math.round(startX + x - downX); lp.y = Math.round(startY + y - downY); move(); if (cross != null && cross.near(x, y)) performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK); invalidate(); }
        return true;
      }
      case MotionEvent.ACTION_UP: case MotionEvent.ACTION_CANCEL: {
        track(e); speed.computeCurrentVelocity(1000); float vx = speed.getXVelocity(); speed.recycle(); speed = null;
        if (downX < -1e5f) return true;
        if (dragging) {
          boolean drop = cross != null && cross.hot; if (cross != null) { cross.close(); cross = null; } dragging = false;
          if (drop) { host.dismiss(); return true; }
          boolean was = right; right = Math.abs(vx) > 900 * d / 2 ? vx > 0 : lp.x + lp.width / 2f > screen().x / 2f;
          boolean flick = was == right && (right ? vx : -vx) > 700 * d / 2; dock(true); if (flick) postDelayed(() -> fold(false), 200); else postDelayed(rest, 4500);
        } else if (e.getActionMasked() == MotionEvent.ACTION_UP) click(e.getX());
        return true;
      }
    }
    return false;
  }
  private void track(MotionEvent e) { if (speed == null) speed = VelocityTracker.obtain(); MotionEvent m = MotionEvent.obtain(e); m.setLocation(e.getRawX(), e.getRawY()); speed.addMovement(m); m.recycle(); }
  private void click(float x) {
    if (open < 0.5f) { performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP); fold(true); return; }
    if (right ? x < px(54) : x < px(60)) { performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); FloatService.toggle(getContext()); postDelayed(rest, 4500); }
    else getContext().startActivity(new Intent(getContext(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
  }

  @Override protected void onDraw(Canvas c) {
    if (t == null) return;
    float W = getWidth(), h = getHeight(), w = TAB + (FULL - TAB) * open, R = 19 * d, inset = 1.2f * d;
    boolean lec = "lecture".equals(t.optString("cat"));
    int tint = lec ? GREEN : GOLD;
    long e = FloatService.elapsed(t);
    float left = right ? W - w : 0, rt = right ? W : w;
    // body: round on the inside, flush with the edge. While it is carried, all corners are round.
    float ex = dragging || (slide != null && slide.isRunning()) ? 0 : R * 1.5f;
    r.set(left + (right ? inset : -ex + (ex == 0 ? inset : 0)), inset, rt + (right ? ex - (ex == 0 ? inset : 0) : -inset), h - inset);
    p.setStyle(Paint.Style.FILL); p.setColor(BODY); c.drawRoundRect(r, R, R, p);
    p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(1.2f * d); p.setColor(0x33F6F3E6); c.drawRoundRect(r, R, R, p);
    float far = clamp(1 - open * 2.2f), near = clamp(open * 1.8f - 0.8f);
    long target = Math.max(1, t.optLong("target")); float done = clamp((t.optLong("base") + e) / (float) target);
    if (far > 0) { // the folded tab: arrow and a thin progress line
      float x = right ? W - TAB / 2f - d : TAB / 2f + d, s = right ? 1 : -1;
      p.setStrokeWidth(3 * d); p.setStrokeCap(Paint.Cap.ROUND); p.setStrokeJoin(Paint.Join.ROUND); p.setColor(fade(t.optBoolean("running") ? tint : INK, far));
      path.rewind(); path.moveTo(x + s * 3.5f * d, h / 2 - 7 * d); path.lineTo(x - s * 3.5f * d, h / 2); path.lineTo(x + s * 3.5f * d, h / 2 + 7 * d); c.drawPath(path, p);
    }
    if (near > 0) {
      float cx = left + 30 * d, cy = h / 2, q = 18.5f * d;
      r.set(cx - q, cy - q, cx + q, cy + q);
      p.setStrokeCap(Paint.Cap.ROUND); p.setStrokeWidth(3.4f * d); p.setColor(fade(0xFFF6F3E6, 0.17f * near)); c.drawCircle(cx, cy, q, p);
      p.setColor(fade(tint, near)); if (done > 0.002f) c.drawArc(r, -90, 360 * done, false, p);
      // pause bars that fold into a play arrow
      p.setStyle(Paint.Style.FILL); p.setColor(fade(INK, near)); float a = 7 * d, b = 2 * d;
      if (play < 0.5f) { float k = 1 - play * 2; float g = 3.6f * d, bw = 2.1f * d; for (int s = -1; s <= 1; s += 2) { r.set(cx + s * g - bw, cy - a * (0.6f + 0.4f * k), cx + s * g + bw, cy + a * (0.6f + 0.4f * k)); c.drawRoundRect(r, b, b, p); } }
      else { float k = 0.6f + 0.4f * (play * 2 - 1); path.rewind(); path.moveTo(cx - 4.6f * d * k, cy - a * k); path.lineTo(cx + 7.4f * d * k, cy); path.lineTo(cx - 4.6f * d * k, cy + a * k); path.close(); p.setStyle(Paint.Style.FILL_AND_STROKE); p.setStrokeJoin(Paint.Join.ROUND); p.setStrokeWidth(2 * d); c.drawPath(path, p); }
      c.save(); c.clipRect(left + 54 * d, 0, rt, h);
      text.setTextSize(20 * d); text.setColor(fade(INK, near * (1 - 0.35f * play))); c.drawText(FloatService.clock(e / 1000), left + 58 * d, cy + 4 * d, text);
      text.setTextSize(11 * d); text.setColor(fade(tint, near)); c.drawText(play > 0.5f ? "Paused" : t.optString("title"), left + 58.5f * d, cy + 18.5f * d, text);
      c.restore();
    }
  }
  static float clamp(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  static int fade(int c, float a) { return Color.argb(Math.round(Color.alpha(c) * a), Color.red(c), Color.green(c), Color.blue(c)); }

  /** The round target at the bottom that hides the timer. */
  @SuppressLint("ViewConstructor")
  static class Cross extends View {
    private final WindowManager wm; private final float d; private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); private final int size; boolean hot; private boolean on; private float grow;
    Cross(Context c, WindowManager w, float density) { super(c); wm = w; d = density; size = Math.round(96 * d); }
    void show() { if (on) return; WindowManager.LayoutParams l = new WindowManager.LayoutParams(size, size, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.TRANSLUCENT); Point s = new Point(); wm.getDefaultDisplay().getRealSize(s); l.gravity = Gravity.TOP | Gravity.START; l.x = (s.x - size) / 2; l.y = s.y - size - Math.round(64 * d); try { wm.addView(this, l); on = true; setAlpha(0); animate().alpha(1).setDuration(180).start(); } catch (RuntimeException e) { /* no cross, dragging still works */ } }
    void close() { if (on) { on = false; try { wm.removeView(this); } catch (IllegalArgumentException e) { /* gone */ } } }
    boolean near(float x, float y) { Point s = new Point(); wm.getDefaultDisplay().getRealSize(s); boolean h = on && Math.hypot(x - s.x / 2f, y - (s.y - 64 * d - size / 2f)) < 78 * d; boolean changed = h && !hot; hot = h; invalidate(); return changed; }
    @Override protected void onDraw(Canvas c) { grow += ((hot ? 1 : 0) - grow) * 0.35f; if (Math.abs((hot ? 1 : 0) - grow) > 0.01f) postInvalidateOnAnimation(); float m = size / 2f, q = (26 + 9 * grow) * d; p.setStyle(Paint.Style.FILL); p.setColor(hot ? 0xF5C2512B : 0xE6211D14); c.drawCircle(m, m, q, p); p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(3 * d); p.setStrokeCap(Paint.Cap.ROUND); p.setColor(INK); float k = 8 * d; c.drawLine(m - k, m - k, m + k, m + k, p); c.drawLine(m - k, m + k, m + k, m - k, p); }
  }
}
