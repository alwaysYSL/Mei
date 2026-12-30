package com.alwaysysl.mei;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Hasil Imagine (docs/BLUEPRINT.md 15.W). File hasil kie.ai diunduh langsung di native, tanpa lewat
 * bridge JS, lalu disimpan:
 * - ke galeri: Pictures/Mei/Imagine/Image atau /Video (MediaStore di Android 10+, tanpa izin);
 * - atau ke folder aplikasi (files/imagine) jika simpan ke galeri dimatikan atau tidak diizinkan.
 * WebView menampilkannya lewat Capacitor.convertFileSrc(uri).
 */
final class ImagineMedia {

    private static final long MAX_BYTES = 300L * 1024 * 1024;

    private ImagineMedia() {}

    /**
     * `authorization` hanya dikirim ke alamat awal (hasil video provider, misalnya Kenari, butuh API key);
     * redirect ke host lain diikuti tanpa header itu.
     */
    static JSObject download(Context ctx, String url, String authorization, String name, String mime, boolean video, boolean gallery) throws Exception {
        if (url == null || !url.startsWith("https://")) throw new IOException("Alamat file tidak valid.");
        HttpURLConnection conn = open(url, authorization);
        try (InputStream in = conn.getInputStream()) {
            return store(ctx, in, name, mime, video, gallery);
        } finally {
            conn.disconnect();
        }
    }

    static JSObject saveData(Context ctx, String base64, String name, String mime, boolean video, boolean gallery) throws Exception {
        byte[] bytes = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
        if (bytes.length == 0) throw new IOException("File kosong.");
        return store(ctx, new java.io.ByteArrayInputStream(bytes), name, mime, video, gallery);
    }

    private static JSObject store(Context ctx, InputStream in, String name, String mime, boolean video, boolean gallery) throws Exception {
        if (name == null || name.isEmpty() || name.contains("/") || name.contains("..")) throw new IOException("Nama file tidak valid.");
        String folder = "Mei/Imagine/" + (video ? "Video" : "Image");
        if (gallery && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return toMediaStore(ctx, in, name, mime, video, folder);
        if (gallery && ContextCompat.checkSelfPermission(ctx, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), folder);
            File f = toFile(in, dir, name);
            MediaScannerConnection.scanFile(ctx, new String[] { f.getAbsolutePath() }, new String[] { mime }, null);
            return result(Uri.fromFile(f).toString(), "Pictures/" + folder + "/" + f.getName(), f.length(), true);
        }
        File f = toFile(in, new File(ctx.getFilesDir(), "imagine"), name);
        return result(Uri.fromFile(f).toString(), null, f.length(), false);
    }

    /** Hanya mengikuti redirect ke https. */
    private static HttpURLConnection open(String url, String authorization) throws IOException {
        String cur = url;
        String host = new URL(url).getHost();
        for (int i = 0; i < 5; i++) {
            HttpURLConnection c = (HttpURLConnection) new URL(cur).openConnection();
            if (authorization != null && !authorization.isEmpty() && host.equals(new URL(cur).getHost())) c.setRequestProperty("Authorization", authorization);
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(30000);
            c.setReadTimeout(120000);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {
                String next = c.getHeaderField("Location");
                c.disconnect();
                if (next == null) throw new IOException("Redirect tanpa tujuan.");
                cur = new URL(new URL(cur), next).toString();
                if (!cur.startsWith("https://")) throw new IOException("Redirect ke alamat tidak aman.");
                continue;
            }
            if (code != 200) {
                c.disconnect();
                throw new IOException("Unduhan gagal (HTTP " + code + ").");
            }
            return c;
        }
        throw new IOException("Terlalu banyak redirect.");
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private static JSObject toMediaStore(Context ctx, InputStream in, String name, String mime, boolean video, String folder) throws IOException {
        ContentResolver cr = ctx.getContentResolver();
        Uri collection = video
            ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            : MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + folder);
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = cr.insert(collection, v);
        if (uri == null) throw new IOException("Galeri menolak file baru.");
        long size;
        try (OutputStream out = cr.openOutputStream(uri)) {
            if (out == null) throw new IOException("Galeri tidak bisa ditulis.");
            size = copy(in, out);
        } catch (IOException e) {
            cr.delete(uri, null, null);
            throw e;
        }
        ContentValues done = new ContentValues();
        done.put(MediaStore.MediaColumns.IS_PENDING, 0);
        cr.update(uri, done, null, null);
        return result(uri.toString(), "Pictures/" + folder + "/" + name, size, true);
    }

    private static File toFile(InputStream in, File dir, String name) throws IOException {
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Folder tidak bisa dibuat.");
        File f = new File(dir, name);
        try (OutputStream out = new FileOutputStream(f)) {
            copy(in, out);
        } catch (IOException e) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
            throw e;
        }
        return f;
    }

    private static long copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[64 * 1024];
        long total = 0;
        int n;
        while ((n = in.read(buf)) > 0) {
            total += n;
            if (total > MAX_BYTES) throw new IOException("File terlalu besar.");
            out.write(buf, 0, n);
        }
        return total;
    }

    private static JSObject result(String uri, String path, long size, boolean gallery) {
        JSObject o = new JSObject();
        o.put("uri", uri);
        if (path != null) o.put("path", path);
        o.put("size", size);
        o.put("gallery", gallery);
        return o;
    }

    /** Menghapus file buatan Imagine. File di galeri milik Mei sendiri, jadi tidak butuh izin. */
    static void delete(Context ctx, String uri) {
        Uri u = Uri.parse(uri);
        if ("content".equals(u.getScheme())) ctx.getContentResolver().delete(u, null, null);
        else if ("file".equals(u.getScheme()) && u.getPath() != null) {
            //noinspection ResultOfMethodCallIgnored
            new File(u.getPath()).delete();
        }
    }

    static Intent shareIntent(Context ctx, String uri, String mime) {
        Uri u = Uri.parse(uri);
        if ("file".equals(u.getScheme()) && u.getPath() != null) {
            u = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", new File(u.getPath()));
        }
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(mime);
        send.putExtra(Intent.EXTRA_STREAM, u);
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, "Bagikan");
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return chooser;
    }
}
