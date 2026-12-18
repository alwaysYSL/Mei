package com.alwaysysl.mei;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Memindahkan indeks antar-aplikasi Mei di HP yang sama (Mei Dev ke Mei rilis). Satu file SQLite berisi
 * tabel `photos` (indeks foto, sama dengan PhotoIndex) dan `files` (indeks isi file dari Dexie, dikirim
 * JS bertahap). File disimpan dan dipilih lewat pemilih file Android, jadi tidak butuh izin tambahan.
 * Nomor foto (MediaStore) sama untuk semua aplikasi di HP yang sama.
 */
final class IndexTransfer {

    private IndexTransfer() {}

    static File exportFile(Context ctx) {
        return new File(ctx.getCacheDir(), "mei-indeks-ekspor.db");
    }

    static File importFile(Context ctx) {
        return new File(ctx.getCacheDir(), "mei-indeks-impor.db");
    }

    private static void ensureFilesTable(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, size INTEGER, modified INTEGER, text TEXT, empty INTEGER, indexed_at INTEGER)");
        db.execSQL("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
    }

    /** Menyalin indeks foto ke file ekspor sementara dan menyiapkan tabel indeks file. */
    static int begin(Context ctx) throws Exception {
        PhotoIndex idx = PhotoIndex.get(ctx);
        File src = new File(idx.getReadableDatabase().getPath());
        File out = exportFile(ctx);
        if (out.exists()) out.delete();
        // Checkpoint WAL agar salinan berisi semua data.
        try (Cursor ck = idx.getWritableDatabase().rawQuery("PRAGMA wal_checkpoint(FULL)", null)) {
            ck.moveToFirst();
        }
        copy(new FileInputStream(src), new FileOutputStream(out));
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(out.getPath(), null, SQLiteDatabase.OPEN_READWRITE)) {
            ensureFilesTable(db);
            ContentValues v = new ContentValues();
            v.put("k", "format");
            v.put("v", "mei-index-1");
            db.insertWithOnConflict("meta", null, v, SQLiteDatabase.CONFLICT_REPLACE);
            try (Cursor c = db.rawQuery("SELECT COUNT(*) FROM photos", null)) {
                return c.moveToFirst() ? c.getInt(0) : 0;
            }
        }
    }

    static void addFiles(Context ctx, JSONArray rows) throws Exception {
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(exportFile(ctx).getPath(), null, SQLiteDatabase.OPEN_READWRITE)) {
            db.beginTransaction();
            try {
                for (int i = 0; i < rows.length(); i++) {
                    JSONObject r = rows.getJSONObject(i);
                    ContentValues v = new ContentValues();
                    v.put("path", r.optString("path"));
                    v.put("size", r.optLong("size"));
                    v.put("modified", r.optLong("modified"));
                    v.put("text", r.optString("text"));
                    v.put("empty", r.optBoolean("empty") ? 1 : 0);
                    v.put("indexed_at", r.optLong("indexedAt"));
                    db.insertWithOnConflict("files", null, v, SQLiteDatabase.CONFLICT_REPLACE);
                }
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
        }
    }

    static void writeTo(Context ctx, Uri uri) throws Exception {
        OutputStream out = ctx.getContentResolver().openOutputStream(uri, "wt");
        if (out == null) throw new Exception("File tujuan tidak bisa ditulis.");
        copy(new FileInputStream(exportFile(ctx)), out);
        exportFile(ctx).delete();
    }

    /** Menyalin file pilihan pengguna, memeriksa formatnya, lalu menggabungkan indeks foto. */
    static JSObject readFrom(Context ctx, Uri uri) throws Exception {
        File tmp = importFile(ctx);
        InputStream in = ctx.getContentResolver().openInputStream(uri);
        if (in == null) throw new Exception("File tidak bisa dibuka.");
        copy(in, new FileOutputStream(tmp));
        int photos = 0;
        int files = 0;
        try (SQLiteDatabase src = SQLiteDatabase.openDatabase(tmp.getPath(), null, SQLiteDatabase.OPEN_READONLY)) {
            boolean ok = false;
            try (Cursor c = src.rawQuery("SELECT v FROM meta WHERE k = 'format'", null)) {
                ok = c.moveToFirst() && "mei-index-1".equals(c.getString(0));
            } catch (Exception e) {
                ok = false;
            }
            if (!ok) throw new Exception("File ini bukan ekspor indeks Mei.");
            SQLiteDatabase dst = PhotoIndex.get(ctx).getWritableDatabase();
            String[] cols = { "id", "path", "name", "album", "taken", "modified", "size", "width", "height", "text", "labels", "search", "failed", "indexed_at" };
            dst.beginTransaction();
            try (Cursor c = src.query("photos", cols, null, null, null, null, null)) {
                while (c.moveToNext()) {
                    ContentValues v = new ContentValues();
                    v.put("id", c.getLong(0));
                    v.put("path", c.getString(1));
                    v.put("name", c.getString(2));
                    v.put("album", c.getString(3));
                    v.put("taken", c.getLong(4));
                    v.put("modified", c.getLong(5));
                    v.put("size", c.getLong(6));
                    v.put("width", c.getInt(7));
                    v.put("height", c.getInt(8));
                    v.put("text", c.getString(9));
                    v.put("labels", c.getString(10));
                    v.put("search", c.getString(11));
                    v.put("failed", c.getInt(12));
                    v.put("indexed_at", c.getLong(13));
                    dst.insertWithOnConflict("photos", null, v, SQLiteDatabase.CONFLICT_REPLACE);
                    photos++;
                }
                dst.setTransactionSuccessful();
            } finally {
                dst.endTransaction();
            }
            try (Cursor c = src.rawQuery("SELECT COUNT(*) FROM files", null)) {
                if (c.moveToFirst()) files = c.getInt(0);
            }
        }
        JSObject r = new JSObject();
        r.put("photos", photos);
        r.put("files", files);
        return r;
    }

    /** Indeks isi file dari file impor, bertahap untuk Dexie. */
    static JSArray readFiles(Context ctx, int offset, int limit) {
        JSArray out = new JSArray();
        try (SQLiteDatabase src = SQLiteDatabase.openDatabase(importFile(ctx).getPath(), null, SQLiteDatabase.OPEN_READONLY);
             Cursor c = src.rawQuery("SELECT path, size, modified, text, empty, indexed_at FROM files ORDER BY path LIMIT ? OFFSET ?", new String[] { String.valueOf(limit), String.valueOf(offset) })) {
            while (c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("path", c.getString(0));
                o.put("size", c.getLong(1));
                o.put("modified", c.getLong(2));
                o.put("text", c.getString(3));
                o.put("empty", c.getInt(4) == 1);
                o.put("indexedAt", c.getLong(5));
                out.put(o);
            }
        }
        return out;
    }

    static void finishImport(Context ctx) {
        importFile(ctx).delete();
    }

    private static void copy(InputStream in, OutputStream out) throws Exception {
        try (InputStream i = in; OutputStream o = out) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = i.read(buf)) > 0) o.write(buf, 0, n);
        }
    }
}
