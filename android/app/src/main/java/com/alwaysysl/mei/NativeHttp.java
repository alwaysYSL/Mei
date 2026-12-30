package com.alwaysysl.mei;

import android.util.Base64;
import com.getcapacitor.JSObject;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * HTTP native dengan streaming untuk provider AI. WebView menerapkan CORS, sedangkan banyak gateway
 * OpenAI-compatible tidak mengirim header CORS; dari sini request tidak terikat CORS. Respons dikirim
 * ke JS sebagai event: head (status dan header), chunk (byte base64, apa adanya saat datang, sehingga
 * SSE tetap mengalir), end, atau error. Juga dipakai klien GitHub (v1.8) dengan redirect tidak diikuti.
 */
final class NativeHttp {

    interface Sink {
        void emit(JSObject event);
    }

    private static final Map<String, HttpURLConnection> open = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> cancelled = new ConcurrentHashMap<>();

    private NativeHttp() {}

    static void start(String id, String url, String method, JSObject headers, String body, boolean bodyBase64, int connectTimeoutMs, boolean followRedirects, Sink sink) {
        new Thread(() -> run(id, url, method, headers, body, bodyBase64, connectTimeoutMs, followRedirects, sink), "mei-http-" + id).start();
    }

    static void cancel(String id) {
        cancelled.put(id, true);
        HttpURLConnection c = open.remove(id);
        if (c != null) {
            try {
                c.disconnect();
            } catch (Exception ignored) {}
        }
    }

    private static JSObject ev(String id, String type) {
        JSObject o = new JSObject();
        o.put("id", id);
        o.put("type", type);
        return o;
    }

    private static void run(String id, String url, String method, JSObject headers, String body, boolean bodyBase64, int connectTimeoutMs, boolean followRedirects, Sink sink) {
        HttpURLConnection c = null;
        try {
            if (!url.startsWith("https://") && !url.startsWith("http://")) throw new Exception("Alamat harus diawali http:// atau https://");
            c = (HttpURLConnection) new URL(url).openConnection();
            open.put(id, c);
            c.setRequestMethod(method);
            c.setConnectTimeout(connectTimeoutMs);
            // Tidak ada batas baca di sini: batas diam stream diatur di JS.
            c.setReadTimeout(0);
            c.setUseCaches(false);
            // GitHub (v1.8): redirect ke domain lain diikuti di JS tanpa header Authorization.
            c.setInstanceFollowRedirects(followRedirects);
            if (headers != null) {
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    c.setRequestProperty(k, headers.getString(k));
                }
            }
            if (body != null) {
                c.setDoOutput(true);
                // Body biner (multipart edit gambar, v1.11) dikirim dari JS sebagai base64.
                byte[] bytes = bodyBase64 ? android.util.Base64.decode(body, android.util.Base64.DEFAULT) : body.getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = c.getOutputStream()) {
                    out.write(bytes);
                }
            }
            int status = c.getResponseCode();
            JSObject head = ev(id, "head");
            head.put("status", status);
            JSObject h = new JSObject();
            for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) {
                if (e.getKey() == null || e.getValue() == null || e.getValue().isEmpty()) continue;
                h.put(e.getKey().toLowerCase(), String.join(", ", e.getValue()));
            }
            head.put("headers", h);
            sink.emit(head);
            InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                byte[] buf = new byte[16 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (cancelled.containsKey(id)) break;
                    JSObject chunk = ev(id, "chunk");
                    chunk.put("data", Base64.encodeToString(buf, 0, n, Base64.NO_WRAP));
                    sink.emit(chunk);
                }
                in.close();
            }
            if (!cancelled.containsKey(id)) sink.emit(ev(id, "end"));
        } catch (Exception e) {
            if (!cancelled.containsKey(id)) {
                JSObject err = ev(id, "error");
                String m = e.getMessage();
                err.put("message", m != null ? m : e.getClass().getSimpleName());
                err.put("timeout", e instanceof java.net.SocketTimeoutException);
                sink.emit(err);
            }
        } finally {
            open.remove(id);
            cancelled.remove(id);
            if (c != null) c.disconnect();
        }
    }
}
