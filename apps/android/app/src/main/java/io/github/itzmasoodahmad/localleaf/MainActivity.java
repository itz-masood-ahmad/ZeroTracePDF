package io.github.itzmasoodahmad.localleaf;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalLeafNativePlugin.class);
        super.onCreate(savedInstanceState);
        PDFBoxResourceLoader.init(getApplicationContext());
        EdgeToEdge.enable(this);
    }
}
