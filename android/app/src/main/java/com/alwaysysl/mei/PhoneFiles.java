package com.alwaysysl.mei;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Environment;
import android.os.StatFs;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * File di penyimpanan HP (docs/BLUEPRINT.md 15.G, 15.H, 15.L). Pencarian lewat indeks MediaStore agar
 * cepat; operasi file lewat java.io dengan izin "Akses semua file". Setelah file berubah, MediaStore
 * diberi tahu agar indeksnya tetap benar.
 */
final class PhoneFiles {

    private PhoneFiles() {}

    static String root() {
        return Environment.getExternalStorageDirectory().getAbsolutePath();
    }

    static boolean excluded(String path, List<String> excludedPrefixes) {
        String rel = path.startsWith(root()) ? path.substring(root().length()) : path;
        if (rel.startsWith("/")) rel = rel.substring(1);
        // Folder atau file berawalan titik (tersembunyi).
        for (String part : rel.split("/")) if (part.startsWith(".")) return true;
        for (String p : excludedPrefixes) {
            String e = p.startsWith("/") ? p.substring(1) : p;
            if (e.isEmpty()) continue;
            if (rel.equals(e) || rel.startsWith(e.endsWith("/") ? e : e + "/")) return true;
        }
        return false;
    }

    static JSObject fileJson(File f) {
        JSObject o = new JSObject();
        o.put("path", f.getAbsolutePath());
        o.put("name", f.getName());
        o.put("size", f.isFile() ? f.length() : 0);
        o.put("modified", f.lastModified());
        o.put("dir", f.isDirectory());
        return o;
    }

    /** Pencarian lewat MediaStore.Files. Semua filter opsional. */
    static JSArray search(Context ctx, String query, List<String> extensions, String folder, long after, long before, long minSize, String sort, int limit, List<String> excludedPrefixes) {
        ContentResolver cr = ctx.getContentResolver();
        Uri uri = MediaStore.Files.getContentUri("external");
        String[] proj = { MediaStore.Files.FileColumns.DATA, MediaStore.Files.FileColumns.SIZE, MediaStore.Files.FileColumns.DATE_MODIFIED, MediaStore.Files.FileColumns.MIME_TYPE };
        StringBuilder sel = new StringBuilder(MediaStore.Files.FileColumns.SIZE + " > 0");
        List<String> args = new ArrayList<>();
        if (query != null && !query.trim().isEmpty()) {
            for (String word : query.trim().split("\\s+")) {
                sel.append(" AND ").append(MediaStore.Files.FileColumns.DISPLAY_NAME).append(" LIKE ?");
                args.add("%" + word + "%");
            }
        }
        if (extensions != null && !extensions.isEmpty()) {
            sel.append(" AND (");
            for (int i = 0; i < extensions.size(); i++) {
                if (i > 0) sel.append(" OR ");
                sel.append(MediaStore.Files.FileColumns.DISPLAY_NAME).append(" LIKE ?");
                args.add("%." + extensions.get(i));
            }
            sel.append(")");
        }
        if (folder != null && !folder.trim().isEmpty()) {
            sel.append(" AND ").append(MediaStore.Files.FileColumns.DATA).append(" LIKE ?");
            args.add("%/" + folder.trim().replaceAll("^/+|/+$", "") + "/%");
        }
        if (after > 0) {
            sel.append(" AND ").append(MediaStore.Files.FileColumns.DATE_MODIFIED).append(" >= ?");
            args.add(String.valueOf(after / 1000));
        }
        if (before > 0) {
            sel.append(" AND ").append(MediaStore.Files.FileColumns.DATE_MODIFIED).append(" <= ?");
            args.add(String.valueOf(before / 1000));
        }
        if (minSize > 0) {
            sel.append(" AND ").append(MediaStore.Files.FileColumns.SIZE).append(" >= ?");
            args.add(String.valueOf(minSize));
        }
        String order = "size".equals(sort)
            ? MediaStore.Files.FileColumns.SIZE + " DESC"
            : "name".equals(sort)
                ? MediaStore.Files.FileColumns.DISPLAY_NAME + " COLLATE NOCASE ASC"
                : MediaStore.Files.FileColumns.DATE_MODIFIED + " DESC";
        JSArray out = new JSArray();
        try (Cursor c = cr.query(uri, proj, sel.toString(), args.toArray(new String[0]), order)) {
            if (c == null) return out;
            while (c.moveToNext() && out.length() < limit) {
                String path = c.getString(0);
                if (path == null || excluded(path, excludedPrefixes)) continue;
                File f = new File(path);
                if (!f.isFile()) continue;
                JSObject o = fileJson(f);
                o.put("mime", c.getString(3));
                out.put(o);
            }
        }
        return out;
    }

    static JSArray list(String path, List<String> excludedPrefixes) throws IOException {
        File dir = new File(path.isEmpty() ? root() : path);
        if (!dir.isDirectory()) throw new IOException("Bukan folder: " + path);
        File[] items = dir.listFiles();
        JSArray out = new JSArray();
        if (items == null) return out;
        java.util.Arrays.sort(items, (a, b) -> {
            if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
            return a.getName().compareToIgnoreCase(b.getName());
        });
        for (File f : items) {
            if (excluded(f.getAbsolutePath(), excludedPrefixes)) continue;
            out.put(fileJson(f));
            if (out.length() >= 300) break;
        }
        return out;
    }

    static String readBase64(String path, long maxBytes) throws IOException {
        File f = new File(path);
        if (!f.isFile()) throw new IOException("File tidak ditemukan.");
        if (f.length() > maxBytes) throw new IOException("File terlalu besar untuk dibaca.");
        byte[] buf = new byte[(int) f.length()];
        try (InputStream in = new FileInputStream(f)) {
            int off = 0;
            while (off < buf.length) {
                int n = in.read(buf, off, buf.length - off);
                if (n < 0) break;
                off += n;
            }
        }
        return Base64.encodeToString(buf, Base64.NO_WRAP);
    }

    static void writeBase64(String path, String data) throws IOException {
        File f = new File(path);
        File parent = f.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("Folder tidak bisa dibuat.");
        try (OutputStream out = new FileOutputStream(f)) {
            out.write(Base64.decode(data, Base64.DEFAULT));
        }
    }

    static void copy(File from, File to) throws IOException {
        if (from.isDirectory()) {
            if (!to.exists() && !to.mkdirs()) throw new IOException("Folder tidak bisa dibuat: " + to);
            File[] items = from.listFiles();
            if (items != null) for (File f : items) copy(f, new File(to, f.getName()));
            return;
        }
        File parent = to.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("Folder tidak bisa dibuat: " + parent);
        try (InputStream in = new FileInputStream(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        }
        to.setLastModified(from.lastModified());
    }

    static boolean deleteRecursive(File f) {
        if (f.isDirectory()) {
            File[] items = f.listFiles();
            if (items != null) for (File c : items) deleteRecursive(c);
        }
        return f.delete();
    }

    /** Pindah atau ganti nama; jika beda partisi, salin lalu hapus. Tidak pernah menimpa. */
    static void move(File from, File to) throws IOException {
        if (!from.exists()) throw new IOException("Tidak ditemukan: " + from);
        if (to.exists()) throw new IOException("Sudah ada file dengan nama itu: " + to.getName());
        File parent = to.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("Folder tidak bisa dibuat: " + parent);
        if (from.renameTo(to)) return;
        copy(from, to);
        if (!deleteRecursive(from)) throw new IOException("Disalin, tetapi file asal tidak bisa dihapus.");
    }

    static void scan(Context ctx, String... paths) {
        MediaScannerConnection.scanFile(ctx, paths, null, null);
    }

    static JSObject storage() {
        StatFs s = new StatFs(root());
        JSObject o = new JSObject();
        o.put("total", s.getTotalBytes());
        o.put("free", s.getAvailableBytes());
        return o;
    }

    /** MD5 dari ukuran + 64 KB awal + 64 KB akhir: cukup untuk mendeteksi duplikat dengan cepat. */
    static String quickHash(File f) {
        try (RandomAccessFile r = new RandomAccessFile(f, "r")) {
            MessageDigest md = MessageDigest.getInstance("MD5");
            md.update(String.valueOf(f.length()).getBytes());
            byte[] buf = new byte[64 * 1024];
            int n = r.read(buf);
            if (n > 0) md.update(buf, 0, n);
            if (f.length() > buf.length * 2L) {
                r.seek(f.length() - buf.length);
                n = r.read(buf);
                if (n > 0) md.update(buf, 0, n);
            }
            StringBuilder sb = new StringBuilder();
            for (byte b : md.digest()) sb.append(String.format(Locale.ROOT, "%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return null;
        }
    }

    private static JSObject category(String key, List<File> files, int keep) {
        long total = 0;
        for (File f : files) total += f.length();
        files.sort((a, b) -> Long.compare(b.length(), a.length()));
        JSArray items = new JSArray();
        for (int i = 0; i < Math.min(keep, files.size()); i++) items.put(fileJson(files.get(i)));
        JSObject o = new JSObject();
        o.put("key", key);
        o.put("count", files.size());
        o.put("bytes", total);
        o.put("items", items);
        return o;
    }

    /** Kategori yang bisa dibersihkan (15.L): video besar, unduhan lama, APK, screenshot, duplikat. */
    static JSObject analyze(Context ctx, List<String> excludedPrefixes) {
        ContentResolver cr = ctx.getContentResolver();
        Uri uri = MediaStore.Files.getContentUri("external");
        String[] proj = { MediaStore.Files.FileColumns.DATA, MediaStore.Files.FileColumns.SIZE, MediaStore.Files.FileColumns.DATE_MODIFIED };
        List<File> bigVideos = new ArrayList<>();
        List<File> oldDownloads = new ArrayList<>();
        List<File> apks = new ArrayList<>();
        List<File> screenshots = new ArrayList<>();
        Map<Long, List<File>> bySize = new HashMap<>();
        long now = System.currentTimeMillis();
        long sixMonths = 182L * 24 * 3600 * 1000;
        int scanned = 0;
        try (Cursor c = cr.query(uri, proj, MediaStore.Files.FileColumns.SIZE + " > 0", null, null)) {
            if (c != null) {
                while (c.moveToNext()) {
                    String path = c.getString(0);
                    if (path == null || excluded(path, excludedPrefixes)) continue;
                    File f = new File(path);
                    if (!f.isFile()) continue;
                    scanned++;
                    long size = f.length();
                    String lower = path.toLowerCase(Locale.ROOT);
                    if (lower.matches(".*\\.(mp4|mkv|mov|3gp|webm|avi)$") && size >= 200L * 1024 * 1024) bigVideos.add(f);
                    if (lower.endsWith(".apk")) apks.add(f);
                    else if (lower.contains("/download/") && now - f.lastModified() > sixMonths) oldDownloads.add(f);
                    if (lower.contains("/screenshots/")) screenshots.add(f);
                    if (size >= 512 * 1024) {
                        List<File> list = bySize.get(size);
                        if (list == null) {
                            list = new ArrayList<>();
                            bySize.put(size, list);
                        }
                        list.add(f);
                    }
                }
            }
        }
        // Duplikat: ukuran sama, lalu hash cepat sama. Salinan pertama (paling lama) dianggap asli.
        List<File> dupes = new ArrayList<>();
        for (List<File> group : bySize.values()) {
            if (group.size() < 2) continue;
            Map<String, List<File>> byHash = new HashMap<>();
            for (File f : group) {
                String h = quickHash(f);
                if (h == null) continue;
                List<File> l = byHash.get(h);
                if (l == null) {
                    l = new ArrayList<>();
                    byHash.put(h, l);
                }
                l.add(f);
            }
            for (List<File> same : byHash.values()) {
                if (same.size() < 2) continue;
                same.sort((a, b) -> Long.compare(a.lastModified(), b.lastModified()));
                dupes.addAll(same.subList(1, same.size()));
            }
        }
        JSArray cats = new JSArray();
        cats.put(category("bigVideos", bigVideos, 20));
        cats.put(category("oldDownloads", oldDownloads, 30));
        cats.put(category("apks", apks, 30));
        cats.put(category("duplicates", dupes, 40));
        cats.put(category("screenshots", screenshots, 40));
        JSObject o = storage();
        o.put("scanned", scanned);
        o.put("categories", cats);
        return o;
    }
}
