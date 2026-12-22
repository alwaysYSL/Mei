package com.alwaysysl.mei;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

/**
 * Hasil pemasangan update (PackageInstaller) dan selesainya update (MY_PACKAGE_REPLACED, berjalan di
 * versi baru). Lihat AppUpdater.
 */
public class UpdateReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            boolean ours = AppUpdater.prefs(ctx).getBoolean("installing", false);
            String label = AppUpdater.prefs(ctx).getString("installingLabel", null);
            AppUpdater.prefs(ctx).edit().remove("installing").remove("installingLabel").remove("lastError").apply();
            AppUpdater.clear(ctx);
            AppUpdater.cancelNotification(ctx);
            // Update tanpa dialog: Mei tertutup tanpa pemberitahuan, jadi beri tahu dan sediakan jalan pintas.
            if (ours) AppUpdater.notify(ctx, (label != null ? label : "Mei") + " terpasang", "Ketuk untuk membuka Mei.", false);
            return;
        }
        if (!AppUpdater.ACTION_STATUS.equals(action)) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = Build.VERSION.SDK_INT >= 33 ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class) : intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null && AppUpdater.foreground) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(confirm);
                AppUpdater.emit("confirm", null);
            } else {
                // Mei tidak di layar: dialog tidak boleh dibuka dari latar belakang.
                AppUpdater.prefs(ctx).edit().remove("installing").apply();
                AppUpdater.notify(ctx, "Update siap dipasang", "Ketuk untuk memasang " + labelOr(ctx) + ".", true);
                AppUpdater.emit("ready", null);
            }
            return;
        }
        if (status == PackageInstaller.STATUS_SUCCESS) {
            AppUpdater.emit("installed", null);
            return;
        }
        AppUpdater.prefs(ctx).edit().remove("installing").apply();
        String msg = status == PackageInstaller.STATUS_FAILURE_ABORTED ? "Pemasangan dibatalkan." : messageFor(status, intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        if (status != PackageInstaller.STATUS_FAILURE_ABORTED) AppUpdater.prefs(ctx).edit().putString("lastError", msg).apply();
        AppUpdater.emit(status == PackageInstaller.STATUS_FAILURE_ABORTED ? "aborted" : "failed", msg);
    }

    private static String labelOr(Context ctx) {
        String l = AppUpdater.readyLabel(ctx);
        return l != null ? l : "versi baru";
    }

    private static String messageFor(int status, String detail) {
        switch (status) {
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
                return "Update ditolak Android: kunci aplikasinya berbeda dengan yang terpasang.";
            case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE:
                return "Update tidak cocok dengan HP ini.";
            case PackageInstaller.STATUS_FAILURE_STORAGE:
                return "Penyimpanan HP tidak cukup untuk memasang update.";
            case PackageInstaller.STATUS_FAILURE_BLOCKED:
                return "Pemasangan diblokir oleh HP.";
            default:
                return "Pemasangan gagal" + (detail != null && !detail.isEmpty() ? ": " + detail : ".");
        }
    }
}
