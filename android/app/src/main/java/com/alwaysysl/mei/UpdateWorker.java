package com.alwaysysl.mei;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.File;
import java.util.concurrent.TimeUnit;

/**
 * Cek dan unduh update di latar belakang (docs/BLUEPRINT.md 15.V): tiap ±12 jam, hanya lewat Wi-Fi
 * (jaringan tanpa kuota) dan saat baterai tidak lemah. Setelah unduhan lolos pemeriksaan:
 * - Android 12+ dan Mei memasang dirinya sendiri sebelumnya, Mei tidak di layar dan tidak sedang
 *   menjawab: dipasang tanpa dialog.
 * - Selain itu: notifikasi "Update siap dipasang" (sekali per versi).
 */
public class UpdateWorker extends Worker {

    private static final String PERIODIC = "mei-update-check";

    public UpdateWorker(@NonNull Context ctx, @NonNull WorkerParameters params) {
        super(ctx, params);
    }

    static void schedule(Context ctx, boolean on) {
        WorkManager wm = WorkManager.getInstance(ctx);
        if (!on) {
            wm.cancelUniqueWork(PERIODIC);
            return;
        }
        Constraints c = new Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED).setRequiresBatteryNotLow(true).build();
        wm.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, new PeriodicWorkRequest.Builder(UpdateWorker.class, 12, TimeUnit.HOURS).setConstraints(c).build());
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        if (!AppUpdater.prefs(ctx).getBoolean("auto", false)) return Result.success();
        try {
            AppUpdater.Release r = AppUpdater.fetchLatest(ctx);
            if (r == null || r.code <= AppUpdater.installedCode(ctx)) return Result.success();
            File apk = AppUpdater.download(ctx, r.url, r.sha256, r.code, r.label, null);
            if (AppUpdater.canSilent(ctx) && !AppUpdater.foreground && !AppUpdater.busy) {
                AppUpdater.install(ctx, apk);
            } else if (AppUpdater.prefs(ctx).getLong("notifiedCode", 0) != r.code && !AppUpdater.foreground) {
                AppUpdater.prefs(ctx).edit().putLong("notifiedCode", r.code).apply();
                AppUpdater.notify(ctx, "Update siap dipasang", "Ketuk untuk memasang " + r.label + ".", true);
            }
            AppUpdater.emit("ready", null);
            return Result.success();
        } catch (Exception e) {
            return Result.retry();
        }
    }
}
