package com.alwaysysl.mei;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin lokal harus didaftarkan sebelum bridge dibuat.
        registerPlugin(MeiSystemPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Scrollbar bawaan WebView berkedip di tepi kanan saat keyboard muncul; Mei tidak memakainya.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setVerticalScrollBarEnabled(false);
            getBridge().getWebView().setHorizontalScrollBarEnabled(false);
        }
    }

    // Update dari dalam aplikasi: dialog pemasang hanya boleh dibuka saat Mei tampil, dan update tanpa
    // dialog hanya dipasang saat Mei tidak tampil.
    @Override
    public void onResume() {
        AppUpdater.foreground = true;
        super.onResume();
    }

    @Override
    public void onPause() {
        AppUpdater.foreground = false;
        super.onPause();
    }
}
