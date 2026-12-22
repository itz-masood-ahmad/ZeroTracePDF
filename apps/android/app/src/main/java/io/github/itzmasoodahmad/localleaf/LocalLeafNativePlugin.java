package io.github.itzmasoodahmad.localleaf;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;

@CapacitorPlugin(name = "LocalLeafNative")
public class LocalLeafNativePlugin extends Plugin {

    private File pendingCaptureFile;

    /**
     * Toggles Android FLAG_SECURE so sensitive PDF screens cannot be captured in screenshots or task previews.
     */
    @PluginMethod
    public void setSecureScreen(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        activity.runOnUiThread(() -> {
            if (enabled) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
            JSObject ret = new JSObject();
            ret.put("enabled", enabled);
            call.resolve(ret);
        });
    }

    /**
     * Launches the device camera to scan a document page into temporary cache, reads it into memory,
     * and deletes the temporary cache file immediately so zero pages persist on disk.
     */
    @PluginMethod
    public void scanDocument(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        try {
            pendingCaptureFile = File.createTempFile("localleaf_scan_", ".jpg", activity.getCacheDir());
            Uri outputUri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                pendingCaptureFile
            );
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, outputUri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, intent, "onCameraScanResult");
        } catch (Exception ex) {
            if (pendingCaptureFile != null) {
                //noinspection ResultOfMethodCallIgnored
                pendingCaptureFile.delete();
                pendingCaptureFile = null;
            }
            call.reject("Unable to launch camera scanner: " + ex.getMessage());
        }
    }

    @ActivityCallback
    private void onCameraScanResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        File captured = pendingCaptureFile;
        pendingCaptureFile = null;

        try {
            if (result.getResultCode() != Activity.RESULT_OK || captured == null || !captured.exists()) {
                call.reject("Document capture canceled.");
                return;
            }
            byte[] bytes = readAllBytes(captured);
            String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
            JSArray array = new JSArray();
            array.put(b64);

            JSObject ret = new JSObject();
            ret.put("imagesBase64", array);
            call.resolve(ret);
        } catch (IOException ex) {
            call.reject("Failed to read captured scan: " + ex.getMessage());
        } finally {
            if (captured != null && captured.exists()) {
                //noinspection ResultOfMethodCallIgnored
                captured.delete();
            }
        }
    }

    /**
     * Loads a live HTTPS URL inside an isolated Android WebView and triggers Android PrintManager
     * so users can save live web pages as PDF without browser CORS restrictions.
     */
    @PluginMethod
    public void printLiveUrlToPdf(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (rawUrl == null || (!rawUrl.startsWith("https://") && !rawUrl.startsWith("http://"))) {
            call.reject("Enter a valid https:// or http:// URL.");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }

        activity.runOnUiThread(() -> {
            WebView webView = new WebView(activity);
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(false);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    String scheme = request.getUrl().getScheme();
                    return !"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    PrintManager printManager =
                        (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                    if (printManager != null) {
                        String jobName = "LocalLeaf-WebPage";
                        printManager.print(
                            jobName,
                            view.createPrintDocumentAdapter(jobName),
                            new PrintAttributes.Builder().build()
                        );
                    }
                    JSObject ret = new JSObject();
                    ret.put("started", true);
                    call.resolve(ret);
                }
            });
            webView.loadUrl(rawUrl);
        });
    }

    private static byte[] readAllBytes(File file) throws IOException {
        try (FileInputStream in = new FileInputStream(file);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        }
    }
}
