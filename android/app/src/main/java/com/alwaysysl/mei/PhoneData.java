package com.alwaysysl.mei;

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
        String[] proj = { CalendarContract.Instances.EVENT_ID, CalendarContract.Instances.TITLE, CalendarContract.Instances.BEGIN, CalendarContract.Instances.END, CalendarContract.Instances.ALL_DAY, CalendarContract.Instances.EVENT_LOCATION, CalendarContract.Instances.CALENDAR_DISPLAY_NAME, CalendarContract.Instances.DISPLAY_COLOR, CalendarContract.Instances.DESCRIPTION, CalendarContract.Instances.CALENDAR_ID };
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
                out.put(o);
            }
        }
        return out;
    }

    static JSObject event(Context ctx, long id) {
        String[] proj = { CalendarContract.Events.TITLE, CalendarContract.Events.DTSTART, CalendarContract.Events.DTEND, CalendarContract.Events.ALL_DAY, CalendarContract.Events.EVENT_LOCATION, CalendarContract.Events.DESCRIPTION, CalendarContract.Events.CALENDAR_ID };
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

    // ---- Kontak ----

    static JSArray contacts(Context ctx, String query, int limit) {
        Uri uri = Uri.withAppendedPath(ContactsContract.Contacts.CONTENT_FILTER_URI, Uri.encode(query == null ? "" : query));
        String[] proj = { ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY };
        JSArray out = new JSArray();
        ContentResolver cr = ctx.getContentResolver();
        try (Cursor c = cr.query(uri, proj, null, null, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY + " ASC")) {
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
                out.put(o);
            }
        }
        return out;
    }

    static boolean exists(String path) {
        return new File(path).exists();
    }
}
