package io.github.itzmasoodahmad.zerotracepdf;

import android.app.Activity;
import android.content.ClipData;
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
import java.io.FileOutputStream;
import java.io.IOException;

@CapacitorPlugin(name = "ZeroTraceNative")
public class ZeroTraceNativePlugin extends Plugin {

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
            pendingCaptureFile = File.createTempFile("zerotracepdf_scan_", ".jpg", activity.getCacheDir());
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
                        String jobName = "ZeroTracePDF-WebPage";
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

    /**
     * Shares a locally processed file via Android's native chooser using ephemeral FileProvider cache storage.
     */
    @PluginMethod
    public void shareFile(PluginCall call) {
        launchEphemeralIntent(call, Intent.ACTION_SEND);
    }

    /**
     * Opens a locally processed file in an external Android viewer without saving it to Downloads.
     */
    @PluginMethod
    public void openFileWithApp(PluginCall call) {
        launchEphemeralIntent(call, Intent.ACTION_VIEW);
    }

    private void launchEphemeralIntent(PluginCall call, String action) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        String rawName = call.getString("filename", "document.pdf");
        String mimeType = call.getString("mimeType", "application/pdf");
        String base64Data = call.getString("dataBase64", "");
        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Missing file data.");
            return;
        }

        try {
            File tempFile = writeEphemeralShareFile(activity, rawName, base64Data);
            Uri uri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                tempFile
            );
            String safeMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/pdf";

            Intent intent = new Intent(action);
            if (Intent.ACTION_SEND.equals(action)) {
                intent.setType(safeMime);
                intent.putExtra(Intent.EXTRA_STREAM, uri);
                intent.putExtra(Intent.EXTRA_SUBJECT, tempFile.getName());
            } else {
                intent.setDataAndType(uri, safeMime);
            }
            intent.setClipData(ClipData.newRawUri(tempFile.getName(), uri));
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

            String chooserTitle = Intent.ACTION_SEND.equals(action)
                ? "Share " + tempFile.getName()
                : "Open " + tempFile.getName();
            Intent chooser = Intent.createChooser(intent, chooserTitle);
            activity.runOnUiThread(() -> activity.startActivity(chooser));

            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Unable to launch Android intent: " + ex.getMessage());
        }
    }

    private static File writeEphemeralShareFile(Activity activity, String rawName, String base64Data)
        throws IOException {
        File shareRoot = new File(activity.getCacheDir(), "zerotracepdf-share");
        if (!shareRoot.exists()) {
            //noinspection ResultOfMethodCallIgnored
            shareRoot.mkdirs();
        }
        pruneExpiredShareDirs(shareRoot, 10 * 60 * 1000L);

        String leaf = rawName == null ? "document.pdf" : rawName.replaceAll("^.*[/\\\\]", "");
        String safeName = leaf.replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]", "_").replaceAll("\\.\\.+", ".");
        if (safeName.isEmpty() || safeName.startsWith(".")) {
            safeName = "document.pdf";
        }

        File jobDir = new File(shareRoot, String.valueOf(System.currentTimeMillis()));
        //noinspection ResultOfMethodCallIgnored
        jobDir.mkdirs();
        File target = new File(jobDir, safeName);
        byte[] decoded = Base64.decode(base64Data, Base64.DEFAULT);
        try (FileOutputStream out = new FileOutputStream(target)) {
            out.write(decoded);
        }
        return target;
    }

    private static void pruneExpiredShareDirs(File root, long maxAgeMs) {
        File[] children = root.listFiles();
        if (children == null) return;
        long cutoff = System.currentTimeMillis() - maxAgeMs;
        for (File child : children) {
            if (child.lastModified() < cutoff) {
                deleteRecursive(child);
            }
        }
    }

    private static void deleteRecursive(File file) {
        File[] nested = file.listFiles();
        if (nested != null) {
            for (File child : nested) {
                deleteRecursive(child);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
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
