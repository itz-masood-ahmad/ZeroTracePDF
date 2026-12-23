package io.github.itzmasoodahmad.zerotracepdf;

import android.app.Activity;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "ZeroTraceNative")
public class ZeroTraceNativePlugin extends Plugin {

    private static final String RELEASES_LATEST_URL =
        "https://api.github.com/repos/itz-masood-ahmad/ZeroTracePDF/releases/latest";
    private static final String RELEASES_LIST_URL =
        "https://api.github.com/repos/itz-masood-ahmad/ZeroTracePDF/releases?per_page=10";
    private static final String RELEASES_WEB_URL =
        "https://github.com/itz-masood-ahmad/ZeroTracePDF/releases";

    private static final String ALIAS_AUTO = ".LauncherAuto";
    private static final String ALIAS_LIGHT = ".LauncherLight";
    private static final String ALIAS_DARK = ".LauncherDark";

    private File pendingCaptureFile;

    /**
     * Returns which opt-in launcher icon alias is currently active ("auto", "light", or "dark").
     */
    @PluginMethod
    public void getLauncherIcon(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        PackageManager pm = activity.getPackageManager();
        String pkg = activity.getPackageName();
        String active = "auto";
        if (isAliasEnabled(pm, pkg, ALIAS_DARK)) {
            active = "dark";
        } else if (isAliasEnabled(pm, pkg, ALIAS_LIGHT)) {
            active = "light";
        }
        JSObject ret = new JSObject();
        ret.put("icon", active);
        call.resolve(ret);
    }

    /**
     * Opt-in launcher icon switcher using activity aliases with DONT_KILL_APP.
     * Note: launchers apply alias swaps asynchronously and may briefly refresh the home-screen shortcut.
     */
    @PluginMethod
    public void setLauncherIcon(PluginCall call) {
        String icon = call.getString("icon", "auto");
        if (!"auto".equals(icon) && !"light".equals(icon) && !"dark".equals(icon)) {
            call.reject("Invalid icon value. Expected auto, light, or dark.");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        PackageManager pm = activity.getPackageManager();
        String pkg = activity.getPackageName();

        String targetAlias = "light".equals(icon)
            ? ALIAS_LIGHT
            : ("dark".equals(icon) ? ALIAS_DARK : ALIAS_AUTO);

        String[] allAliases = new String[] { ALIAS_AUTO, ALIAS_LIGHT, ALIAS_DARK };
        for (String alias : allAliases) {
            ComponentName component = new ComponentName(pkg, pkg + alias);
            int state = alias.equals(targetAlias)
                ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
            pm.setComponentEnabledSetting(component, state, PackageManager.DONT_KILL_APP);
        }

        JSObject ret = new JSObject();
        ret.put("icon", icon);
        call.resolve(ret);
    }

    private static boolean isAliasEnabled(PackageManager pm, String pkg, String alias) {
        ComponentName component = new ComponentName(pkg, pkg + alias);
        int state = pm.getComponentEnabledSetting(component);
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    /**
     * Returns the installed Android app versionName and versionCode.
     */
    @PluginMethod
    public void getAppVersion(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        try {
            PackageInfo info = getPackageInfoCompat(activity);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;
            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName != null ? info.versionName : "0.0.0");
            ret.put("versionCode", versionCode);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Unable to read app version: " + ex.getMessage());
        }
    }

    /**
     * Checks GitHub Releases strictly when requested by the user (never runs automatically on launch).
     * Runs natively outside WebView so WebView CSP stays locked down to zero outbound requests.
     */
    @PluginMethod
    public void checkForUpdates(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        String currentVersion;
        try {
            PackageInfo info = getPackageInfoCompat(activity);
            currentVersion = info.versionName != null ? info.versionName : "0.0.0";
        } catch (Exception ex) {
            currentVersion = "0.0.0";
        }
        final String installedVersion = currentVersion;

        new Thread(() -> {
            JSObject ret = new JSObject();
            ret.put("currentVersion", installedVersion);
            ret.put("releaseUrl", RELEASES_WEB_URL);

            try {
                HttpResult latestRes = fetchJson(RELEASES_LATEST_URL);
                JSONObject releaseJson = null;

                if (latestRes.statusCode >= 200 && latestRes.statusCode < 300) {
                    releaseJson = new JSONObject(latestRes.body);
                } else if (latestRes.statusCode == 404) {
                    HttpResult listRes = fetchJson(RELEASES_LIST_URL);
                    if (listRes.statusCode >= 200 && listRes.statusCode < 300) {
                        JSONArray list = new JSONArray(listRes.body);
                        for (int i = 0; i < list.length(); i++) {
                            JSONObject item = list.optJSONObject(i);
                            if (item == null || item.optBoolean("draft", false)) continue;
                            releaseJson = item;
                            if (!"android-latest".equalsIgnoreCase(item.optString("tag_name", ""))) {
                                break;
                            }
                        }
                    }
                } else {
                    ret.put("status", "error");
                    ret.put("message", "GitHub returned HTTP " + latestRes.statusCode + ".");
                    call.resolve(ret);
                    return;
                }

                if (releaseJson == null) {
                    ret.put("status", "up-to-date");
                    ret.put("latestVersion", installedVersion);
                    ret.put("message", "No published updates found.");
                    call.resolve(ret);
                    return;
                }

                String tagName = releaseJson.optString("tag_name", "");
                String releaseName = releaseJson.optString("name", tagName);
                String htmlUrl = releaseJson.optString("html_url", RELEASES_WEB_URL);
                String publishedAt = releaseJson.optString("published_at", "");

                ret.put("latestVersion", tagName);
                ret.put("releaseName", releaseName);
                ret.put("releaseUrl", htmlUrl);
                ret.put("publishedAt", publishedAt);

                if (isRemoteVersionNewer(installedVersion, tagName)) {
                    ret.put("status", "update-available");
                    ret.put("message", "Version " + tagName + " is available.");
                } else if ("android-latest".equalsIgnoreCase(tagName)) {
                    ret.put("status", "up-to-date");
                    ret.put(
                        "message",
                        "You are on v" + installedVersion + ". Check releases for preview builds."
                    );
                } else {
                    ret.put("status", "up-to-date");
                    ret.put("message", "You are up to date (v" + installedVersion + ").");
                }
                call.resolve(ret);
            } catch (Exception ex) {
                ret.put("status", "error");
                ret.put("message", "Could not check for updates. Check your internet connection.");
                call.resolve(ret);
            }
        }).start();
    }

    /**
     * Opens an HTTPS URL in the user's external Android browser.
     */
    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (rawUrl == null || !rawUrl.startsWith("https://")) {
            call.reject("Only https:// URLs are allowed.");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(rawUrl));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("Unable to open browser: " + ex.getMessage());
            }
        });
    }

    /**
     * Syncs Android system bar background and icon contrast with the app's light/dark theme.
     */
    @PluginMethod
    public void setSystemBarTheme(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }
        activity.runOnUiThread(() -> {
            Window window = activity.getWindow();
            View contentView = activity.findViewById(android.R.id.content);
            int bgColor = Color.parseColor(dark ? "#020617" : "#f8fafc");
            if (contentView != null) {
                contentView.setBackgroundColor(bgColor);
            }
            WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(window, window.getDecorView());
            controller.setAppearanceLightStatusBars(!dark);
            controller.setAppearanceLightNavigationBars(!dark);
            JSObject ret = new JSObject();
            ret.put("dark", dark);
            call.resolve(ret);
        });
    }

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

    @SuppressWarnings("deprecation")
    private static PackageInfo getPackageInfoCompat(Activity activity)
        throws PackageManager.NameNotFoundException {
        PackageManager pm = activity.getPackageManager();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(
                activity.getPackageName(),
                PackageManager.PackageInfoFlags.of(0)
            );
        }
        return pm.getPackageInfo(activity.getPackageName(), 0);
    }

    private static HttpResult fetchJson(String urlString) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(8000);
        conn.setRequestProperty("Accept", "application/vnd.github+json");
        conn.setRequestProperty("User-Agent", "ZeroTracePDF-Android");
        conn.setInstanceFollowRedirects(true);
        try {
            int code = conn.getResponseCode();
            InputStream stream = code >= 200 && code < 400
                ? conn.getInputStream()
                : conn.getErrorStream();
            String body = stream != null ? readStreamToString(stream) : "";
            return new HttpResult(code, body);
        } finally {
            conn.disconnect();
        }
    }

    private static String readStreamToString(InputStream stream) throws IOException {
        try (BufferedReader reader = new BufferedReader(
            new InputStreamReader(stream, StandardCharsets.UTF_8)
        )) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line).append('\n');
            }
            return sb.toString();
        }
    }

    private static boolean isRemoteVersionNewer(String installed, String remoteTag) {
        int[] current = parseSemver(installed);
        int[] remote = parseSemver(remoteTag);
        if (current == null || remote == null) return false;
        for (int i = 0; i < 3; i++) {
            if (remote[i] != current[i]) return remote[i] > current[i];
        }
        return false;
    }

    private static int[] parseSemver(String raw) {
        if (raw == null) return null;
        String cleaned = raw.trim();
        if (cleaned.startsWith("v") || cleaned.startsWith("V")) {
            cleaned = cleaned.substring(1);
        }
        int dash = cleaned.indexOf('-');
        if (dash >= 0) cleaned = cleaned.substring(0, dash);
        String[] parts = cleaned.split("\\.");
        if (parts.length < 2) return null;
        try {
            int major = Integer.parseInt(parts[0]);
            int minor = Integer.parseInt(parts[1]);
            int patch = parts.length >= 3 ? Integer.parseInt(parts[2]) : 0;
            return new int[] { major, minor, patch };
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static final class HttpResult {
        final int statusCode;
        final String body;

        HttpResult(int statusCode, String body) {
            this.statusCode = statusCode;
            this.body = body;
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
