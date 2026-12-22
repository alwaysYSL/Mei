package com.alwaysysl.mei;

import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Update dari dalam aplikasi (docs/BLUEPRINT.md 15.V). APK diunduh dari GitHub Releases ke cache,
 * dicocokkan dengan SHA-256 dari GitHub, diperiksa nama paket dan versinya, lalu dipasang lewat
 * PackageInstaller.
 * - Android 12+ dan versi terpasang dipasang oleh Mei sendiri: tanpa dialog (USER_ACTION_NOT_REQUIRED).
 * - Selain itu: dialog pemasang Android, satu ketukan. Saat Mei tidak di layar, cukup notifikasi
 *   "Update siap dipasang".
 * Android selalu menolak APK dengan kunci signing berbeda, jadi update tidak bisa diganti APK lain.
 */
final class AppUpdater {

    static final String ACTION_STATUS = "com.alwaysysl.mei.UPDATE_STATUS";
    static final String EXTRA_OPEN = "meiUpdate";
    private static final String CHANNEL = "mei-updates";
    private static final int NOTIFY_ID = 7301;
    private static final String API = "https://api.github.com/repos/alwaysYSL/Mei";

    /** Aktivitas Mei sedang tampil (diatur MainActivity). */
    static volatile boolean foreground = false;
    /** Mei sedang menjawab (diatur dari JS); update tidak dipasang diam-diam saat itu. */
    static volatile boolean busy = false;
    static volatile boolean downloading = false;
    static volatile boolean cancelDownload = false;

    interface Listener {
        void onState(String state, String message);
    }

    /** Plugin yang sedang hidup, untuk meneruskan hasil pemasangan ke JS. */
    static volatile Listener listener;

    private AppUpdater() {}

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("mei-updater", Context.MODE_PRIVATE);
    }

    static boolean isDev(Context ctx) {
        return ctx.getPackageName().endsWith(".dev");
    }

    static long installedCode(Context ctx) {
        try {
            PackageInfo p = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    static boolean canInstall(Context ctx) {
        return ctx.getPackageManager().canRequestPackageInstalls();
    }

    /** Android 12+ dan versi terpasang dipasang oleh Mei sendiri: update bisa tanpa dialog. */
    static boolean canSilent(Context ctx) {
        if (Build.VERSION.SDK_INT < 31 || !canInstall(ctx)) return false;
        try {
            String installer = ctx.getPackageManager().getInstallSourceInfo(ctx.getPackageName()).getInstallingPackageName();
            return ctx.getPackageName().equals(installer);
        } catch (Exception e) {
            return false;
        }
    }

    // ---- Rilis terbaru ----

    static final class Release {
        long code;
        String label;
        String url;
        String sha256;
    }

    private static String getText(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15_000);
        c.setReadTimeout(20_000);
        c.setRequestProperty("Accept", "application/vnd.github+json");
        c.setRequestProperty("User-Agent", "Mei-Android");
        try {
            if (c.getResponseCode() != 200) throw new Exception("GitHub " + c.getResponseCode());
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[16_384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                return out.toString(StandardCharsets.UTF_8.name());
            }
        } finally {
            c.disconnect();
        }
    }

    private static String sha(JSONObject asset) {
        String d = asset.optString("digest", "");
        return d.startsWith("sha256:") ? d.substring(7).toLowerCase(Locale.ROOT) : null;
    }

    /** Sama dengan workflow rilis: MAJOR*1000000 + MINOR*1000 + PATCH. */
    static long codeOf(String version) {
        Matcher m = Pattern.compile("^v?(\\d+)\\.(\\d+)\\.(\\d+)").matcher(version);
        if (!m.find()) return -1;
        return Long.parseLong(m.group(1)) * 1_000_000L + Long.parseLong(m.group(2)) * 1_000L + Long.parseLong(m.group(3));
    }

    /** Rilis terbaru di kanal aplikasi ini (Mei: rilis terbaru; Mei Dev: dev-build-N terbesar). */
    static Release fetchLatest(Context ctx) throws Exception {
        if (isDev(ctx)) {
            JSONArray list = new JSONArray(getText(API + "/releases?per_page=50"));
            Release best = null;
            Pattern name = Pattern.compile("^mei-dev-build-(\\d+)\\.apk$");
            for (int i = 0; i < list.length(); i++) {
                JSONObject r = list.getJSONObject(i);
                if (!r.optBoolean("prerelease") || !r.optString("tag_name").startsWith("dev-build-")) continue;
                JSONArray assets = r.optJSONArray("assets");
                for (int j = 0; assets != null && j < assets.length(); j++) {
                    JSONObject a = assets.getJSONObject(j);
                    Matcher m = name.matcher(a.optString("name"));
                    if (!m.matches()) continue;
                    long n = Long.parseLong(m.group(1));
                    if (best != null && n <= best.code) continue;
                    best = new Release();
                    best.code = n;
                    best.label = "Mei Dev build " + n;
                    best.url = a.optString("browser_download_url");
                    best.sha256 = sha(a);
                }
            }
            return best;
        }
        JSONObject r = new JSONObject(getText(API + "/releases/latest"));
        String tag = r.optString("tag_name");
        long code = codeOf(tag);
        JSONArray assets = r.optJSONArray("assets");
        for (int j = 0; code > 0 && assets != null && j < assets.length(); j++) {
            JSONObject a = assets.getJSONObject(j);
            if (!a.optString("name").endsWith(".apk")) continue;
            Release out = new Release();
            out.code = code;
            out.label = "Mei " + tag.replaceFirst("^v", "");
            out.url = a.optString("browser_download_url");
            out.sha256 = sha(a);
            return out;
        }
        return null;
    }

    // ---- Unduh ----

    interface Progress {
        void onProgress(long received, long total);
    }

    private static File dir(Context ctx) {
        File d = new File(ctx.getCacheDir(), "updates");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    /** APK yang sudah diunduh dan lolos pemeriksaan, jika masih lebih baru dari versi terpasang. */
    static File ready(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String path = p.getString("readyPath", null);
        long code = p.getLong("readyCode", 0);
        if (path == null) return null;
        File f = new File(path);
        if (!f.exists() || code <= installedCode(ctx)) {
            clear(ctx);
            return null;
        }
        return f;
    }

    static long readyCode(Context ctx) {
        return ready(ctx) != null ? prefs(ctx).getLong("readyCode", 0) : 0;
    }

    static String readyLabel(Context ctx) {
        return prefs(ctx).getString("readyLabel", null);
    }

    static void clear(Context ctx) {
        File[] files = dir(ctx).listFiles();
        if (files != null) for (File f : files) f.delete();
        prefs(ctx).edit().remove("readyPath").remove("readyCode").remove("readyLabel").apply();
    }

    /**
     * Mengunduh APK, mencocokkan SHA-256 (wajib jika GitHub menyediakannya), lalu memeriksa nama paket
     * dan versionCode. Hasilnya disimpan sebagai update siap pasang.
     */
    static synchronized File download(Context ctx, String url, String sha256, long code, String label, Progress progress) throws Exception {
        File have = ready(ctx);
        if (have != null && prefs(ctx).getLong("readyCode", 0) == code) return have;
        if (!url.startsWith("https://")) throw new Exception("Alamat unduhan harus https.");
        downloading = true;
        cancelDownload = false;
        clear(ctx);
        File part = new File(dir(ctx), "update.part");
        File out = new File(dir(ctx), "mei-update-" + code + ".apk");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(20_000);
            c.setReadTimeout(30_000);
            c.setRequestProperty("User-Agent", "Mei-Android");
            c.setRequestProperty("Accept", "application/octet-stream");
            if (c.getResponseCode() != 200) throw new Exception("Unduhan gagal (HTTP " + c.getResponseCode() + ").");
            long total = c.getContentLengthLong();
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            long received = 0;
            long lastEmit = 0;
            try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(part)) {
                byte[] buf = new byte[65_536];
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (cancelDownload) throw new Exception("Unduhan dibatalkan.");
                    os.write(buf, 0, n);
                    md.update(buf, 0, n);
                    received += n;
                    long now = System.currentTimeMillis();
                    if (progress != null && now - lastEmit > 250) {
                        lastEmit = now;
                        progress.onProgress(received, total);
                    }
                }
            }
            if (progress != null) progress.onProgress(received, total);
            StringBuilder hex = new StringBuilder();
            for (byte b : md.digest()) hex.append(String.format(Locale.ROOT, "%02x", b));
            if (sha256 != null && !sha256.isEmpty() && !sha256.equalsIgnoreCase(hex.toString())) {
                throw new Exception("File update tidak cocok dengan checksum di GitHub. Coba unduh lagi.");
            }
            PackageInfo info = ctx.getPackageManager().getPackageArchiveInfo(part.getAbsolutePath(), 0);
            if (info == null || !ctx.getPackageName().equals(info.packageName)) throw new Exception("File update bukan untuk aplikasi ini.");
            long apkCode = Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
            if (apkCode <= installedCode(ctx)) throw new Exception("File update tidak lebih baru dari versi terpasang.");
            if (!part.renameTo(out)) throw new Exception("File update tidak bisa disimpan.");
            prefs(ctx).edit().putString("readyPath", out.getAbsolutePath()).putLong("readyCode", apkCode).putString("readyLabel", label).apply();
            return out;
        } catch (Exception e) {
            part.delete();
            throw e;
        } finally {
            downloading = false;
            if (c != null) c.disconnect();
        }
    }

    // ---- Pasang ----

    /**
     * Memasang APK lewat PackageInstaller. Hasilnya datang ke UpdateReceiver. Di Android 12+ selalu
     * diminta tanpa dialog; Android sendiri yang memutuskan apakah tetap perlu konfirmasi.
     */
    static void install(Context ctx, File apk) throws Exception {
        PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        params.setSize(apk.length());
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(params);
        try (PackageInstaller.Session s = pi.openSession(id)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = s.openWrite("mei.apk", 0, apk.length())) {
                byte[] buf = new byte[65_536];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                s.fsync(out);
            }
            Intent i = new Intent(ctx, UpdateReceiver.class).setAction(ACTION_STATUS);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent status = PendingIntent.getBroadcast(ctx, id, i, flags);
            prefs(ctx).edit().putBoolean("installing", true).putString("installingLabel", readyLabel(ctx)).apply();
            s.commit(status.getIntentSender());
        } catch (Exception e) {
            pi.abandonSession(id);
            throw e;
        }
    }

    static void emit(String state, String message) {
        Listener l = listener;
        if (l != null) l.onState(state, message);
    }

    // ---- Notifikasi ----

    private static void channel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Update Mei", NotificationManager.IMPORTANCE_DEFAULT));
        }
    }

    /** Notifikasi yang membuka Mei; `install` = pasang update yang siap saat dibuka. */
    @SuppressLint("MissingPermission")
    static void notify(Context ctx, String title, String text, boolean install) {
        try {
            channel(ctx);
            Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if (install) open.putExtra(EXTRA_OPEN, "install");
            PendingIntent pi = PendingIntent.getActivity(ctx, install ? 1 : 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_mei)
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(pi)
                .setAutoCancel(true);
            NotificationManagerCompat.from(ctx).notify(NOTIFY_ID, b.build());
        } catch (Exception ignored) {
            // Notifikasi dimatikan pengguna: banner di aplikasi tetap tampil.
        }
    }

    static void cancelNotification(Context ctx) {
        NotificationManagerCompat.from(ctx).cancel(NOTIFY_ID);
    }
}
