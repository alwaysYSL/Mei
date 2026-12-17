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
}
