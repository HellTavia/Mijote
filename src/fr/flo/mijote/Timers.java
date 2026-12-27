package fr.flo.mijote;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Minuteurs. L'état est enregistré sur le téléphone et la sonnerie passe par AlarmManager :
 * elle se déclenche même écran éteint ou appli fermée.
 * Champs : id, label, rid (recette), step, dur (s), end (ms), left (ms, si en pause), state (run|pause|ring).
 */
final class Timers {
    static final String STOP = "fr.flo.mijote.STOP", PLUS = "fr.flo.mijote.PLUS", RING = "fr.flo.mijote.RING";
    private static final String CH_RUN = "run", CH_RING = "ring1";
    private static final int OFF_RING = 500000;
    private static Ringtone fallback;

    private Timers() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("timers", Context.MODE_PRIVATE); }

    static synchronized JSONArray all(Context c) {
        try { return new JSONArray(prefs(c).getString("list", "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    private static void save(Context c, JSONArray a) {
        prefs(c).edit().putString("list", a.toString()).commit();
        MainActivity.emit("timers", a.toString());
    }

    private static int index(JSONArray a, int id) {
        for (int i = 0; i < a.length(); i++) if (a.optJSONObject(i).optInt("id") == id) return i;
        return -1;
    }

    static synchronized void start(Context c, String label, String rid, int step, int seconds) {
        if (seconds < 1 || seconds > 7 * 86400) return;
        try {
            int id = prefs(c).getInt("next", 1);
            prefs(c).edit().putInt("next", id >= 400000 ? 1 : id + 1).commit();
            JSONObject t = new JSONObject().put("id", id).put("label", label).put("rid", rid).put("step", step)
                    .put("dur", seconds).put("end", System.currentTimeMillis() + seconds * 1000L).put("state", "run");
            JSONArray a = all(c);
            a.put(t);
            schedule(c, t);
            save(c, a);
        } catch (JSONException ignored) { }
    }

    static synchronized void action(Context c, String what, int id) {
        JSONArray a = all(c);
        int i = index(a, id);
        if (i < 0) { cancelNotifs(c, id); stopFallback(); return; }
        JSONObject t = a.optJSONObject(i);
        long now = System.currentTimeMillis();
        try {
            String st = t.optString("state");
            switch (what) {
                case "stop":
                    cancel(c, id);
                    a.remove(i);
                    break;
                case "pause":
                    if (!st.equals("run")) return;
                    cancel(c, id);
                    t.put("left", Math.max(1000, t.optLong("end") - now)).put("state", "pause");
                    break;
                case "resume":
                    if (!st.equals("pause")) return;
                    t.put("end", now + t.optLong("left")).put("state", "run");
                    schedule(c, t);
                    break;
                case "plus":
                    if (st.equals("pause")) t.put("left", t.optLong("left") + 60000);
                    else {
                        cancel(c, id);
                        t.put("end", Math.max(now, t.optLong("end")) + 60000).put("state", "run");
                        schedule(c, t);
                    }
                    t.put("dur", st.equals("ring") ? 60 : t.optInt("dur") + 60);
                    break;
                case "ring":
                    // une alarme périmée (minuteur prolongé ou en pause entre-temps) ne sonne pas
                    if (!st.equals("run") || t.optLong("end") > now + 1500) return;
                    t.put("state", "ring");
                    ring(c, t);
                    break;
                default:
                    return;
            }
        } catch (JSONException ignored) { }
        save(c, a);
    }

    /** Après un redémarrage ou une mise à jour, les alarmes système sont perdues : on les repose. */
    static synchronized void restore(Context c) {
        JSONArray a = all(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject t = a.optJSONObject(i);
            if (t.optString("state").equals("run")) schedule(c, t);
        }
    }

    private static PendingIntent pi(Context c, String action, int id) {
        Intent in = new Intent(c, TimerReceiver.class).setAction(action).putExtra("id", id);
        return PendingIntent.getBroadcast(c, id, in, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent open(Context c, JSONObject t) {
        int id = t.optInt("id");
        Intent in = new Intent(c, MainActivity.class).setAction("open" + id)
                .putExtra("rid", t.optString("rid")).putExtra("step", t.optInt("step"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, id, in, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void schedule(Context c, JSONObject t) {
        int id = t.optInt("id");
        long end = t.optLong("end");
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent p = pi(c, RING, id);
        try {
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(end, open(c, t)), p);
        } catch (SecurityException e) { // alarme exacte refusée par l'utilisateur (Android 12)
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, p);
        }
        Notification.Builder b = base(c, CH_RUN, t).setOngoing(true).setOnlyAlertOnce(true)
                .setContentTitle(t.optString("label")).setWhen(end).setShowWhen(true)
                .setUsesChronometer(true).setChronometerCountDown(true)
                .setCategory(Notification.CATEGORY_PROGRESS)
                .addAction(new Notification.Action.Builder(null, "+1 min", pi(c, PLUS, id)).build())
                .addAction(new Notification.Action.Builder(null, "Annuler", pi(c, STOP, id)).build());
        nm(c).notify(id, b.build());
    }

    private static void ring(Context c, JSONObject t) {
        int id = t.optInt("id");
        nm(c).cancel(id);
        if (!nm(c).areNotificationsEnabled()) { playFallback(c); return; }
        Notification n = base(c, CH_RING, t).setContentTitle("C'est prêt : " + t.optString("label"))
                .setContentText("Touche pour revenir à l'étape").setCategory(Notification.CATEGORY_ALARM)
                .setAutoCancel(false).setOngoing(true).setDeleteIntent(pi(c, STOP, id)).setTimeoutAfter(10 * 60000)
                .addAction(new Notification.Action.Builder(null, "Arrêter", pi(c, STOP, id)).build())
                .addAction(new Notification.Action.Builder(null, "+1 min", pi(c, PLUS, id)).build()).build();
        n.flags |= Notification.FLAG_INSISTENT; // sonne en boucle jusqu'à l'arrêt
        nm(c).notify(OFF_RING + id, n);
    }

    private static Notification.Builder base(Context c, String ch, JSONObject t) {
        channels(c);
        return new Notification.Builder(c, ch).setSmallIcon(R.drawable.ic_notif).setColor(0xFF0F6B78)
                .setContentIntent(open(c, t)).setVisibility(Notification.VISIBILITY_PUBLIC);
    }

    private static NotificationManager nm(Context c) { return c.getSystemService(NotificationManager.class); }

    private static Uri sound() {
        Uri u = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        return u != null ? u : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
    }

    private static AudioAttributes alarmAudio() {
        return new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    }

    static void channels(Context c) {
        NotificationChannel run = new NotificationChannel(CH_RUN, "Minuteurs en cours", NotificationManager.IMPORTANCE_LOW);
        NotificationChannel ring = new NotificationChannel(CH_RING, "Minuteur terminé", NotificationManager.IMPORTANCE_HIGH);
        ring.setSound(sound(), alarmAudio());
        ring.enableVibration(true);
        ring.setVibrationPattern(new long[]{0, 500, 300, 500, 900});
        ring.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm(c).createNotificationChannel(run);
        nm(c).createNotificationChannel(ring);
    }

    private static void cancelNotifs(Context c, int id) { nm(c).cancel(id); nm(c).cancel(OFF_RING + id); }

    private static void cancel(Context c, int id) {
        c.getSystemService(AlarmManager.class).cancel(pi(c, RING, id));
        cancelNotifs(c, id);
        stopFallback();
    }

    /** Notifications refusées : on fait quand même sonner le téléphone. */
    private static void playFallback(Context c) {
        stopFallback();
        fallback = RingtoneManager.getRingtone(c.getApplicationContext(), sound());
        if (fallback == null) return;
        fallback.setAudioAttributes(alarmAudio());
        if (Build.VERSION.SDK_INT >= 28) fallback.setLooping(true);
        fallback.play();
    }

    private static void stopFallback() { if (fallback != null) { fallback.stop(); fallback = null; } }
}
