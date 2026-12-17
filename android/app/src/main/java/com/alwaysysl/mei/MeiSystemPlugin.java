package com.alwaysysl.mei;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import java.io.File;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Plugin kecil milik Mei untuk hal sistem yang tidak ada di plugin resmi.
 * - Status dan permintaan pengecualian optimasi baterai (docs/BLUEPRINT.md 15.A).
 * - Membuka file (lampiran) di aplikasi bawaan HP lewat FileProvider (15.B).
 */
@CapacitorPlugin(name = "MeiSystem")
public class MeiSystemPlugin extends Plugin {

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        JSObject ret = new JSObject();
        ret.put("ignoring", pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(ret);
    }

    /** Membuka dialog sistem "Izinkan aplikasi berjalan di latar belakang?". */
    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception e) {
            // Beberapa ROM tidak punya dialog ini: buka daftar optimasi baterai.
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            } catch (Exception ignored) {
                call.reject("Pengaturan baterai tidak bisa dibuka di HP ini.");
                return;
            }
        }
        call.resolve();
    }

    /** Halaman info aplikasi, tempat pengaturan baterai/latar belakang khusus pabrikan biasanya berada. */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Pengaturan aplikasi tidak bisa dibuka.");
        }
    }

    /** Membuka file milik Mei (path absolut atau file://) dengan aplikasi yang cocok. */
    @PluginMethod
    public void openFile(PluginCall call) {
        String path = call.getString("path");
        String mime = call.getString("mimeType", "*/*");
        if (path == null) {
            call.reject("Path kosong.");
            return;
        }
        try {
            Uri parsed = Uri.parse(path);
            File file = new File("file".equals(parsed.getScheme()) ? parsed.getPath() : path);
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, mime);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            Intent chooser = Intent.createChooser(intent, "Buka dengan");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Tidak ada aplikasi untuk membuka file ini.");
        }
    }
}
