package pt.pedrobd.lembrame;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONObject;

final class Notif {
    private Notif() {}

    static final String CH_REMIND = "lembretes";
    static final String CH_SERVICE = "a-falar";
    static final int FG_ID = 1;

    static void channels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        boolean en = Lang.en(c);
        NotificationChannel remind = new NotificationChannel(CH_REMIND, en ? "Reminders" : "Lembretes", NotificationManager.IMPORTANCE_HIGH);
        remind.setDescription(en ? "The reminder with Done and Snooze buttons" : "O aviso com os botões Feito e Adiar");
        remind.setSound(null, null); // o som é a voz
        remind.enableVibration(true);
        remind.setVibrationPattern(new long[]{0, 300, 200, 300});
        nm.createNotificationChannel(remind);
        NotificationChannel svc = new NotificationChannel(CH_SERVICE, en ? "Speaking" : "A falar", NotificationManager.IMPORTANCE_LOW);
        svc.setDescription(en ? "Shown while the voice is speaking" : "Aparece enquanto a voz está a falar");
        svc.setSound(null, null);
        nm.createNotificationChannel(svc);
    }

    static int idFor(String rid) { return 1000 + (rid.hashCode() & 0xffff); }

    static PendingIntent openApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 3, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static android.app.Notification speaking(Context c) {
        return new NotificationCompat.Builder(c, CH_SERVICE)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Mamly")
                .setContentText(Lang.t(c, "A falar um lembrete…", "Speaking a reminder…"))
                .setContentIntent(openApp(c))
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build();
    }

    static void reminder(Context c, JSONObject e) {
        String rid = e.optString("rid");
        String kind = e.optString("kind", "regular");
        long end = e.optLong("end", 0);
        boolean dl = e.optBoolean("hasDeadline", false) && end > 0;
        boolean en = Lang.en(c);
        String text = e.optString("task") + (dl && end > System.currentTimeMillis() ? (en ? " · until " : " · até às ") + Msg.hm(end) : "");
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH_REMIND)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFFFD726B)
                .setContentTitle(Msg.title(kind, en))
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(answer(c, rid))
                .setAutoCancel(true)
                .addAction(0, en ? "Done ✓" : "Feito ✓", action(c, ActionReceiver.DONE, e, 10))
                .addAction(0, "+10 min", action(c, ActionReceiver.SNOOZE, e, 10));
        // «ligar ao mecânico»: botão que abre o marcador com o número do contacto (em vez de +30 min)
        String callNumber = e.optString("callNumber", "");
        if (!callNumber.isEmpty()) {
            Intent dial = new Intent(Intent.ACTION_DIAL, android.net.Uri.parse("tel:" + android.net.Uri.encode(callNumber))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            b.addAction(0, en ? "📞 Call" : "📞 Ligar", PendingIntent.getActivity(c, (rid + "dial").hashCode(), dial, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } else b.addAction(0, "+30 min", action(c, ActionReceiver.SNOOZE, e, 30));
        // Com o ecrã bloqueado, o aviso abre por cima (como um despertador) para se poder responder por voz.
        // Com o telemóvel em uso, o Android mostra só a notificação no topo.
        // o resumo do dia não abre por cima do ecrã de bloqueio (só fala e fica na notificação)
        if (Store.settings(c).optBoolean("lockAlert", true) && !e.optString("rid").startsWith("brief")) {
            Intent fi = new Intent(c, MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    .putExtra("alert", rid);
            PendingIntent full = PendingIntent.getActivity(c, 4, fi, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            b.setFullScreenIntent(full, true).setCategory(NotificationCompat.CATEGORY_ALARM);
            boolean allowed = android.os.Build.VERSION.SDK_INT < 34
                    || c.getSystemService(NotificationManager.class).canUseFullScreenIntent();
            Store.log(c, allowed ? "Aviso em ecrã inteiro: permitido" : "Aviso em ecrã inteiro: NÃO permitido (falta autorização)");
        }
        // Se a notificação anterior deste lembrete ainda lá está (não respondeste), o Android só a «atualiza»
        // e não volta a abrir o aviso em ecrã inteiro. Tirar a antiga primeiro faz com que volte a abrir e a ouvir.
        try { NotificationManagerCompat.from(c).cancel(idFor(rid)); } catch (RuntimeException ignored) {}
        try { NotificationManagerCompat.from(c).notify(idFor(rid), b.build()); }
        catch (SecurityException ignored) {}
        popOver(c, rid);
    }

    /** Telemóvel desbloqueado e em uso: abre o aviso por cima da app que está aberta, para se poder responder «feito» a falar.
     *  Só se a pessoa ligou a opção e deu a autorização «Aparecer por cima de outras apps». */
    private static void popOver(Context c, String rid) {
        try {
            JSONObject st = Store.settings(c);
            if (rid.startsWith("brief") || MainActivity.visible) return;
            if (!st.optBoolean("popAlert", true)) {
                android.os.PowerManager pm0 = c.getSystemService(android.os.PowerManager.class);
                android.app.KeyguardManager km0 = c.getSystemService(android.app.KeyguardManager.class);
                if (pm0 != null && pm0.isInteractive() && (km0 == null || !km0.isKeyguardLocked()))
                    c.getApplicationContext().getSharedPreferences("lembra-me", Context.MODE_PRIVATE).edit().putLong("missedPop", System.currentTimeMillis()).apply();
                return;
            }
            if (android.os.Build.VERSION.SDK_INT >= 23 && !android.provider.Settings.canDrawOverlays(c)) { Store.log(c, "Aviso por cima: falta a autorização «Aparecer por cima»"); return; }
            android.os.PowerManager pm = c.getSystemService(android.os.PowerManager.class);
            android.app.KeyguardManager km = c.getSystemService(android.app.KeyguardManager.class);
            if (pm == null || !pm.isInteractive() || (km != null && km.isKeyguardLocked())) return; // bloqueado: trata o ecrã inteiro
            Intent i = new Intent(c, MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                    .putExtra("alert", rid).putExtra("pop", true);
            // Android 15+: só se pode abrir a app a partir de segundo plano com uma janela «por cima» visível.
            // Mostra uma janela invisível de 1 px durante 3 s e abre a app nesse intervalo.
            final Context app = c.getApplicationContext();
            new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> {
                android.view.View dot = null;
                android.view.WindowManager wm = app.getSystemService(android.view.WindowManager.class);
                try {
                    android.view.WindowManager.LayoutParams lp = new android.view.WindowManager.LayoutParams(1, 1,
                            android.os.Build.VERSION.SDK_INT >= 26 ? android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : android.view.WindowManager.LayoutParams.TYPE_PHONE,
                            android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                            android.graphics.PixelFormat.TRANSLUCENT);
                    dot = new android.view.View(app);
                    wm.addView(dot, lp);
                } catch (Exception ex) { dot = null; Store.log(app, "Janela por cima falhou: " + ex.getMessage()); }
                try { app.startActivity(i); Store.log(app, "Aviso aberto por cima da app em uso"); }
                catch (Exception ex) { Store.log(app, "Aviso por cima falhou: " + ex.getMessage()); }
                final android.view.View d = dot;
                if (d != null) new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> { try { wm.removeView(d); } catch (Exception ignored) {} }, 3000);
            });
        } catch (Exception ex) { Store.log(c, "Aviso por cima falhou: " + ex.getMessage()); }
    }

    /** Abre o aviso na app e ouve a resposta. */
    private static PendingIntent answer(Context c, String rid) {
        Intent i = new Intent(c, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                .putExtra("alert", rid).putExtra("pop", true);
        return PendingIntent.getActivity(c, (rid + "answer").hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent action(Context c, String act, JSONObject e, int minutes) {
        Intent i = new Intent(c, ActionReceiver.class).setAction(act)
                .putExtra("event", e.toString())
                .putExtra("minutes", minutes);
        int code = (e.optString("rid") + act + minutes).hashCode();
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static final String CH_LOUD = "lembretes-som";

    /** Notificação com som (usada quando a voz falha). */
    static void loud(Context c, String rid, String title, String text) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        boolean en = Lang.en(c);
        NotificationChannel ch = new NotificationChannel(CH_LOUD, en ? "Reminders (no voice)" : "Lembretes (sem voz)", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(en ? "Used if the voice can't speak" : "Usado se a voz não conseguir falar");
        nm.createNotificationChannel(ch);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH_LOUD)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFFFD726B)
                .setContentTitle(title)
                .setContentText(text)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(openApp(c))
                .setAutoCancel(true);
        try { NotificationManagerCompat.from(c).notify(idFor(rid), b.build()); }
        catch (SecurityException ignored) {}
    }

    /** Carregaste «Feito» na notificação: uma mensagem positiva que desaparece sozinha (a recompensa). */
    static void praise(Context c, String rid, String task) {
        boolean en = Lang.en(c);
        String name = Store.settings(c).optString("name", "").trim();
        boolean mom = Store.settings(c).optBoolean("momMode", false);
        String[] pt = mom ? new String[]{"Muito bem! Estou orgulhosa de ti 💛", "Boa, coração! Assim é que é 💛", "Vês? Tu consegues 💛"}
                          : new String[]{"Boa! Está feito ✓", "Isso! Mais um riscado ✓", "Conseguiste! Que orgulho ✓", "Menos uma coisa na cabeça ✓", "Feito e bem feito ✓"};
        String[] ens = mom ? new String[]{"Well done! I'm so proud of you 💛", "Good job, honey! 💛", "You see? You can do it 💛"}
                           : new String[]{"Nice! It's done ✓", "Yes! Another one ticked off ✓", "You did it! ✓", "One less thing on your mind ✓", "Done and dusted ✓"};
        String[] list = en ? ens : pt;
        String title = list[new java.util.Random().nextInt(list.length)];
        if (!name.isEmpty() && !mom) title = title.replaceFirst("^(\\S+?)([!,.])", "$1, " + name + "$2");
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH_SERVICE)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFFFD726B)
                .setContentTitle(title)
                .setContentText(task)
                .setContentIntent(openApp(c))
                .setAutoCancel(true)
                .setSilent(true)
                .setTimeoutAfter(6000);
        try { NotificationManagerCompat.from(c).notify(idFor(rid) + 50000, b.build()); }
        catch (SecurityException ignored) {}
    }

    static void cancel(Context c, String rid) {
        NotificationManagerCompat.from(c).cancel(idFor(rid));
    }
}
