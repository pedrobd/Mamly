package pt.pedrobd.lembrame;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Widget do ecrã principal com o botão do microfone: abre o Mamly já a ouvir. */
public class MicWidget extends AppWidgetProvider {
    protected int layout() { return R.layout.widget_mic; }
    protected boolean showsNext() { return false; }

    /** «A seguir: Ginásio · 18:00» (o próximo aviso guardado no Android) */
    static String nextText(Context c) {
        org.json.JSONArray ev = Store.events(c);
        long now = System.currentTimeMillis(), best = Long.MAX_VALUE; String task = null;
        for (int i = 0; i < ev.length(); i++) {
            org.json.JSONObject e = ev.optJSONObject(i);
            if (e == null || "nag".equals(e.optString("kind")) || e.optString("rid").startsWith("brief")) continue;
            long at = e.optLong("at");
            if (at > now && at < best) { best = at; task = e.optString("task"); }
        }
        boolean en = Lang.en(c);
        if (task == null) return en ? "No reminders" : "Sem lembretes";
        java.util.Calendar a = java.util.Calendar.getInstance(), b = java.util.Calendar.getInstance();
        b.setTimeInMillis(best);
        int days = (int) Math.round((startOfDay(b) - startOfDay(a)) / 86400000.0);
        String day = days == 0 ? "" : days == 1 ? (en ? "tomorrow " : "amanhã ")
                : b.getDisplayName(java.util.Calendar.DAY_OF_WEEK, java.util.Calendar.SHORT, en ? java.util.Locale.ENGLISH : new java.util.Locale("pt", "PT")) + " ";
        return "⏰ " + task + " · " + day + Msg.hm(best);
    }

    private static long startOfDay(java.util.Calendar k) {
        java.util.Calendar d = (java.util.Calendar) k.clone();
        d.set(java.util.Calendar.HOUR_OF_DAY, 0); d.set(java.util.Calendar.MINUTE, 0); d.set(java.util.Calendar.SECOND, 0); d.set(java.util.Calendar.MILLISECOND, 0);
        return d.getTimeInMillis();
    }

    /** Volta a desenhar os widgets grandes (chamado sempre que a lista de avisos muda). */
    static void refreshAll(Context c) {
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            int[] ids = m.getAppWidgetIds(new android.content.ComponentName(c, MicWidgetBig.class));
            if (ids != null && ids.length > 0) new MicWidgetBig().onUpdate(c, m, ids);
        } catch (Exception ignored) {}
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        Intent open = new Intent(c, MainActivity.class).setAction(MainActivity.ACTION_LISTEN)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 5, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), layout());
            v.setOnClickPendingIntent(R.id.widget_root, pi);
            v.setOnClickPendingIntent(R.id.widget_btn, pi);
            if (showsNext()) v.setTextViewText(R.id.widget_next, nextText(c));
            m.updateAppWidget(id, v);
        }
    }
}
