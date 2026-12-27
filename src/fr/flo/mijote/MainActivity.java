package fr.flo.mijote;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.speech.tts.TextToSpeech;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

public class MainActivity extends Activity {
    private static final String HOST = "mijote.local", BASE = "https://" + HOST + "/";
    private static final int PICK_FILE = 1, PICK_PHOTO = 2, EXPORT = 3, NOTIF = 4;
    private static final int MAX_FILE = 25 * 1024 * 1024;
    private static WeakReference<MainActivity> current = new WeakReference<>(null);

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newFixedThreadPool(2);
    private WebView app, web;
    private LinearLayout browser;
    private TextView webTitle;
    private Button importBtn;
    private ProgressBar progress;
    private String extractJs = "", found = "", exportText = "", photoId = "", altUrl = "";
    private boolean ready, autoImport, dark;
    private final java.util.ArrayList<String> queue = new java.util.ArrayList<>();
    private final java.util.concurrent.ConcurrentHashMap<String, byte[]> pdfs = new java.util.concurrent.ConcurrentHashMap<>();
    private TextToSpeech tts;
    private boolean ttsReady;

    /** Envoie un évènement à l'interface si elle est ouverte. */
    static void emit(String type, String json) {
        MainActivity m = current.get();
        if (m != null) m.send(type, json);
    }

    private void send(String type, String json) {
        ui.post(() -> {
            String js = "App.on(" + JSONObject.quote(type) + "," + json.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")";
            if (ready) app.evaluateJavascript(js, null); else queue.add(js);
        });
    }

    @SuppressLint({"SetJavaScriptEnabled"})
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        current = new WeakReference<>(this);
        Timers.channels(this);
        FrameLayout root = new FrameLayout(this);
        setContentView(root);
        app = new WebView(this);
        app.setBackgroundColor(getColor(R.color.bg));
        app.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = app.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        app.addJavascriptInterface(new Bridge(), "Native");
        app.setWebChromeClient(new WebChromeClient());
        app.setWebViewClient(new WebViewClient() {
            // Seule l'interface locale se charge ici : le pont natif n'est jamais exposé à un site.
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return HOST.equals(r.getUrl().getHost()) ? local(r.getUrl().getPath()) : null;
            }
        });
        root.addView(app);
        buildBrowser(root);
        try (InputStream in = getAssets().open("extract.js")) { extractJs = new String(readAll(in), StandardCharsets.UTF_8); } catch (IOException ignored) { }
        app.loadUrl(BASE + "index.html");
        if (b == null) handle(getIntent());
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); handle(i); }

    private void handle(Intent i) {
        if (i == null) return;
        if (Intent.ACTION_SEND.equals(i.getAction())) {
            String t = i.getStringExtra(Intent.EXTRA_TEXT);
            Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM);
            if (t != null) send("shared", JSONObject.quote(t));
            else if (u != null) io.execute(() -> readUris(new Uri[]{u}));
        } else if (i.hasExtra("rid")) {
            closeBrowser();
            try { send("goto", new JSONObject().put("rid", i.getStringExtra("rid")).put("step", i.getIntExtra("step", 0)).toString()); } catch (JSONException ignored) { }
        }
    }

    @Override protected void onDestroy() {
        if (current.get() == this) current.clear();
        if (tts != null) tts.shutdown();
        io.shutdown();
        app.destroy();
        web.destroy();
        super.onDestroy();
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); if (tts != null) tts.stop(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); send("timers", Timers.all(this).toString()); }

    @Override public void onBackPressed() {
        if (browser.getVisibility() == View.VISIBLE) {
            if (web.canGoBack()) web.goBack(); else closeBrowser();
        } else if (ready) app.evaluateJavascript("App.back()", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
        else super.onBackPressed();
    }

    /* ---------- Fichiers locaux de l'interface ---------- */

    private WebResourceResponse local(String path) {
        try {
            if (path == null || path.contains("..")) throw new IOException("chemin");
            InputStream in;
            String type;
            if (path.startsWith("/pdf/")) { // servi une seule fois à l'interface, puis oublié
                byte[] pdf = pdfs.remove(path.substring(5));
                if (pdf == null) throw new IOException("pdf");
                in = new ByteArrayInputStream(pdf); type = "application/pdf";
            } else if (path.startsWith("/img/")) { in = new FileInputStream(new File(images(), path.substring(5))); type = "image/jpeg"; }
            else {
                in = getAssets().open(path.substring(1));
                type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".woff2") ? "font/woff2" : "text/html";
            }
            return new WebResourceResponse(type, type.startsWith("text") ? "utf-8" : null, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
        }
    }

    private File images() { File d = new File(getFilesDir(), "img"); d.mkdirs(); return d; }

    static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) { o.write(buf, 0, n); if (o.size() > MAX_FILE) throw new IOException("Fichier trop gros (25 Mo maximum)"); }
        return o.toByteArray();
    }

    /* ---------- Navigateur de recettes ---------- */

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    @SuppressLint("SetJavaScriptEnabled")
    private void buildBrowser(FrameLayout root) {
        browser = new LinearLayout(this);
        browser.setOrientation(LinearLayout.VERTICAL);
        browser.setBackgroundColor(0xFF0C4A53);
        browser.setClickable(true);
        browser.setVisibility(View.GONE);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        Button close = flat("✕", 20);
        close.setContentDescription("Fermer le navigateur");
        close.setOnClickListener(v -> closeBrowser());
        bar.addView(close, new LinearLayout.LayoutParams(dp(56), dp(52)));
        webTitle = new TextView(this);
        webTitle.setTextColor(Color.WHITE);
        webTitle.setTextSize(16);
        webTitle.setSingleLine(true);
        webTitle.setEllipsize(TextUtils.TruncateAt.END);
        bar.addView(webTitle, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button reload = flat("↻", 20);
        reload.setContentDescription("Recharger la page");
        reload.setOnClickListener(v -> web.reload());
        bar.addView(reload, new LinearLayout.LayoutParams(dp(56), dp(52)));
        browser.addView(bar);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFFFFC43D));
        browser.addView(progress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView v, int p) { progress.setProgress(p); progress.setVisibility(p >= 100 ? View.INVISIBLE : View.VISIBLE); }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !isHttp(r.getUrl()); }
            @Override public void onPageStarted(WebView v, String url, Bitmap f) { setFound(""); webTitle.setText(Uri.parse(url).getHost()); }
            @Override public void onPageFinished(WebView v, String url) { detect(); }
            // Page de recherche disparue (refonte du site) : on passe par le moteur de recherche
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (!r.isForMainFrame() || altUrl.isEmpty()) return;
                int c = e.getStatusCode();
                if (c == 404 || c == 410) {
                    String u = altUrl;
                    altUrl = "";
                    Toast.makeText(MainActivity.this, "La recherche du site a changé, je passe par DuckDuckGo", Toast.LENGTH_LONG).show();
                    v.post(() -> v.loadUrl(u));
                }
            }
        });
        browser.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        importBtn = flat("", 16);
        importBtn.setSingleLine(true);
        importBtn.setEllipsize(TextUtils.TruncateAt.END);
        importBtn.setOnClickListener(v -> importFound());
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(60));
        browser.addView(importBtn, p);
        root.addView(browser);
        setFound("");
    }

    private Button flat(String t, int size) {
        Button b = new Button(this, null, android.R.attr.borderlessButtonStyle);
        b.setText(t);
        b.setAllCaps(false);
        b.setTextSize(size);
        b.setTextColor(Color.WHITE);
        return b;
    }

    private static boolean isHttp(Uri u) { return u != null && ("https".equals(u.getScheme()) || "http".equals(u.getScheme())); }

    private void setFound(String json) {
        if (json.equals(found) && importBtn.getText().length() > 0) return;
        found = json;
        String name = "";
        if (!json.isEmpty()) try { name = new JSONObject(json).getJSONObject("recipe").optString("name", ""); } catch (JSONException ignored) { }
        boolean ok = !json.isEmpty();
        importBtn.setEnabled(ok);
        importBtn.setText(ok ? "Importer « " + android.text.Html.fromHtml(name, 0) + " »" : "Ouvre une recette pour l'importer");
        importBtn.setBackgroundColor(ok ? 0xFFFFC43D : 0xFF0C4A53);
        importBtn.setTextColor(ok ? 0xFF1D1600 : 0xFFB9D3D6);
    }

    // Relu toutes les 1,5 s tant que le navigateur est ouvert : certains sites chargent la recette après coup.
    private final Runnable watch = new Runnable() {
        @Override public void run() { if (browser.getVisibility() == View.VISIBLE) { detect(); ui.postDelayed(this, 1500); } }
    };

    private void detect() {
        web.evaluateJavascript(extractJs, r -> {
            String v = "";
            try { Object o = new JSONTokener(String.valueOf(r)).nextValue(); if (o instanceof String) v = (String) o; } catch (JSONException ignored) { }
            if (browser.getVisibility() != View.VISIBLE) return;
            setFound(v);
            if (autoImport && !v.isEmpty()) importFound();
        });
    }

    private void importFound() {
        if (found.isEmpty()) return;
        String f = found;
        autoImport = false;
        closeBrowser();
        send("web", f);
    }

    private void closeBrowser() {
        if (browser.getVisibility() != View.VISIBLE) return;
        browser.setVisibility(View.GONE);
        ui.removeCallbacks(watch);
        web.stopLoading();
        web.loadUrl("about:blank");
        bars();
    }

    private void bars() {
        boolean br = browser.getVisibility() == View.VISIBLE;
        int c = br ? 0xFF0C4A53 : dark ? 0xFF0D1719 : 0xFFF2F6F5;
        getWindow().setStatusBarColor(c);
        getWindow().setNavigationBarColor(c);
        int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(br || dark ? 0 : f);
    }

    /* ---------- Import, photo, export ---------- */

    @Override protected void onActivityResult(int req, int res, Intent d) {
        super.onActivityResult(req, res, d);
        if (res != RESULT_OK || d == null) return;
        Uri u = d.getData();
        if (req == PICK_FILE) {
            ClipData cd = d.getClipData();
            Uri[] list = cd == null ? new Uri[]{u} : new Uri[cd.getItemCount()];
            if (cd != null) for (int i = 0; i < list.length; i++) list[i] = cd.getItemAt(i).getUri();
            io.execute(() -> readUris(list));
        } else if (req == PICK_PHOTO && u != null) {
            String id = photoId;
            io.execute(() -> {
                try (InputStream in = getContentResolver().openInputStream(u)) { storeImage(id, readAll(in)); }
                catch (Exception e) { toast("Photo illisible"); }
            });
        } else if (req == EXPORT && u != null) {
            String t = exportText;
            io.execute(() -> {
                try (OutputStream o = getContentResolver().openOutputStream(u, "wt")) { o.write(t.getBytes(StandardCharsets.UTF_8)); toast("Sauvegarde enregistrée"); }
                catch (Exception e) { toast("Échec de l'enregistrement : " + e.getMessage()); }
            });
        }
    }

    private void readUris(Uri[] list) {
        JSONArray out = new JSONArray();
        for (Uri u : list) {
            if (u == null) continue;
            String name = "fichier";
            try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
            } catch (Exception ignored) { }
            try (InputStream in = getContentResolver().openInputStream(u)) {
                byte[] b = readAll(in);
                if (isPdf(b)) {
                    String key = java.util.UUID.randomUUID().toString();
                    pdfs.put(key, b);
                    out.put(new JSONObject().put("name", name).put("pdf", key));
                } else out.put(new JSONObject().put("name", name).put("text", toText(b)));
            } catch (Exception e) {
                try { out.put(new JSONObject().put("name", name).put("error", String.valueOf(e.getMessage()))); } catch (JSONException ignored) { }
            }
        }
        send("files", out.toString());
    }

    private static boolean isPdf(byte[] b) { // l'en-tête peut être précédé de quelques octets
        for (int i = 0; i < Math.min(b.length - 4, 1024); i++) if (b[i] == '%' && b[i + 1] == 'P' && b[i + 2] == 'D' && b[i + 3] == 'F') return true;
        return false;
    }

    private static String toText(byte[] b) throws IOException {
        if (b.length > 4 && b[0] == 'P' && b[1] == 'K') { // Word (.docx)
            try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(b))) {
                ZipEntry e;
                while ((e = z.getNextEntry()) != null) if (e.getName().equals("word/document.xml")) {
                    return new String(readAll(z), StandardCharsets.UTF_8).replaceAll("</w:p>|<w:br[^>]*/>", "\n").replaceAll("<w:tab/>", " ").replaceAll("<[^>]+>", "");
                }
            }
            throw new IOException("Format non reconnu");
        }
        try { return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(b)).toString(); }
        catch (CharacterCodingException e) {
            for (int i = 0; i < Math.min(b.length, 2000); i++) if (b[i] == 0) throw new IOException("Format non reconnu");
            return new String(b, Charset.forName("windows-1252"));
        }
    }

    private void storeImage(String id, byte[] data) throws IOException, JSONException {
        if (!id.matches("[a-z0-9]+")) throw new IOException("id");
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, o);
        if (o.outWidth <= 0) throw new IOException("image");
        o.inSampleSize = 1;
        while (Math.max(o.outWidth, o.outHeight) / (o.inSampleSize * 2) >= 1000) o.inSampleSize *= 2;
        o.inJustDecodeBounds = false;
        Bitmap bm = BitmapFactory.decodeByteArray(data, 0, data.length, o);
        if (bm == null) throw new IOException("image");
        try (FileOutputStream f = new FileOutputStream(new File(images(), id + ".jpg"))) { bm.compress(Bitmap.CompressFormat.JPEG, 82, f); }
        send("image", new JSONObject().put("id", id).put("v", System.currentTimeMillis()).toString());
    }

    private void toast(String t) { ui.post(() -> Toast.makeText(this, t, Toast.LENGTH_LONG).show()); }

    private void launch(Intent i, int req) {
        try { startActivityForResult(i, req); } catch (ActivityNotFoundException e) { toast("Aucune appli de fichiers disponible"); }
    }

    /* ---------- Pont appelé par l'interface ---------- */

    private final class Bridge {
        private final Context c = MainActivity.this;

        @JavascriptInterface public void ready() {
            ui.post(() -> { ready = true; for (String js : queue) app.evaluateJavascript(js, null); queue.clear(); });
        }

        @JavascriptInterface public String read(String name) {
            File f = new File(getFilesDir(), safe(name));
            try (InputStream in = new FileInputStream(f)) { return new String(readAll(in), StandardCharsets.UTF_8); } catch (IOException e) { return ""; }
        }

        // Écriture atomique : une coupure en plein enregistrement n'abîme pas les recettes
        @JavascriptInterface public synchronized boolean write(String name, String data) {
            File f = new File(getFilesDir(), safe(name)), tmp = new File(getFilesDir(), safe(name) + ".tmp");
            try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(data.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
            catch (IOException e) { toast("Enregistrement impossible : " + e.getMessage()); return false; }
            return tmp.renameTo(f);
        }

        private String safe(String n) { return "d_" + n.replaceAll("[^a-z]", "") + ".json"; }

        @JavascriptInterface public String timers() { return Timers.all(c).toString(); }

        @JavascriptInterface public void startTimer(String label, String rid, int step, int sec) {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIF);
            Timers.start(c, label, rid, step, sec);
        }

        @JavascriptInterface public void timer(String what, int id) { Timers.action(c, what, id); }

        @JavascriptInterface public void browse(String url, String alt, boolean auto) {
            ui.post(() -> {
                if (!isHttp(Uri.parse(url))) return;
                autoImport = auto;
                altUrl = alt == null ? "" : alt;
                setFound("");
                browser.setVisibility(View.VISIBLE);
                bars();
                web.loadUrl(url);
                web.clearHistory();
                ui.postDelayed(() -> web.clearHistory(), 400);
                ui.removeCallbacks(watch);
                ui.postDelayed(watch, 1500);
            });
        }

        @JavascriptInterface public void pickFile() {
            ui.post(() -> launch(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), PICK_FILE));
        }

        @JavascriptInterface public void pickPhoto(String id) {
            ui.post(() -> { photoId = id; launch(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), PICK_PHOTO); });
        }

        @JavascriptInterface public void export(String name, String text) {
            ui.post(() -> { exportText = text; launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), EXPORT); });
        }

        @JavascriptInterface public void share(String text) {
            ui.post(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)));
        }

        @JavascriptInterface public void fetchImage(String id, String url) {
            io.execute(() -> {
                HttpURLConnection h = null;
                try {
                    h = (HttpURLConnection) new URL(url.replaceFirst("^http:", "https:")).openConnection();
                    h.setConnectTimeout(15000);
                    h.setReadTimeout(20000);
                    try (InputStream in = h.getInputStream()) { storeImage(id, readAll(in)); }
                } catch (Exception ignored) { /* la recette reste utilisable sans photo */ } finally { if (h != null) h.disconnect(); }
            });
        }

        @JavascriptInterface public void deleteImage(String id) { if (id.matches("[a-z0-9]+")) new File(images(), id + ".jpg").delete(); }

        @JavascriptInterface public void keepOn(boolean on) {
            ui.post(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
        }

        @JavascriptInterface public boolean systemDark() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }

        @JavascriptInterface public void theme(boolean d) { ui.post(() -> { dark = d; app.setBackgroundColor(d ? 0xFF0D1719 : 0xFFF2F6F5); bars(); }); }

        @JavascriptInterface public void speak(String text) {
            ui.post(() -> {
                if (tts == null) {
                    tts = new TextToSpeech(c, st -> {
                        ttsReady = st == TextToSpeech.SUCCESS;
                        if (!ttsReady) { toast("Aucune voix de synthèse installée"); tts = null; return; }
                        int l = tts.setLanguage(Locale.FRANCE);
                        if (l < 0) toast("Voix française à installer dans les réglages Android");
                        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "etape");
                    });
                } else if (ttsReady) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "etape");
            });
        }

        @JavascriptInterface public void hush() { ui.post(() -> { if (tts != null) tts.stop(); }); }
    }
}
