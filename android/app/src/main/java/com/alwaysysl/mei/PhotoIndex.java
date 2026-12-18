package com.alwaysysl.mei;

import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Size;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.label.ImageLabel;
import com.google.mlkit.vision.label.ImageLabeler;
import com.google.mlkit.vision.label.ImageLabeling;
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Indeks foto v1.6 (docs/BLUEPRINT.md 15.O): teks di foto (OCR) dan label objek dari ML Kit lewat
 * Google Play Services, disimpan di SQLite milik Mei (hanya di HP, tidak ikut cadangan). Diisi oleh
 * PhotoIndexWorker saat HP diisi daya, atau sebentar saat Mei mencari dan indeks belum lengkap.
 * Foto yang sudah diindeks tidak dibaca ulang kecuali berubah.
 */
final class PhotoIndex extends SQLiteOpenHelper {

    static final String PREFS = "mei-photo-index";
    private static PhotoIndex instance;
    private static final Object LOCK = new Object();
    private static TextRecognizer ocr;
    private static ImageLabeler labeler;

    private PhotoIndex(Context ctx) {
        super(ctx.getApplicationContext(), "mei-photo-index.db", null, 1);
    }

    static synchronized PhotoIndex get(Context ctx) {
        if (instance == null) instance = new PhotoIndex(ctx);
        return instance;
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE photos (id INTEGER PRIMARY KEY, path TEXT, name TEXT, album TEXT, taken INTEGER, modified INTEGER, size INTEGER, width INTEGER, height INTEGER, text TEXT, labels TEXT, search TEXT, failed INTEGER DEFAULT 0, indexed_at INTEGER)");
        db.execSQL("CREATE INDEX photos_taken ON photos(taken)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldV, int newV) {}

    // ---- Pengaturan dari JS (folder dikecualikan, nyala/jeda) ----

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static List<String> excluded(Context ctx) {
        String raw = prefs(ctx).getString("excluded", "Android/data\nAndroid/obb");
        List<String> out = new ArrayList<>();
        for (String s : raw.split("\n")) if (!s.trim().isEmpty()) out.add(s.trim());
        return out;
    }

    // ---- Analisis satu foto ----

    private static synchronized void ensureModels() {
        if (ocr == null) ocr = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        if (labeler == null) labeler = ImageLabeling.getClient(new ImageLabelerOptions.Builder().setConfidenceThreshold(0.6f).build());
    }

    private static Bitmap load(Context ctx, long id) throws Exception {
        Uri uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return ctx.getContentResolver().loadThumbnail(uri, new Size(1280, 1280), null);
        Bitmap b = MediaStore.Images.Media.getBitmap(ctx.getContentResolver(), uri);
        int max = Math.max(b.getWidth(), b.getHeight());
        if (max <= 1280) return b;
        float k = 1280f / max;
        return Bitmap.createScaledBitmap(b, Math.round(b.getWidth() * k), Math.round(b.getHeight() * k), true);
    }

    /** Teks (maks. 2000 karakter) dan label "Dog:0.93,Grass:0.71". Melempar jika model belum siap. */
    static String[] analyze(Context ctx, long id) throws Exception {
        ensureModels();
        Bitmap bmp = load(ctx, id);
        if (bmp == null) throw new Exception("Foto tidak bisa dibuka.");
        InputImage img = InputImage.fromBitmap(bmp, 0);
        Text t = Tasks.await(ocr.process(img), 30, TimeUnit.SECONDS);
        List<ImageLabel> ls = Tasks.await(labeler.process(img), 30, TimeUnit.SECONDS);
        String text = t.getText() == null ? "" : t.getText().replaceAll("[ \\t]+", " ").trim();
        if (text.length() > 2000) text = text.substring(0, 2000);
        StringBuilder labels = new StringBuilder();
        for (ImageLabel l : ls) {
            if (labels.length() > 0) labels.append(',');
            labels.append(l.getText()).append(':').append(String.format(Locale.ROOT, "%.2f", l.getConfidence()));
        }
        return new String[] { text, labels.toString() };
    }

    static boolean modelMissing(Exception e) {
        String m = String.valueOf(e.getMessage()).toLowerCase(Locale.ROOT);
        return m.contains("waiting for") || m.contains("download") || m.contains("unavailable") || m.contains("module");
    }

    // ---- Daftar foto yang perlu diindeks ----

    static final class Item {
        long id;
        String path;
        String name;
        String album;
        long taken;
        long modified;
        long size;
        int width;
        int height;
    }

    /** Foto di galeri (terbaru dulu), di luar folder dikecualikan. */
    static List<Item> gallery(Context ctx, long after, long before, String album) {
        String[] proj = { MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DATA, MediaStore.MediaColumns.DISPLAY_NAME, "bucket_display_name", "datetaken", MediaStore.MediaColumns.DATE_MODIFIED, MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.WIDTH, MediaStore.MediaColumns.HEIGHT };
        StringBuilder sel = new StringBuilder("1=1");
        List<String> args = new ArrayList<>();
        if (album != null && !album.isEmpty()) {
            sel.append(" AND bucket_display_name LIKE ?");
            args.add("%" + album + "%");
        }
        if (after > 0) {
            sel.append(" AND ").append(MediaStore.MediaColumns.DATE_MODIFIED).append(" >= ?");
            args.add(String.valueOf(after / 1000));
        }
        if (before > 0) {
            sel.append(" AND ").append(MediaStore.MediaColumns.DATE_MODIFIED).append(" <= ?");
            args.add(String.valueOf(before / 1000));
        }
        List<String> ex = excluded(ctx);
        List<Item> out = new ArrayList<>();
        try (Cursor c = ctx.getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, proj, sel.toString(), args.toArray(new String[0]), MediaStore.MediaColumns.DATE_MODIFIED + " DESC")) {
            if (c == null) return out;
            while (c.moveToNext()) {
                String path = c.getString(1);
                if (path == null || PhoneFiles.excluded(path, ex)) continue;
                Item it = new Item();
                it.id = c.getLong(0);
                it.path = path;
                it.name = c.getString(2);
                it.album = c.getString(3);
                long taken = c.getLong(4);
                it.modified = c.getLong(5) * 1000;
                it.taken = taken > 0 ? taken : it.modified;
                it.size = c.getLong(6);
                it.width = c.getInt(7);
                it.height = c.getInt(8);
                out.add(it);
            }
        }
        return out;
    }

    /** id → modified untuk foto yang sudah diindeks (atau gagal permanen). */
    private Map<Long, Long> done() {
        Map<Long, Long> m = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id, modified FROM photos", null)) {
            while (c.moveToNext()) m.put(c.getLong(0), c.getLong(1));
        }
        return m;
    }

    List<Item> pending(List<Item> all) {
        Map<Long, Long> d = done();
        List<Item> out = new ArrayList<>();
        for (Item it : all) {
            Long m = d.get(it.id);
            if (m == null || m != it.modified) out.add(it);
        }
        return out;
    }

    private void save(Item it, String text, String labels, boolean failed) {
        ContentValues v = new ContentValues();
        v.put("id", it.id);
        v.put("path", it.path);
        v.put("name", it.name);
        v.put("album", it.album);
        v.put("taken", it.taken);
        v.put("modified", it.modified);
        v.put("size", it.size);
        v.put("width", it.width);
        v.put("height", it.height);
        v.put("text", text);
        v.put("labels", labels);
        v.put("search", (text + " " + labels.replaceAll(":[0-9.]+", "")).toLowerCase(Locale.ROOT));
        v.put("failed", failed ? 1 : 0);
        v.put("indexed_at", System.currentTimeMillis());
        getWritableDatabase().insertWithOnConflict("photos", null, v, SQLiteDatabase.CONFLICT_REPLACE);
    }

    /** Membuang foto yang sudah tidak ada di galeri. */
    void prune(List<Item> all) {
        Set<Long> live = new HashSet<>();
        for (Item it : all) live.add(it.id);
        List<Long> gone = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id FROM photos", null)) {
            while (c.moveToNext()) if (!live.contains(c.getLong(0))) gone.add(c.getLong(0));
        }
        SQLiteDatabase db = getWritableDatabase();
        for (Long id : gone) db.delete("photos", "id = ?", new String[] { String.valueOf(id) });
    }

    interface StopCheck {
        boolean stop();
    }

    /**
     * Mengindeks foto yang belum terindeks sampai `stop` true atau batas waktu. Mengembalikan jumlah
     * yang diindeks, atau -1 jika model ML Kit belum siap (masih diunduh Play Services).
     */
    int run(Context ctx, List<Item> todo, long untilMs, StopCheck stop) {
        synchronized (LOCK) {
            int n = 0;
            for (Item it : todo) {
                if (System.currentTimeMillis() > untilMs || (stop != null && stop.stop())) break;
                if (!new File(it.path).exists()) continue;
                try {
                    String[] r = analyze(ctx, it.id);
                    save(it, r[0], r[1], false);
                    n++;
                } catch (Exception e) {
                    if (modelMissing(e)) return n == 0 ? -1 : n;
                    // Foto rusak atau format tidak didukung: dicatat agar tidak dicoba terus.
                    save(it, "", "", true);
                }
            }
            return n;
        }
    }

    // ---- Status dan pencarian ----

    JSObject status(Context ctx) {
        List<Item> all = gallery(ctx, 0, 0, "");
        Map<Long, Long> d = done();
        int indexed = 0;
        for (Item it : all) {
            Long m = d.get(it.id);
            if (m != null && m == it.modified) indexed++;
        }
        JSObject o = new JSObject();
        o.put("total", all.size());
        o.put("indexed", indexed);
        o.put("enabled", prefs(ctx).getBoolean("enabled", true));
        o.put("running", prefs(ctx).getLong("runningSince", 0) > System.currentTimeMillis() - 11 * 60_000L);
        o.put("lastRun", prefs(ctx).getLong("lastRun", 0));
        o.put("modelMissing", prefs(ctx).getBoolean("modelMissing", false));
        long bytes = new File(getReadableDatabase().getPath()).length();
        o.put("bytes", bytes);
        return o;
    }

    void clear() {
        getWritableDatabase().delete("photos", null, null);
    }

    private static String snippet(String text, List<String> terms) {
        if (text == null || text.isEmpty()) return "";
        String flat = text.replaceAll("\\s+", " ");
        String low = flat.toLowerCase(Locale.ROOT);
        int at = -1;
        for (String t : terms) {
            int i = low.indexOf(t);
            if (i >= 0 && (at < 0 || i < at)) at = i;
        }
        if (at < 0) at = 0;
        int from = Math.max(0, at - 30);
        int to = Math.min(flat.length(), at + 90);
        return (from > 0 ? "…" : "") + flat.substring(from, to).trim() + (to < flat.length() ? "…" : "");
    }

    /**
     * Foto yang memuat semua `text` (tulisan) dan salah satu `labels` (objek, bahasa Inggris).
     * Diurutkan dari yang terbaru.
     */
    JSArray search(List<String> textTerms, List<String> labelTerms, long after, long before, String album, int limit) {
        StringBuilder sel = new StringBuilder("failed = 0");
        List<String> args = new ArrayList<>();
        for (String t : textTerms) {
            sel.append(" AND lower(text) LIKE ?");
            args.add("%" + t + "%");
        }
        if (!labelTerms.isEmpty()) {
            sel.append(" AND (");
            for (int i = 0; i < labelTerms.size(); i++) {
                if (i > 0) sel.append(" OR ");
                sel.append("lower(labels) LIKE ?");
                args.add("%" + labelTerms.get(i) + "%");
            }
            sel.append(")");
        }
        if (after > 0) {
            sel.append(" AND taken >= ?");
            args.add(String.valueOf(after));
        }
        if (before > 0) {
            sel.append(" AND taken <= ?");
            args.add(String.valueOf(before));
        }
        if (album != null && !album.isEmpty()) {
            sel.append(" AND album LIKE ?");
            args.add("%" + album + "%");
        }
        JSArray out = new JSArray();
        try (Cursor c = getReadableDatabase().query("photos", new String[] { "id", "path", "name", "album", "taken", "size", "width", "height", "text", "labels" }, sel.toString(), args.toArray(new String[0]), null, null, "taken DESC", String.valueOf(limit))) {
            while (c.moveToNext()) {
                if (!new File(c.getString(1)).exists()) continue;
                JSObject o = new JSObject();
                o.put("id", c.getLong(0));
                o.put("path", c.getString(1));
                o.put("name", c.getString(2));
                o.put("album", c.getString(3));
                o.put("taken", c.getLong(4));
                o.put("size", c.getLong(5));
                o.put("width", c.getInt(6));
                o.put("height", c.getInt(7));
                o.put("video", false);
                o.put("ocr", snippet(c.getString(8), textTerms));
                o.put("text", c.getString(8));
                JSArray ls = new JSArray();
                String raw = c.getString(9);
                if (raw != null && !raw.isEmpty()) for (String l : Arrays.asList(raw.split(","))) ls.put(l.split(":")[0]);
                o.put("labels", ls);
                out.put(o);
            }
        }
        return out;
    }
}
