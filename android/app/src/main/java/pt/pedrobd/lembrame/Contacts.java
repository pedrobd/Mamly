package pt.pedrobd.lembrame;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/** Procura nos contactos do telemóvel (só leitura, nada sai do telemóvel) para «ligar ao mecânico» → número do «Mecânico». */
final class Contacts {
    private Contacts() {}

    static boolean granted(Context c) {
        return c.checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean canCall(Context c) {
        return c.checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED;
    }

    /** Liga logo se houver permissão de chamadas; senão abre o marcador com o número escrito. */
    static android.content.Intent callIntent(Context c, String number) {
        String action = canCall(c) ? android.content.Intent.ACTION_CALL : android.content.Intent.ACTION_DIAL;
        return new android.content.Intent(action, Uri.parse("tel:" + Uri.encode(number))).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    /** Faz a chamada pelo serviço de chamadas do Android (não depende de abrir outro ecrã por cima do aviso).
     *  Sem permissão, ou se falhar, abre o marcador com o número escrito. */
    @android.annotation.SuppressLint("MissingPermission") // a permissão é verificada em canCall()
    static void call(Context c, String number) {
        String n = number == null ? "" : number.replaceAll("[^0-9+*#]", "");
        if (n.isEmpty()) { Store.log(c, "Chamada: número vazio"); return; }
        if (canCall(c)) {
            try {
                android.telecom.TelecomManager tm = c.getSystemService(android.telecom.TelecomManager.class);
                tm.placeCall(Uri.fromParts("tel", n, null), new android.os.Bundle());
                Store.log(c, "Chamada iniciada");
                return;
            } catch (Exception e) { Store.log(c, "Chamada: o Android recusou (" + e.getClass().getSimpleName() + "), tento de outra forma"); }
            try { c.startActivity(new android.content.Intent(android.content.Intent.ACTION_CALL, Uri.fromParts("tel", n, null)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); Store.log(c, "Chamada iniciada (ecrã do telefone)"); return; }
            catch (Exception e) { Store.log(c, "Chamada: falhou (" + e.getClass().getSimpleName() + "), abro o marcador"); }
        } else Store.log(c, "Chamada: sem permissão de chamadas, abro o marcador");
        try { c.startActivity(new android.content.Intent(android.content.Intent.ACTION_DIAL, Uri.fromParts("tel", n, null)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (Exception e) { Store.log(c, "Não consegui abrir o marcador"); }
    }

    /** Até 5 contactos com telefone cujo nome encaixa na procura: [{name, number}] */
    static JSONArray find(Context c, String query) {
        JSONArray out = new JSONArray();
        if (!granted(c) || query == null || query.trim().isEmpty()) return out;
        Uri uri = Uri.withAppendedPath(ContactsContract.CommonDataKinds.Phone.CONTENT_FILTER_URI, Uri.encode(query.trim()));
        String[] cols = { ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER,
                ContactsContract.CommonDataKinds.Phone.IS_SUPER_PRIMARY };
        Set<String> seen = new HashSet<>();
        try (Cursor cur = c.getContentResolver().query(uri, cols, null, null,
                ContactsContract.CommonDataKinds.Phone.IS_SUPER_PRIMARY + " DESC")) {
            while (cur != null && cur.moveToNext() && out.length() < 5) {
                String name = cur.getString(0), number = cur.getString(1);
                if (name == null || number == null || !seen.add(name)) continue;
                out.put(new JSONObject().put("name", name).put("number", number));
            }
        } catch (Exception e) {
            Store.log(c, "Contactos: erro a procurar (" + e.getClass().getSimpleName() + ")");
        }
        return out;
    }
}
