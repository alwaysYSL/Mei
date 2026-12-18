package com.alwaysysl.mei;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Mengindeks foto di latar belakang hanya saat HP diisi daya dan baterai tidak lemah (docs/BLUEPRINT.md
 * 15.O). Android memberi satu worker paling lama 10 menit; sisanya dilanjutkan di jadwal berikutnya.
 */
public class PhotoIndexWorker extends Worker {

    private static final String PERIODIC = "mei-photo-index";
    private static final String NOW = "mei-photo-index-now";

    public PhotoIndexWorker(@NonNull Context ctx, @NonNull WorkerParameters params) {
        super(ctx, params);
    }

    private static Constraints constraints() {
        return new Constraints.Builder().setRequiresCharging(true).setRequiresBatteryNotLow(true).build();
    }

    /** Menjadwalkan pengindeksan berkala (tiap jam saat mengisi daya) dan satu putaran segera. */
    static void schedule(Context ctx) {
        WorkManager wm = WorkManager.getInstance(ctx);
        wm.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, new PeriodicWorkRequest.Builder(PhotoIndexWorker.class, 1, TimeUnit.HOURS).setConstraints(constraints()).build());
        wm.enqueueUniqueWork(NOW, ExistingWorkPolicy.KEEP, new OneTimeWorkRequest.Builder(PhotoIndexWorker.class).setConstraints(constraints()).build());
    }

    static void cancel(Context ctx) {
        WorkManager wm = WorkManager.getInstance(ctx);
        wm.cancelUniqueWork(PERIODIC);
        wm.cancelUniqueWork(NOW);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        if (!PhotoIndex.prefs(ctx).getBoolean("enabled", true)) return Result.success();
        PhotoIndex idx = PhotoIndex.get(ctx);
        PhotoIndex.prefs(ctx).edit().putLong("runningSince", System.currentTimeMillis()).apply();
        try {
            List<PhotoIndex.Item> all = PhotoIndex.gallery(ctx, 0, 0, "");
            idx.prune(all);
            List<PhotoIndex.Item> todo = idx.pending(all);
            int n = idx.run(ctx, todo, System.currentTimeMillis() + 9 * 60_000L, this::isStopped);
            PhotoIndex.prefs(ctx).edit().putBoolean("modelMissing", n < 0).apply();
            return n < 0 ? Result.retry() : Result.success();
        } catch (SecurityException e) {
            // Izin galeri dicabut: berhenti sampai diberikan lagi.
            return Result.success();
        } finally {
            PhotoIndex.prefs(ctx).edit().putLong("runningSince", 0).putLong("lastRun", System.currentTimeMillis()).apply();
        }
    }
}
