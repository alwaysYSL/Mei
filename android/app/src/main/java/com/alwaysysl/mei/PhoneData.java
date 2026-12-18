package com.alwaysysl.mei;

import android.content.ContentProviderOperation;
import android.content.ContentProviderResult;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.provider.CalendarContract;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Size;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;

/** Galeri, kalender, dan kontak (docs/BLUEPRINT.md 15.G). Semua lewat ContentResolver. */
final class PhoneData {

    private PhoneData() {}

    // ---- Galeri ----

    static JSArray media(Context ctx, String type, String album, String query, long after, long before, int limit) {
        ContentResolver cr = ctx.getContentResolver();
        List<Uri> uris = new ArrayList<>();
        if (!"video".equals(type)) uris.add(MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
        if (!"image".equals(type)) uris.add(MediaStore.Video.Media.EXTERNAL_CONTENT_URI);
        List<JSObject> all = new ArrayList<>();
        for (Uri uri : uris) {
            boolean video = uri.equals(MediaStore.Video.Media.EXTERNAL_CONTENT_URI);
            String[] proj = { MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DATA, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DATE_MODIFIED, "bucket_display_name", "datetaken", MediaStore.MediaColumns.WIDTH, MediaStore.MediaColumns.HEIGHT };
            StringBuilder sel = new StringBuilder("1=1");
            List<String> args = new ArrayList<>();
            if (album != null && !album.isEmpty()) {
                sel.append(" AND bucket_display_name LIKE ?");
                args.add("%" + album + "%");
            }
            if (query != null && !query.isEmpty()) {
                sel.append(" AND ").append(MediaStore.MediaColumns.DISPLAY_NAME).append(" LIKE ?");
                args.add("%" + query + "%");
            }
            if (after > 0) {
                sel.append(" AND ").append(MediaStore.MediaColumns.DATE_MODIFIED).append(" >= ?");
                args.add(String.valueOf(after / 1000));
            }
            if (before > 0) {
                sel.append(" AND ").append(MediaStore.MediaColumns.DATE_MODIFIED).append(" <= ?");
                args.add(String.valueOf(before / 1000));
            }
            try (Cursor c = cr.query(uri, proj, sel.toString(), args.toArray(new String[0]), MediaStore.MediaColumns.DATE_MODIFIED + " DESC")) {
                if (c == null) continue;
                while (c.moveToNext() && all.size() < limit * 2) {
                    JSObject o = new JSObject();
                    o.put("id", c.getLong(0));
                    o.put("path", c.getString(1));
                    o.put("name", c.getString(2));
                    o.put("size", c.getLong(3));
                    long taken = c.getLong(6);
                    o.put("taken", taken > 0 ? taken : c.getLong(4) * 1000);
                    o.put("album", c.getString(5));
                    o.put("width", c.getInt(7));
                    o.put("height", c.getInt(8));
                    o.put("video", video);
                    all.add(o);
                }
            }
        }
        all.sort((a, b) -> Long.compare(b.optLong("taken"), a.optLong("taken")));
        JSArray out = new JSArray();
        for (int i = 0; i < Math.min(limit, all.size()); i++) out.put(all.get(i));
        return out;
    }

    static JSArray albums(Context ctx) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        try (Cursor c = ctx.getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, new String[] { "bucket_display_name" }, null, null, MediaStore.MediaColumns.DATE_MODIFIED + " DESC")) {
            if (c != null) while (c.moveToNext()) {
                String b = c.getString(0);
                if (b == null) continue;
                Integer n = counts.get(b);
                counts.put(b, n == null ? 1 : n + 1);
            }
        }
        JSArray out = new JSArray();
        for (Map.Entry<String, Integer> e : counts.entrySet()) {
            JSObject o = new JSObject();
            o.put("name", e.getKey());
            o.put("count", e.getValue());
            out.put(o);
        }
        return out;
    }

    /** Thumbnail JPEG (base64) untuk grid galeri. */
    static String thumbnail(Context ctx, long id, boolean video, int size) throws Exception {
        Uri uri = ContentUris.withAppendedId(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
        Bitmap bmp;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            bmp = ctx.getContentResolver().loadThumbnail(uri, new Size(size, size), null);
        } else {
            bmp = video
                ? MediaStore.Video.Thumbnails.getThumbnail(ctx.getContentResolver(), id, MediaStore.Video.Thumbnails.MINI_KIND, null)
                : MediaStore.Images.Thumbnails.getThumbnail(ctx.getContentResolver(), id, MediaStore.Images.Thumbnails.MINI_KIND, null);
        }
        if (bmp == null) throw new Exception("Thumbnail tidak tersedia.");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.JPEG, 80, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    // ---- Kalender ----

    static JSArray calendars(Context ctx) {
        JSArray out = new JSArray();
        String[] proj = { CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.IS_PRIMARY, CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.CALENDAR_COLOR };
        try (Cursor c = ctx.getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, proj, CalendarContract.Calendars.VISIBLE + " = 1", null, null)) {
            if (c != null) while (c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("id", c.getLong(0));
                o.put("name", c.getString(1));
                o.put("writable", c.getInt(2) >= CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR);
                o.put("primary", c.getInt(3) == 1);
                o.put("account", c.getString(4));
                o.put("color", c.getInt(5));
                out.put(o);
            }
        }
        return out;
    }

    static JSArray events(Context ctx, long start, long end, String query) {
        Uri.Builder b = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(b, start);
        ContentUris.appendId(b, end);
        String[] proj = { CalendarContract.Instances.EVENT_ID, CalendarContract.Instances.TITLE, CalendarContract.Instances.BEGIN, CalendarContract.Instances.END, CalendarContract.Instances.ALL_DAY, CalendarContract.Instances.EVENT_LOCATION, CalendarContract.Instances.CALENDAR_DISPLAY_NAME, CalendarContract.Instances.DISPLAY_COLOR, CalendarContract.Instances.DESCRIPTION, CalendarContract.Instances.CALENDAR_ID, CalendarContract.Instances.RRULE };
        String sel = query != null && !query.isEmpty() ? CalendarContract.Instances.TITLE + " LIKE ?" : null;
        String[] args = sel != null ? new String[] { "%" + query + "%" } : null;
        JSArray out = new JSArray();
        try (Cursor c = ctx.getContentResolver().query(b.build(), proj, sel, args, CalendarContract.Instances.BEGIN + " ASC")) {
            if (c != null) while (c.moveToNext() && out.length() < 200) {
                JSObject o = new JSObject();
                o.put("id", c.getLong(0));
                o.put("title", c.getString(1));
                o.put("start", c.getLong(2));
                o.put("end", c.getLong(3));
                o.put("allDay", c.getInt(4) == 1);
                o.put("location", c.getString(5));
                o.put("calendar", c.getString(6));
                o.put("color", c.getInt(7));
                String d = c.getString(8);
                o.put("description", d != null && d.length() > 300 ? d.substring(0, 300) : d);
                o.put("calendarId", c.getLong(9));
                String rr = c.getString(10);
                o.put("recurring", rr != null && !rr.isEmpty());
                if (rr != null && !rr.isEmpty()) o.put("rrule", rr);
                out.put(o);
            }
        }
        return out;
    }

    static JSObject event(Context ctx, long id) {
        String[] proj = { CalendarContract.Events.TITLE, CalendarContract.Events.DTSTART, CalendarContract.Events.DTEND, CalendarContract.Events.ALL_DAY, CalendarContract.Events.EVENT_LOCATION, CalendarContract.Events.DESCRIPTION, CalendarContract.Events.CALENDAR_ID, CalendarContract.Events.RRULE, CalendarContract.Events.DURATION };
        try (Cursor c = ctx.getContentResolver().query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), proj, null, null, null)) {
            if (c == null || !c.moveToFirst()) return null;
            JSObject o = new JSObject();
            o.put("id", id);
            o.put("title", c.getString(0));
            o.put("start", c.getLong(1));
            o.put("end", c.getLong(2));
            o.put("allDay", c.getInt(3) == 1);
            o.put("location", c.getString(4));
            o.put("description", c.getString(5));
            o.put("calendarId", c.getLong(6));
            if (c.getString(7) != null) o.put("rrule", c.getString(7));
            if (c.getString(8) != null) o.put("duration", c.getString(8));
            return o;
        }
    }

    private static ContentValues eventValues(JSObject e) {
        ContentValues v = new ContentValues();
        if (e.has("title")) v.put(CalendarContract.Events.TITLE, e.getString("title"));
        boolean allDay = e.optBoolean("allDay", false);
        if (e.has("start")) v.put(CalendarContract.Events.DTSTART, e.optLong("start"));
        if (e.has("end")) v.put(CalendarContract.Events.DTEND, e.optLong("end"));
        if (e.has("allDay")) v.put(CalendarContract.Events.ALL_DAY, allDay ? 1 : 0);
        v.put(CalendarContract.Events.EVENT_TIMEZONE, allDay ? "UTC" : TimeZone.getDefault().getID());
        // Acara berulang (v1.5): Android memakai RRULE + DURATION, bukan DTEND.
        if (e.has("rrule")) {
            String rr = e.getString("rrule");
            if (rr == null || rr.isEmpty()) {
                v.putNull(CalendarContract.Events.RRULE);
                v.putNull(CalendarContract.Events.DURATION);
            } else {
                long start = e.optLong("start", 0);
                long end = e.optLong("end", 0);
                long secs = Math.max(60, (end - start) / 1000);
                v.put(CalendarContract.Events.RRULE, rr);
                v.put(CalendarContract.Events.DURATION, allDay ? "P" + Math.max(1, secs / 86400) + "D" : "PT" + secs + "S");
                v.putNull(CalendarContract.Events.DTEND);
            }
        }
        if (e.has("location")) v.put(CalendarContract.Events.EVENT_LOCATION, e.getString("location"));
        if (e.has("description")) v.put(CalendarContract.Events.DESCRIPTION, e.getString("description"));
        return v;
    }

    static long insertEvent(Context ctx, long calendarId, JSObject e) throws Exception {
        ContentValues v = eventValues(e);
        v.put(CalendarContract.Events.CALENDAR_ID, calendarId);
        Uri uri = ctx.getContentResolver().insert(CalendarContract.Events.CONTENT_URI, v);
        if (uri == null) throw new Exception("Acara tidak bisa ditambahkan.");
        return ContentUris.parseId(uri);
    }

    static void updateEvent(Context ctx, long id, JSObject e) throws Exception {
        int n = ctx.getContentResolver().update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), eventValues(e), null, null);
        if (n == 0) throw new Exception("Acara tidak ditemukan.");
    }

    static void deleteEvent(Context ctx, long id) throws Exception {
        int n = ctx.getContentResolver().delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), null, null);
        if (n == 0) throw new Exception("Acara tidak ditemukan.");
    }

    /** Membatalkan satu kejadian acara berulang lewat event pengecualian. Mengembalikan id pengecualian. */
    static long cancelInstance(Context ctx, long id, long begin) throws Exception {
        ContentValues v = new ContentValues();
        v.put(CalendarContract.Events.ORIGINAL_INSTANCE_TIME, begin);
        v.put(CalendarContract.Events.STATUS, CalendarContract.Events.STATUS_CANCELED);
        Uri uri = ctx.getContentResolver().insert(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_EXCEPTION_URI, id), v);
        if (uri == null) throw new Exception("Kejadian acara tidak bisa dibatalkan.");
        return ContentUris.parseId(uri);
    }

    // ---- Kontak ----

    static JSArray contacts(Context ctx, String query, int limit, long byId) {
        Uri uri = byId > 0 ? ContactsContract.Contacts.CONTENT_URI : Uri.withAppendedPath(ContactsContract.Contacts.CONTENT_FILTER_URI, Uri.encode(query == null ? "" : query));
        String[] proj = { ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY };
        JSArray out = new JSArray();
        ContentResolver cr = ctx.getContentResolver();
        String sel = byId > 0 ? ContactsContract.Contacts._ID + " = ?" : null;
        String[] selArgs = byId > 0 ? new String[] { String.valueOf(byId) } : null;
        try (Cursor c = cr.query(uri, proj, sel, selArgs, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY + " ASC")) {
            if (c != null) while (c.moveToNext() && out.length() < limit) {
                long id = c.getLong(0);
                JSObject o = new JSObject();
                o.put("id", id);
                o.put("name", c.getString(1));
                JSArray phones = new JSArray();
                try (Cursor p = cr.query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI, new String[] { ContactsContract.CommonDataKinds.Phone.NUMBER }, ContactsContract.CommonDataKinds.Phone.CONTACT_ID + " = ?", new String[] { String.valueOf(id) }, null)) {
                    if (p != null) while (p.moveToNext()) phones.put(p.getString(0));
                }
                JSArray emails = new JSArray();
                try (Cursor m = cr.query(ContactsContract.CommonDataKinds.Email.CONTENT_URI, new String[] { ContactsContract.CommonDataKinds.Email.ADDRESS }, ContactsContract.CommonDataKinds.Email.CONTACT_ID + " = ?", new String[] { String.valueOf(id) }, null)) {
                    if (m != null) while (m.moveToNext()) emails.put(m.getString(0));
                }
                o.put("phones", phones);
                o.put("emails", emails);
                try (Cursor nt = cr.query(ContactsContract.Data.CONTENT_URI, new String[] { ContactsContract.CommonDataKinds.Note.NOTE }, ContactsContract.Data.CONTACT_ID + " = ? AND " + ContactsContract.Data.MIMETYPE + " = ?", new String[] { String.valueOf(id), ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE }, null)) {
                    if (nt != null && nt.moveToFirst() && nt.getString(0) != null) o.put("note", nt.getString(0));
                }
                out.put(o);
            }
        }
        return out;
    }

    // ---- Kontak: tambah dan ubah (v1.5). Mei tidak pernah menghapus kontak, kecuali mengurungkan
    // kontak yang baru saja ia buat. ----

    private static ContentProviderOperation.Builder dataInsert(long rawId) {
        ContentProviderOperation.Builder b = ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI);
        return rawId >= 0 ? b.withValue(ContactsContract.Data.RAW_CONTACT_ID, rawId) : b.withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0);
    }

    /** Mengembalikan id raw contact baru. */
    static long insertContact(Context ctx, String name, List<String> phones, List<String> emails, String note) throws Exception {
        ArrayList<ContentProviderOperation> ops = new ArrayList<>();
        ops.add(ContentProviderOperation.newInsert(ContactsContract.RawContacts.CONTENT_URI)
            .withValue(ContactsContract.RawContacts.ACCOUNT_TYPE, null)
            .withValue(ContactsContract.RawContacts.ACCOUNT_NAME, null)
            .build());
        ops.add(dataInsert(-1).withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE)
            .withValue(ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, name).build());
        for (String p : phones) ops.add(dataInsert(-1).withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE)
            .withValue(ContactsContract.CommonDataKinds.Phone.NUMBER, p)
            .withValue(ContactsContract.CommonDataKinds.Phone.TYPE, ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE).build());
        for (String m : emails) ops.add(dataInsert(-1).withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE)
            .withValue(ContactsContract.CommonDataKinds.Email.ADDRESS, m).build());
        if (note != null && !note.isEmpty()) ops.add(dataInsert(-1).withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE)
            .withValue(ContactsContract.CommonDataKinds.Note.NOTE, note).build());
        ContentProviderResult[] res = ctx.getContentResolver().applyBatch(ContactsContract.AUTHORITY, ops);
        if (res.length == 0 || res[0].uri == null) throw new Exception("Kontak tidak bisa ditambahkan.");
        return ContentUris.parseId(res[0].uri);
    }

    static void deleteRawContact(Context ctx, long rawId) throws Exception {
        Uri uri = ContentUris.withAppendedId(ContactsContract.RawContacts.CONTENT_URI, rawId).buildUpon()
            .appendQueryParameter(ContactsContract.CALLER_IS_SYNCADAPTER, "true").build();
        ctx.getContentResolver().delete(uri, null, null);
    }

    /** Raw contact milik kontak ini yang boleh ditulis (bukan dari akun hanya-baca). */
    private static List<Long> writableRawIds(Context ctx, long contactId) throws Exception {
        List<Long> all = new ArrayList<>();
        List<Long> writable = new ArrayList<>();
        String[] proj = { ContactsContract.RawContacts._ID, ContactsContract.RawContacts.RAW_CONTACT_IS_READ_ONLY, ContactsContract.RawContacts.DELETED };
        try (Cursor c = ctx.getContentResolver().query(ContactsContract.RawContacts.CONTENT_URI, proj, ContactsContract.RawContacts.CONTACT_ID + " = ?", new String[] { String.valueOf(contactId) }, null)) {
            if (c != null) while (c.moveToNext()) {
                if (c.getInt(2) == 1) continue;
                all.add(c.getLong(0));
                if (c.getInt(1) == 0) writable.add(c.getLong(0));
            }
        }
        if (all.isEmpty()) throw new Exception("Kontak dengan id " + contactId + " tidak ditemukan. Cari ulang kontaknya.");
        if (writable.isEmpty()) throw new Exception("Kontak ini berasal dari akun yang hanya bisa dibaca (misalnya SIM atau aplikasi lain), jadi tidak bisa diubah dari Mei. Ubah lewat aplikasi Kontak.");
        return writable;
    }

    private static String inList(List<Long> ids) {
        StringBuilder sb = new StringBuilder();
        for (Long id : ids) {
            if (sb.length() > 0) sb.append(',');
            sb.append(id);
        }
        return sb.toString();
    }

    /** Id baris data dengan jenis ini di raw contact yang bisa ditulis (opsional: hanya nilai tertentu). */
    private static List<Long> dataIds(Context ctx, List<Long> raw, String mime, String column, String value) {
        List<Long> out = new ArrayList<>();
        String sel = ContactsContract.Data.RAW_CONTACT_ID + " IN (" + inList(raw) + ") AND " + ContactsContract.Data.MIMETYPE + " = ?";
        try (Cursor c = ctx.getContentResolver().query(ContactsContract.Data.CONTENT_URI, new String[] { ContactsContract.Data._ID, column }, sel, new String[] { mime }, null)) {
            if (c != null) while (c.moveToNext()) {
                String v = c.getString(1);
                if (value == null || value.equals(v) || (v != null && digits(v).length() > 0 && digits(v).equals(digits(value)))) out.add(c.getLong(0));
            }
        }
        return out;
    }

    private static String digits(String s) {
        return s.replaceAll("[^0-9+]", "");
    }

    /**
     * Mengubah satu bidang kontak. kind: name | phone | email | note. oldValue null = tambah baru
     * (untuk phone/email) atau ganti/isi (untuk name/note). newValue kosong = hapus nilai itu.
     * Hanya raw contact yang bisa ditulis yang diubah; kontak yang seluruhnya hanya-baca ditolak.
     */
    static void updateContact(Context ctx, long contactId, String kind, String oldValue, String newValue) throws Exception {
        String mime;
        String column;
        switch (kind) {
            case "name": mime = ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE; column = ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME; break;
            case "phone": mime = ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE; column = ContactsContract.CommonDataKinds.Phone.NUMBER; break;
            case "email": mime = ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE; column = ContactsContract.CommonDataKinds.Email.ADDRESS; break;
            case "note": mime = ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE; column = ContactsContract.CommonDataKinds.Note.NOTE; break;
            default: throw new Exception("Bidang kontak tidak dikenal.");
        }
        ContentResolver cr = ctx.getContentResolver();
        List<Long> raw = writableRawIds(ctx, contactId);
        boolean multi = "phone".equals(kind) || "email".equals(kind);
        if (newValue == null || newValue.isEmpty()) {
            if (oldValue == null) return;
            for (Long id : dataIds(ctx, raw, mime, column, oldValue)) cr.delete(ContentUris.withAppendedId(ContactsContract.Data.CONTENT_URI, id), null, null);
            return;
        }
        List<Long> targets = multi && oldValue == null ? new ArrayList<>() : dataIds(ctx, raw, mime, column, multi ? oldValue : null);
        if (multi && oldValue != null && targets.isEmpty()) throw new Exception("Nilai lama tidak ditemukan di kontak yang bisa diubah.");
        if (!targets.isEmpty()) {
            ContentValues v = new ContentValues();
            v.put(column, newValue);
            if ("name".equals(kind)) {
                // Bagian nama lama dikosongkan agar Android menyusun ulang dari nama baru, bukan
                // mengembalikan nama lama dari nama depan/belakang yang tersimpan.
                v.putNull(ContactsContract.CommonDataKinds.StructuredName.GIVEN_NAME);
                v.putNull(ContactsContract.CommonDataKinds.StructuredName.FAMILY_NAME);
                v.putNull(ContactsContract.CommonDataKinds.StructuredName.MIDDLE_NAME);
                v.putNull(ContactsContract.CommonDataKinds.StructuredName.PREFIX);
                v.putNull(ContactsContract.CommonDataKinds.StructuredName.SUFFIX);
                v.putNull(ContactsContract.CommonDataKinds.StructuredName.PHONETIC_GIVEN_NAME);
                v.putNull(ContactsContract.CommonDataKinds.StructuredName.PHONETIC_FAMILY_NAME);
            }
            int n = 0;
            for (Long id : targets) n += cr.update(ContentUris.withAppendedId(ContactsContract.Data.CONTENT_URI, id), v, null, null);
            if (n == 0) throw new Exception("Android menolak perubahan kontak ini.");
            return;
        }
        ContentValues v = new ContentValues();
        v.put(ContactsContract.Data.RAW_CONTACT_ID, raw.get(0));
        v.put(ContactsContract.Data.MIMETYPE, mime);
        v.put(column, newValue);
        if ("phone".equals(kind)) v.put(ContactsContract.CommonDataKinds.Phone.TYPE, ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE);
        if (cr.insert(ContactsContract.Data.CONTENT_URI, v) == null) throw new Exception("Android menolak perubahan kontak ini.");
    }

    static boolean exists(String path) {
        return new File(path).exists();
    }
}
