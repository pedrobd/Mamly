package pt.pedrobd.lembrame;

import android.content.Context;

import java.util.Locale;

/** Língua da app: a escolhida na interface ("pt"/"br"/"en"), ou a do telemóvel (português se pt-*, do Brasil se pt-BR, inglês nas outras). */
final class Lang {
    private Lang() {}

    static boolean en(Context c) {
        String l = Store.settings(c).optString("lang", "");
        if ("en".equals(l)) return true;
        if ("pt".equals(l) || "br".equals(l)) return false;
        return !"pt".equals(Locale.getDefault().getLanguage());
    }

    /** Português do Brasil: escolhido na interface, ou (em automático) telemóvel em pt-BR. */
    static boolean br(Context c) { return br(Store.settings(c).optString("lang", "")); }

    static boolean br(String l) {
        if ("br".equals(l)) return true;
        if ("pt".equals(l) || "en".equals(l)) return false;
        Locale d = Locale.getDefault();
        return "pt".equals(d.getLanguage()) && "BR".equals(d.getCountry());
    }

    static String t(Context c, String pt, String en) {
        if (en(c)) return en;
        if (br(c)) { String b = BR.get(pt); if (b != null) return b; }
        return pt;
    }

    /** Os textos do Android que mudam no Brasil (o resto é igual). */
    private static final java.util.Map<String, String> BR = new java.util.HashMap<>();
    static {
        BR.put("Partilhar lembrete", "Compartilhar lembrete");
        BR.put("Diz o que tens de fazer", "Diga o que você tem que fazer");
        BR.put("A falar um lembrete…", "Falando um lembrete…");
        BR.put("A falar", "Falando");
        BR.put("Aparece enquanto a voz está a falar", "Aparece enquanto a voz está falando");
        BR.put("isto é um teste. Se ouves isto com o ecrã desligado, está tudo a funcionar", "isto é um teste. Se você está ouvindo isto com a tela desligada, está tudo funcionando");
    }

    /** Língua para o reconhecimento de voz: pt-PT, ou o inglês do telemóvel (en-GB, en-US…). */
    static String speechTag(Context c) {
        if (!en(c)) return br(c) ? "pt-BR" : "pt-PT";
        Locale d = Locale.getDefault();
        return "en".equals(d.getLanguage()) ? d.toLanguageTag() : "en-US";
    }
}
