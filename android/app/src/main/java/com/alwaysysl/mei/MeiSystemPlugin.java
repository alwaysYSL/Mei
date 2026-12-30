package com.alwaysysl.mei;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;

/**
 * Plugin native milik Mei.
 * - Pengecualian optimasi baterai (docs/BLUEPRINT.md 15.A) dan membuka file (15.B).
 * - Akses HP v1.3 (15.G, 15.H, 15.L): file, galeri, kalender, kontak, Bagikan ke Mei.
 * Metode berat dijalankan di thread terpisah agar antrean plugin tidak tertahan.
 */
@CapacitorPlugin(
    name = "MeiSystem",
    permissions = {
        @Permission(alias = "storageLegacy", strings = { Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE }),
        @Permission(alias = "media", strings = { "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO" }),
        @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR }),
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS }),
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class MeiSystemPlugin extends Plugin {

    private static final long MAX_READ_BYTES = 25L * 1024 * 1024;
    private final List<JSObject> sharedItems = new ArrayList<>();

    /** Dibuka dari notifikasi "Update siap dipasang": pasang saat Mei tampil (handleOnResume). */
    private volatile boolean installOnResume = false;

    @Override
    public void load() {
        Intent i = getActivity().getIntent();
        if (i != null) {
            collectShare(i);
            takeUpdateIntent(i);
        }
        AppUpdater.listener = (state, message) -> {
            JSObject o = new JSObject();
            o.put("state", state);
            if (message != null) o.put("message", message);
            notifyListeners("updateState", o);
        };
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (collectShare(intent)) notifyListeners("shareReceived", new JSObject());
        takeUpdateIntent(intent);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (!installOnResume) return;
        installOnResume = false;
        // Tidak dipasang saat Mei sedang menjawab; banner tetap menawarkan Pasang.
        if (AppUpdater.busy) return;
        new Thread(() -> {
            try {
                File apk = AppUpdater.ready(getContext());
                if (apk != null && AppUpdater.canInstall(getContext())) AppUpdater.install(getContext(), apk);
            } catch (Exception e) {
                AppUpdater.emit("failed", e.getMessage());
            }
        }).start();
    }

    private void takeUpdateIntent(Intent intent) {
        if ("install".equals(intent.getStringExtra(AppUpdater.EXTRA_OPEN))) {
            intent.removeExtra(AppUpdater.EXTRA_OPEN);
            installOnResume = true;
        }
    }

    // ---- Update dari dalam aplikasi (docs/BLUEPRINT.md 15.V) ----

    @PluginMethod
    public void updateInfo(PluginCall call) {
        Context ctx = getContext();
        JSObject o = new JSObject();
        o.put("canInstall", AppUpdater.canInstall(ctx));
        o.put("silent", AppUpdater.canSilent(ctx));
        o.put("installedCode", AppUpdater.installedCode(ctx));
        o.put("readyCode", AppUpdater.readyCode(ctx));
        o.put("downloading", AppUpdater.downloading);
        String err = AppUpdater.prefs(ctx).getString("lastError", null);
        if (err != null) o.put("lastError", err);
        call.resolve(o);
    }

    @PluginMethod
    public void updateDownload(PluginCall call) {
        String url = call.getString("url");
        String sha = call.getString("sha256");
        long code = num(call, "versionCode", 0);
        String label = call.getString("label", "Mei");
        if (url == null || code <= 0) {
            call.reject("Info update tidak lengkap.");
            return;
        }
        background(call, () -> {
            try {
                AppUpdater.prefs(getContext()).edit().remove("lastError").apply();
                AppUpdater.download(getContext(), url, sha, code, label, (received, total) -> {
                    JSObject p = new JSObject();
                    p.put("received", received);
                    p.put("total", total);
                    notifyListeners("updateProgress", p);
                });
                JSObject o = new JSObject();
                o.put("readyCode", AppUpdater.readyCode(getContext()));
                call.resolve(o);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Unduhan gagal.");
            }
        });
    }

    @PluginMethod
    public void updateCancel(PluginCall call) {
        AppUpdater.cancelDownload = true;
        call.resolve();
    }

    @PluginMethod
    public void updateInstall(PluginCall call) {
        background(call, () -> {
            try {
                File apk = AppUpdater.ready(getContext());
                if (apk == null) {
                    call.reject("Belum ada update yang siap dipasang.");
                    return;
                }
                if (!AppUpdater.canInstall(getContext())) {
                    call.reject("permission");
                    return;
                }
                AppUpdater.prefs(getContext()).edit().remove("lastError").apply();
                AppUpdater.install(getContext(), apk);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Pemasangan gagal.");
            }
        });
    }

    /** Halaman Android "Instal aplikasi tidak dikenal" untuk Mei. */
    @PluginMethod
    public void updateOpenPermission(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Pengaturan izin pemasangan tidak bisa dibuka.");
        }
    }

    /** Unduh otomatis di latar belakang (Wi-Fi). Dipanggil saat aplikasi dibuka dan saat pengaturan berubah. */
    @PluginMethod
    public void updatePolicy(PluginCall call) {
        boolean auto = Boolean.TRUE.equals(call.getBoolean("auto", false));
        AppUpdater.prefs(getContext()).edit().putBoolean("auto", auto).apply();
        UpdateWorker.schedule(getContext(), auto);
        call.resolve();
    }

    /** Mei sedang menjawab: update tidak dipasang diam-diam. */
    @PluginMethod
    public void setBusy(PluginCall call) {
        AppUpdater.busy = Boolean.TRUE.equals(call.getBoolean("busy", false));
        call.resolve();
    }

    private void background(PluginCall call, Runnable r) {
        new Thread(() -> {
            try {
                r.run();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }).start();
    }

    /**
     * Angka dari JS sebagai long. PluginCall.getLong hanya menerima nilai yang tersimpan sebagai Long,
     * sedangkan angka kecil (id foto, id acara) masuk sebagai Integer dan terbaca sebagai default.
     */
    private static long num(PluginCall call, String name, long def) {
        Object v = call.getData().opt(name);
        if (v instanceof Number) return ((Number) v).longValue();
        if (v instanceof String) {
            try {
                return Long.parseLong((String) v);
            } catch (NumberFormatException ignored) {}
        }
        return def;
    }

    private static int count(PluginCall call, String name, int def) {
        return (int) num(call, name, def);
    }

    private static List<String> strings(JSONArray arr) {
        List<String> out = new ArrayList<>();
        if (arr == null) return out;
        for (int i = 0; i < arr.length(); i++) out.add(arr.optString(i));
        return out;
    }

    // ---- Baterai dan membuka file ----

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        JSObject ret = new JSObject();
        ret.put("ignoring", pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(ret);
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            } catch (Exception ignored) {
                call.reject("Pengaturan baterai tidak bisa dibuka di HP ini.");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Pengaturan aplikasi tidak bisa dibuka.");
        }
    }

    @PluginMethod
    public void openFile(PluginCall call) {
        String path = call.getString("path");
        String mime = call.getString("mimeType", "*/*");
        if (path == null) {
            call.reject("Path kosong.");
            return;
        }
        try {
            Uri parsed = Uri.parse(path);
            File file = new File("file".equals(parsed.getScheme()) ? parsed.getPath() : path);
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, mime);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            Intent chooser = Intent.createChooser(intent, "Buka dengan");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Tidak ada aplikasi untuk membuka file ini.");
        }
    }

    /** Telepon atau SMS dari kartu kontak (aplikasi Telepon/Pesan terbuka, tidak langsung memanggil). */
    @PluginMethod
    public void openIntent(PluginCall call) {
        String action = call.getString("action", "");
        String value = call.getString("value", "");
        try {
            Intent i = "sms".equals(action)
                ? new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(value)))
                : "email".equals(action)
                    ? new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + value))
                    : new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(value)));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Aplikasi untuk ini tidak tersedia.");
        }
    }

    // ---- Imagine (docs/BLUEPRINT.md 15.W) ----

    /** Mengunduh hasil kie.ai ke galeri (Pictures/Mei/Imagine/...) atau folder aplikasi. */
    @PluginMethod
    public void imagineSave(PluginCall call) {
        background(call, () -> {
            try {
                call.resolve(ImagineMedia.download(
                    getContext(),
                    call.getString("url"),
                    call.getString("authorization"),
                    call.getString("name"),
                    call.getString("mimeType", "application/octet-stream"),
                    call.getBoolean("video", false),
                    call.getBoolean("gallery", true)
                ));
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        });
    }

    /** Menyimpan hasil yang dikirim sebagai base64 (gambar dari provider berupa data URL). */
    @PluginMethod
    public void imagineSaveData(PluginCall call) {
        background(call, () -> {
            try {
                call.resolve(ImagineMedia.saveData(
                    getContext(),
                    call.getString("data", ""),
                    call.getString("name"),
                    call.getString("mimeType", "application/octet-stream"),
                    call.getBoolean("video", false),
                    call.getBoolean("gallery", true)
                ));
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        });
    }

    @PluginMethod
    public void imagineDelete(PluginCall call) {
        background(call, () -> {
            try {
                ImagineMedia.delete(getContext(), call.getString("uri", ""));
            } catch (Exception ignored) {
                // File sudah dihapus dari galeri oleh pengguna.
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void imagineShare(PluginCall call) {
        try {
            getContext().startActivity(ImagineMedia.shareIntent(getContext(), call.getString("uri", ""), call.getString("mimeType", "*/*")));
            call.resolve();
        } catch (Exception e) {
            call.reject("File tidak bisa dibagikan.");
        }
    }

    // ---- Izin akses HP ----

    private boolean hasAllFiles() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) return Environment.isExternalStorageManager();
        return getPermissionState("storageLegacy") == PermissionState.GRANTED;
    }

    private boolean hasMedia() {
        if (hasAllFiles()) return true;
        if (Build.VERSION.SDK_INT >= 33) return getPermissionState("media") == PermissionState.GRANTED;
        return getPermissionState("storageLegacy") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void accessStatus(PluginCall call) {
        JSObject o = new JSObject();
        o.put("files", hasAllFiles());
        o.put("gallery", hasMedia());
        o.put("calendar", getPermissionState("calendar") == PermissionState.GRANTED);
        o.put("contacts", getPermissionState("contacts") == PermissionState.GRANTED);
        call.resolve(o);
    }

    /** Membuka layar sistem "Akses semua file" (Android 11+), atau meminta izin penyimpanan lama. */
    @PluginMethod
    public void requestAllFiles(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception e) {
                Intent i = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            }
            call.resolve();
        } else {
            requestPermissionForAlias("storageLegacy", call, "permissionDone");
        }
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        String kind = call.getString("kind", "");
        String alias = "gallery".equals(kind) ? (Build.VERSION.SDK_INT >= 33 ? "media" : "storageLegacy") : kind;
        requestPermissionForAlias(alias, call, "permissionDone");
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void permissionDone(PluginCall call) {
        accessStatus(call);
    }

    // ---- File ----

    @PluginMethod
    public void searchFiles(PluginCall call) {
        background(call, () -> {
            JSObject r = PhoneFiles.search(
                getContext(),
                call.getString("query", ""),
                strings(call.getArray("extensions", new JSArray())),
                call.getString("kind", ""),
                call.getString("folder", ""),
                num(call, "after", 0L),
                num(call, "before", 0L),
                num(call, "minSize", 0L),
                call.getString("sort", "date"),
                count(call, "limit", 30),
                strings(call.getArray("excluded", new JSArray()))
            );
            r.put("root", PhoneFiles.root());
            call.resolve(r);
        });
    }

    @PluginMethod
    public void listFolder(PluginCall call) {
        background(call, () -> {
            try {
                JSObject r = new JSObject();
                r.put("files", PhoneFiles.list(call.getString("path", ""), strings(call.getArray("excluded", new JSArray()))));
                r.put("root", PhoneFiles.root());
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void readFile(PluginCall call) {
        background(call, () -> {
            try {
                JSObject r = new JSObject();
                r.put("data", PhoneFiles.readBase64(call.getString("path", ""), MAX_READ_BYTES));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        background(call, () -> {
            try {
                String path = call.getString("path", "");
                PhoneFiles.writeBase64(path, call.getString("data", ""));
                PhoneFiles.scan(getContext(), path);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stat(PluginCall call) {
        File f = new File(call.getString("path", ""));
        JSObject r = new JSObject();
        r.put("exists", f.exists());
        if (f.exists()) r.put("file", PhoneFiles.fileJson(f));
        call.resolve(r);
    }

    /** Operasi file: move (juga ganti nama), copy, mkdir, delete permanen (hanya untuk sampah). */
    @PluginMethod
    public void fileOp(PluginCall call) {
        background(call, () -> {
            String op = call.getString("op", "");
            String from = call.getString("from", "");
            String to = call.getString("to", "");
            try {
                switch (op) {
                    case "move":
                        PhoneFiles.move(new File(from), new File(to));
                        PhoneFiles.scan(getContext(), from, to);
                        break;
                    case "copy":
                        if (new File(to).exists()) throw new Exception("Sudah ada file dengan nama itu.");
                        PhoneFiles.copy(new File(from), new File(to));
                        PhoneFiles.scan(getContext(), to);
                        break;
                    case "mkdir":
                        File d = new File(to);
                        if (!d.exists() && !d.mkdirs()) throw new Exception("Folder tidak bisa dibuat.");
                        break;
                    case "delete":
                        if (!PhoneFiles.deleteRecursive(new File(from))) throw new Exception("File tidak bisa dihapus.");
                        PhoneFiles.scan(getContext(), from);
                        break;
                    default:
                        throw new Exception("Operasi tidak dikenal.");
                }
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void analyzeStorage(PluginCall call) {
        background(call, () -> call.resolve(PhoneFiles.analyze(getContext(), strings(call.getArray("excluded", new JSArray())))));
    }

    // ---- Galeri ----

    @PluginMethod
    public void searchMedia(PluginCall call) {
        background(call, () -> {
            JSObject r = new JSObject();
            r.put("items", PhoneData.media(getContext(), call.getString("type", "image"), call.getString("album", ""), call.getString("query", ""), num(call, "after", 0L), num(call, "before", 0L), count(call, "limit", 24)));
            r.put("albums", PhoneData.albums(getContext()));
            call.resolve(r);
        });
    }

    @PluginMethod
    public void thumbnail(PluginCall call) {
        background(call, () -> {
            try {
                JSObject r = new JSObject();
                r.put("data", PhoneData.thumbnail(getContext(), num(call, "id", 0L), call.getBoolean("video", false), count(call, "size", 256)));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    // ---- Kalender ----

    @PluginMethod
    public void calendarEvents(PluginCall call) {
        background(call, () -> {
            JSObject r = new JSObject();
            r.put("events", PhoneData.events(getContext(), num(call, "start", 0L), num(call, "end", 0L), call.getString("query", "")));
            r.put("calendars", PhoneData.calendars(getContext()));
            call.resolve(r);
        });
    }

    @PluginMethod
    public void calendarEvent(PluginCall call) {
        JSObject e = PhoneData.event(getContext(), num(call, "id", 0L));
        JSObject r = new JSObject();
        if (e != null) r.put("event", e);
        call.resolve(r);
    }

    @PluginMethod
    public void calendarWrite(PluginCall call) {
        background(call, () -> {
            try {
                String op = call.getString("op", "");
                JSObject ev = call.getObject("event", new JSObject());
                JSObject r = new JSObject();
                if ("insert".equals(op)) r.put("id", PhoneData.insertEvent(getContext(), num(call, "calendarId", 0L), ev));
                else if ("update".equals(op)) PhoneData.updateEvent(getContext(), num(call, "id", 0L), ev);
                else if ("delete".equals(op)) PhoneData.deleteEvent(getContext(), num(call, "id", 0L));
                else throw new Exception("Operasi tidak dikenal.");
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void cancelEventInstance(PluginCall call) {
        background(call, () -> {
            try {
                JSObject r = new JSObject();
                r.put("id", PhoneData.cancelInstance(getContext(), num(call, "id", 0L), num(call, "begin", 0L)));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    // ---- Kontak ----

    @PluginMethod
    public void contactWrite(PluginCall call) {
        background(call, () -> {
            try {
                String op = call.getString("op", "");
                JSObject r = new JSObject();
                if ("insert".equals(op)) {
                    r.put("rawId", PhoneData.insertContact(getContext(), call.getString("name", ""), strings(call.getArray("phones", new JSArray())), strings(call.getArray("emails", new JSArray())), call.getString("note", "")));
                } else if ("update".equals(op)) {
                    PhoneData.updateContact(getContext(), num(call, "id", 0L), call.getString("kind", ""), call.getString("oldValue"), call.getString("newValue", ""));
                } else if ("deleteRaw".equals(op)) {
                    PhoneData.deleteRawContact(getContext(), num(call, "rawId", 0L));
                } else throw new Exception("Operasi tidak dikenal.");
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void searchContacts(PluginCall call) {
        background(call, () -> {
            JSObject r = new JSObject();
            r.put("contacts", PhoneData.contacts(getContext(), call.getString("query", ""), count(call, "limit", 10), num(call, "id", 0L)));
            call.resolve(r);
        });
    }

    // ---- Bagikan ke Mei ----

    private String displayName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {}
        String last = uri.getLastPathSegment();
        return last != null ? last : "lampiran";
    }

    /** File dari aplikasi lain disalin ke cache Mei, agar bisa dibaca seperti lampiran biasa. */
    private JSObject copyShared(Uri uri, String mime) {
        try {
            String name = displayName(uri).replaceAll("[\\\\/:*?\"<>|]", "_");
            File dir = new File(getContext().getCacheDir(), "bagikan");
            if (!dir.exists()) dir.mkdirs();
            File out = new File(dir, System.currentTimeMillis() + "-" + name);
            try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream os = new FileOutputStream(out)) {
                if (in == null) return null;
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
            }
            JSObject o = new JSObject();
            o.put("kind", "file");
            o.put("path", out.getAbsolutePath());
            o.put("name", name);
            o.put("mime", mime != null ? mime : getContext().getContentResolver().getType(uri));
            o.put("size", out.length());
            return o;
        } catch (Exception e) {
            return null;
        }
    }

    private boolean collectShare(Intent intent) {
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return false;
        String type = intent.getType();
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        } else {
            Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        }
        ClipData clip = intent.getClipData();
        if (uris.isEmpty() && clip != null) for (int i = 0; i < clip.getItemCount(); i++) if (clip.getItemAt(i).getUri() != null) uris.add(clip.getItemAt(i).getUri());
        boolean any = false;
        for (Uri u : uris) {
            JSObject o = copyShared(u, uris.size() == 1 ? type : null);
            if (o != null) {
                sharedItems.add(o);
                any = true;
            }
        }
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text != null && text.length() > 0) {
            JSObject o = new JSObject();
            o.put("kind", "text");
            o.put("text", text.toString());
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (subject != null) o.put("subject", subject);
            sharedItems.add(o);
            any = true;
        }
        // Intent yang sama tidak dibaca dua kali (misalnya setelah aplikasi diputar).
        intent.setAction(Intent.ACTION_MAIN);
        return any;
    }

    // ---- Indeks foto v1.6: teks dan label (docs/BLUEPRINT.md 15.O) ----

    @PluginMethod
    public void photoIndexConfigure(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", true);
        StringBuilder ex = new StringBuilder();
        for (String s : strings(call.getArray("excluded", new JSArray()))) ex.append(s).append('\n');
        PhotoIndex.prefs(getContext()).edit().putBoolean("enabled", enabled).putString("excluded", ex.toString()).apply();
        if (enabled && hasMedia()) PhotoIndexWorker.schedule(getContext());
        else PhotoIndexWorker.cancel(getContext());
        call.resolve();
    }

    @PluginMethod
    public void photoIndexStatus(PluginCall call) {
        background(call, () -> call.resolve(PhotoIndex.get(getContext()).status(getContext())));
    }

    /** Pengindeksan sebentar di depan (saat mencari dan indeks belum lengkap). */
    @PluginMethod
    public void photoIndexRun(PluginCall call) {
        background(call, () -> {
            PhotoIndex idx = PhotoIndex.get(getContext());
            List<PhotoIndex.Item> todo = idx.pending(PhotoIndex.gallery(getContext(), num(call, "after", 0L), num(call, "before", 0L), call.getString("album", "")));
            int n = idx.run(getContext(), todo, System.currentTimeMillis() + num(call, "maxMs", 20000L), null);
            JSObject r = new JSObject();
            r.put("indexed", Math.max(0, n));
            r.put("remaining", Math.max(0, todo.size() - Math.max(0, n)));
            r.put("modelMissing", n < 0);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void photoIndexSearch(PluginCall call) {
        background(call, () -> {
            JSObject r = new JSObject();
            r.put("items", PhotoIndex.get(getContext()).search(lower(call.getArray("text", new JSArray())), lower(call.getArray("labels", new JSArray())), num(call, "after", 0L), num(call, "before", 0L), call.getString("album", ""), count(call, "limit", 24)));
            call.resolve(r);
        });
    }

    @PluginMethod
    public void photoIndexClear(PluginCall call) {
        background(call, () -> {
            PhotoIndex.get(getContext()).clear();
            call.resolve();
        });
    }

    // ---- Pindahkan indeks antar-aplikasi Mei di HP yang sama (Dev ke rilis) ----

    @PluginMethod
    public void indexExportBegin(PluginCall call) {
        background(call, () -> {
            try {
                JSObject r = new JSObject();
                r.put("photos", IndexTransfer.begin(getContext()));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void indexExportAdd(PluginCall call) {
        background(call, () -> {
            try {
                IndexTransfer.addFiles(getContext(), call.getArray("rows", new JSArray()));
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void indexExportSave(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/octet-stream");
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "mei-indeks.db"));
        startActivityForResult(call, i, "indexExportSaved");
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void indexExportSaved(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() != null ? result.getData().getData() : null;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || uri == null) {
            JSObject r = new JSObject();
            r.put("saved", false);
            call.resolve(r);
            return;
        }
        background(call, () -> {
            try {
                IndexTransfer.writeTo(getContext(), uri);
                JSObject r = new JSObject();
                r.put("saved", true);
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void indexImportPick(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        startActivityForResult(call, i, "indexImportPicked");
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void indexImportPicked(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() != null ? result.getData().getData() : null;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || uri == null) {
            JSObject r = new JSObject();
            r.put("cancelled", true);
            call.resolve(r);
            return;
        }
        background(call, () -> {
            try {
                call.resolve(IndexTransfer.readFrom(getContext(), uri));
            } catch (Exception e) {
                IndexTransfer.finishImport(getContext());
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void indexImportFiles(PluginCall call) {
        background(call, () -> {
            JSObject r = new JSObject();
            r.put("rows", IndexTransfer.readFiles(getContext(), count(call, "offset", 0), count(call, "limit", 200)));
            call.resolve(r);
        });
    }

    @PluginMethod
    public void indexImportDone(PluginCall call) {
        IndexTransfer.finishImport(getContext());
        call.resolve();
    }

    private static List<String> lower(JSONArray arr) {
        List<String> out = new ArrayList<>();
        for (String s : strings(arr)) if (!s.trim().isEmpty()) out.add(s.trim().toLowerCase(java.util.Locale.ROOT));
        return out;
    }

    // ---- HTTP native untuk provider AI (bebas CORS, mendukung streaming) ----

    @PluginMethod
    public void httpStart(PluginCall call) {
        String id = call.getString("id", "");
        String url = call.getString("url", "");
        String method = call.getString("method", "GET");
        JSObject headers = call.getObject("headers", new JSObject());
        String body = call.getString("body");
        int connect = count(call, "connectTimeoutMs", 30000);
        boolean follow = call.getBoolean("followRedirects", true);
        boolean b64 = call.getBoolean("bodyBase64", false);
        NativeHttp.start(id, url, method, headers, body, b64, connect, follow, (ev) -> notifyListeners("http", ev));
        call.resolve();
    }

    @PluginMethod
    public void httpCancel(PluginCall call) {
        NativeHttp.cancel(call.getString("id", ""));
        call.resolve();
    }

    // ---- Input suara (docs/BLUEPRINT.md 15.M) ----
    // Pengenal suara bawaan Android. Hasil sementara, hasil akhir, level suara, dan error dikirim lewat
    // event "speech". Satu sesi berakhir saat pengguna diam; JS memulai sesi baru jika mic masih
    // ditahan atau dikunci.

    private SpeechRecognizer recognizer;
    private long lastLevelAt = 0;

    @PluginMethod
    public void speechAvailable(PluginCall call) {
        JSObject r = new JSObject();
        r.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        r.put("permission", getPermissionState("microphone") == PermissionState.GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void requestMicrophone(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            JSObject r = new JSObject();
            r.put("granted", true);
            call.resolve(r);
            return;
        }
        requestPermissionForAlias("microphone", call, "micPermissionDone");
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void micPermissionDone(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", getPermissionState("microphone") == PermissionState.GRANTED);
        call.resolve(r);
    }

    private void emitSpeech(String type, String text, Integer code) {
        JSObject o = new JSObject();
        o.put("type", type);
        if (text != null) o.put("text", text);
        if (code != null) o.put("code", code);
        notifyListeners("speech", o);
    }

    private static String first(Bundle results) {
        if (results == null) return "";
        ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return list != null && !list.isEmpty() && list.get(0) != null ? list.get(0) : "";
    }

    private final RecognitionListener speechListener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) { emitSpeech("ready", null, null); }
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {
            long now = System.currentTimeMillis();
            if (now - lastLevelAt < 90) return;
            lastLevelAt = now;
            JSObject o = new JSObject();
            o.put("type", "level");
            o.put("value", rmsdB);
            notifyListeners("speech", o);
        }
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onError(int error) { emitSpeech("error", null, error); }
        @Override public void onResults(Bundle results) { emitSpeech("final", first(results), null); }
        @Override public void onPartialResults(Bundle partialResults) { emitSpeech("partial", first(partialResults), null); }
        @Override public void onEvent(int eventType, Bundle params) {}
    };

    @PluginMethod
    public void startListening(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("Izin mikrofon belum diberikan.");
            return;
        }
        String lang = call.getString("language", "id-ID");
        getActivity().runOnUiThread(() -> {
            try {
                if (recognizer == null) {
                    recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                    recognizer.setRecognitionListener(speechListener);
                }
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 3000L);
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 3000L);
                recognizer.startListening(i);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Pengenal suara tidak tersedia.");
            }
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (recognizer != null) recognizer.stopListening();
            call.resolve();
        });
    }

    @PluginMethod
    public void cancelListening(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (recognizer != null) recognizer.cancel();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        AppUpdater.listener = null;
        if (recognizer != null) {
            recognizer.destroy();
            recognizer = null;
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void takeShared(PluginCall call) {
        JSArray arr = new JSArray();
        for (JSObject o : sharedItems) arr.put(o);
        sharedItems.clear();
        JSObject r = new JSObject();
        r.put("items", arr);
        call.resolve(r);
    }
}
