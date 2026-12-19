package pt.pedrobd.lembrame;

import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** O que a interface (JavaScript) pode pedir ao Android: window.AndroidBridge.* */
public class Bridge {
    private final MainActivity a;

    Bridge(MainActivity activity) { this.a = activity; }

    @JavascriptInterface
    public void speak(String text, float rate, String token) {
        a.speech.speak(text, rate, token, true, id -> MainActivity.dispatch("onSpeakDone", id));
    }

    /** Cala a voz da interface e também a do alarme (se estiver a falar). */
    @JavascriptInterface
    public void stopSpeaking() {
        a.speech.stop();
        try { a.stopService(new android.content.Intent(a, ReminderService.class)); } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public String voices() { return a.speech.voicesJson(); }

    @JavascriptInterface
    public void setVoice(String name) { a.speech.setVoice(name); }

    @JavascriptInterface
    public void log(String msg) { Store.log(a, msg); }

    @JavascriptInterface
    public void listen(String mode) { a.runOnUiThread(() -> a.listen(mode)); }

    @JavascriptInterface
    public void stopListening() { a.runOnUiThread(a::stopListening); }

    /** Recebe da interface a lista de próximos avisos e as definições, e marca o próximo alarme. */
    @JavascriptInterface
    public void sync(String json) {
        try {
            JSONObject o = new JSONObject(json);
            JSONArray ev = o.optJSONArray("events");
            if (ev == null) ev = new JSONArray();
            // os avisos do calendário são do Android: ficam (o Scheduler volta a lê-los)
            JSONArray old = Store.events(a);
            for (int i = 0; i < old.length(); i++) { JSONObject e = old.optJSONObject(i); if (e != null && e.optBoolean("cal", false)) ev.put(e); }
            Store.setEvents(a, ev);
            JSONObject s = o.optJSONObject("settings");
            if (s != null) { Store.setSettings(a, s); a.runOnUiThread(a::ensureSpeechLang); }
        } catch (JSONException e) {
            Store.log(a, "Erro a receber avisos: " + e.getMessage());
        }
        Scheduler.scheduleNext(a);
    }

    @JavascriptInterface
    public String version() {
        try { return a.getPackageManager().getPackageInfo(a.getPackageName(), 0).versionName; }
        catch (Exception e) { return "?"; }
    }

    /** Abre o menu de partilha do Android (WhatsApp, SMS, …) com o texto e o link do lembrete. */
    @JavascriptInterface
    public void share(String text) {
        a.runOnUiThread(() -> {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            a.startActivity(Intent.createChooser(send, Lang.t(a, "Partilhar lembrete", "Share reminder")));
        });
    }

    /** «Enviar diagnóstico»: só por email, para o endereço do Mamly (nunca WhatsApp nem outras apps). */
    @JavascriptInterface
    public void shareDiag(String text) {
        a.runOnUiThread(() -> {
            String to = Lang.t(a, "ola@mamly.app", "hello@mamly.app");
            String subject = Lang.t(a, "Diagnóstico do Mamly", "Mamly diagnostics");
            Intent mail = new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:"))
                    .putExtra(Intent.EXTRA_EMAIL, new String[]{to})
                    .putExtra(Intent.EXTRA_SUBJECT, subject)
                    .putExtra(Intent.EXTRA_TEXT, text);
            try { a.startActivity(Intent.createChooser(mail, Lang.t(a, "Enviar por email", "Send by email"))); }
            catch (Exception e) {
                try { a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("mailto:" + to + "?subject=" + Uri.encode(subject) + "&body=" + Uri.encode(text)))); }
                catch (Exception ignored) {}
            }
        });
    }

    @JavascriptInterface
    public String takeSharedLink() { return a.takeSharedLink(); }

    @JavascriptInterface
    public void testNow() { Scheduler.scheduleTest(a); }

    /** Tudo o que ajuda a perceber porque é que um aviso não tocou. */
    @JavascriptInterface
    public String diag() {
        JSONObject o = new JSONObject();
        try {
            o.put("status", new JSONObject(status()));
            o.put("device", Build.MANUFACTURER + " " + Build.MODEL + " · Android " + Build.VERSION.RELEASE);
            o.put("events", Store.events(a).length());
            JSONArray ev = Store.events(a);
            long next = Long.MAX_VALUE;
            for (int i = 0; i < ev.length(); i++) next = Math.min(next, ev.optJSONObject(i).optLong("at"));
            o.put("next", next == Long.MAX_VALUE ? "" : Msg.hm(next));
            o.put("log", Store.logLines(a));
        } catch (JSONException ignored) {}
        return o.toString();
    }

    @JavascriptInterface
    public String takeActions() { return Store.takeActions(a); }

    /** O último aviso que tocou ({rid, kind, at, spoken}) ou "" se não houver. */
    @JavascriptInterface
    public String alertState() { return AlertState.json(); }

    @JavascriptInterface
    public void alertClosed() { a.alertClosed(); }

    // ---------- contactos («ligar ao mecânico» → «Queres que ligue?») ----------
    @JavascriptInterface
    public void requestContacts() {
        a.runOnUiThread(() -> {
            java.util.List<String> need = new java.util.ArrayList<>();
            if (!Contacts.granted(a)) need.add(android.Manifest.permission.READ_CONTACTS);
            if (!Contacts.canCall(a)) need.add(android.Manifest.permission.CALL_PHONE);
            if (!need.isEmpty()) a.requestPermissions(need.toArray(new String[0]), MainActivity.REQ_CONTACTS);
        });
    }

    @JavascriptInterface
    public String findContact(String query) { return Contacts.find(a, query).toString(); }

    /** Depois do «sim»: faz a chamada (com a permissão de chamadas) ou, sem ela, abre o marcador com o número já escrito. */
    @JavascriptInterface
    public void dial(String number) {
        a.runOnUiThread(() -> {
            try { a.startActivity(Contacts.callIntent(a, number)); Store.log(a, Contacts.canCall(a) ? "Chamada iniciada" : "Marcador aberto (sem permissão de chamadas)"); }
            catch (Exception e) {
                Store.log(a, "Não consegui ligar (" + e.getClass().getSimpleName() + "), abro o marcador");
                try { a.startActivity(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number)))); } catch (Exception e2) { Store.log(a, "Não consegui abrir o marcador"); }
            }
        });
    }

    // ---------- calendário (só leitura, fica tudo no telemóvel) ----------
    @JavascriptInterface
    public void requestCalendar() {
        a.runOnUiThread(() -> {
            if (!CalendarSync.granted(a)) a.requestPermissions(new String[]{android.Manifest.permission.READ_CALENDAR}, MainActivity.REQ_CAL);
        });
    }

    @JavascriptInterface
    public String calendars() { return CalendarSync.calendars(a).toString(); }

    /** Os avisos que vêm do calendário: [{rid, title, begin, ats:[{at, say}]}] */
    @JavascriptInterface
    public String calendarItems() { return CalendarSync.items(a).toString(); }

    /** Aberto pelo widget ou pelo atalho do ícone: true uma vez, e a página começa logo a ouvir. */
    @JavascriptInterface
    public boolean takeAnswer() { boolean v = MainActivity.pendingAnswer; MainActivity.pendingAnswer = false; return v; }

    @JavascriptInterface
    public boolean isVisible() { return MainActivity.visible; }

    @JavascriptInterface
    public boolean takeListen() { boolean v = MainActivity.pendingListen; MainActivity.pendingListen = false; return v; }

    // ---------- cópia de segurança (ficheiro escolhido pela pessoa) ----------
    @JavascriptInterface
    public void saveBackup(String json, String fileName) { a.saveBackup(json, fileName); }

    @JavascriptInterface
    public void openBackup() { a.openBackup(); }

    /** Primeira abertura: pede a autorização do microfone sem começar a ouvir. */
    @JavascriptInterface
    public void requestMic() {
        a.runOnUiThread(() -> {
            if (a.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED)
                a.requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, MainActivity.REQ_MIC);
        });
    }

    /** Android 14+: autorização para mostrar o aviso no ecrã de bloqueio. */
    @JavascriptInterface
    public void openFullScreenSettings() {
        a.runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 34) {
                    a.startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + a.getPackageName())));
                    return;
                }
            } catch (Exception ignored) {}
            a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName())));
        });
    }

    @JavascriptInterface
    public void cancelNotification(String rid) { Notif.cancel(a, rid); }

    @JavascriptInterface
    public void keepScreenOn(boolean on) { a.keepScreenOn(on); }

    @JavascriptInterface
    public String status() {
        JSONObject o = new JSONObject();
        try {
            o.put("notifications", NotificationManagerCompat.from(a).areNotificationsEnabled());
            AlarmManager am = (AlarmManager) a.getSystemService(Context.ALARM_SERVICE);
            o.put("exact", Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms());
            PowerManager pm = (PowerManager) a.getSystemService(Context.POWER_SERVICE);
            o.put("battery", pm.isIgnoringBatteryOptimizations(a.getPackageName()));
            o.put("tts", a.speech.ok());
            o.put("noPortuguese", a.speech.noPortuguese());
            o.put("googleTts", Speech.googleInstalled(a));
            android.app.NotificationManager nm = a.getSystemService(android.app.NotificationManager.class);
            o.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
            o.put("mic", a.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED);
            o.put("calendar", CalendarSync.granted(a));
            o.put("contacts", Contacts.granted(a));
            o.put("call", Contacts.canCall(a));
            o.put("overlay", Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(a));
            o.put("missedPop", a.getApplicationContext().getSharedPreferences("lembra-me", android.content.Context.MODE_PRIVATE).getLong("missedPop", 0));
            o.put("maker", (Build.MANUFACTURER == null ? "" : Build.MANUFACTURER).toLowerCase(java.util.Locale.ROOT));
        } catch (JSONException ignored) {}
        return o.toString();
    }

    /** «Aparecer por cima de outras apps»: deixa o aviso abrir enquanto usas o telemóvel, para responderes por voz. */
    @JavascriptInterface
    public void requestOverlay() {
        a.runOnUiThread(() -> {
            try { a.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + a.getPackageName()))); }
            catch (Exception e) { try { a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()))); } catch (Exception ignored) {} }
        });
    }

    @SuppressLint("BatteryLife")
    @JavascriptInterface
    public void openBatterySettings() {
        // Abre a página do próprio Mamly nas definições do Android (Informações da aplicação),
        // onde está «Bateria» / «Utilização da bateria». Evita procurar a app numa lista enorme.
        // (Sem a permissão REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, que o Google Play restringe.)
        a.runOnUiThread(() -> {
            try {
                a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName())));
            } catch (Exception e) {
                try { a.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {}
            }
        });
    }

    @JavascriptInterface
    public void openNotificationSettings() {
        a.runOnUiThread(() -> a.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName())));
    }

    @JavascriptInterface
    public void openAlarmSettings() {
        if (Build.VERSION.SDK_INT < 31) return;
        a.runOnUiThread(() -> a.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + a.getPackageName()))));
    }

    /** Abre a instalação da voz portuguesa (Google) ou, se não houver o motor da Google, a Play Store. */
    @JavascriptInterface
    public void openVoiceInstall() {
        a.runOnUiThread(() -> {
            if (Speech.googleInstalled(a)) {
                try {
                    a.startActivity(new Intent(android.speech.tts.TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA)
                            .setPackage("com.google.android.tts"));
                    return;
                } catch (Exception ignored) {}
            }
            try {
                a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.tts")));
            } catch (Exception e) {
                a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.tts")));
            }
        });
    }

    @JavascriptInterface
    public void openTtsSettings() {
        a.runOnUiThread(() -> {
            try { a.startActivity(new Intent("com.android.settings.TTS_SETTINGS")); } catch (Exception ignored) {}
        });
    }
}
