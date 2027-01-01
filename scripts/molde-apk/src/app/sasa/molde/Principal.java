package app.sasa.molde;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.MimeTypeMap;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.Locale;

/** Abre o jogo ou site guardado em assets/www. Nada depende da internet, a não ser o que a própria página buscar. */
public class Principal extends Activity {
    private static final String CASA = "app.sasa.invalid";
    private WebView web;
    private boolean jogo;
    private long voltar;
    private ValueCallback<Uri[]> escolha;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        try { getAssets().open("jogo").close(); jogo = true; } catch (IOException e) { jogo = false; }
        if (jogo) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        abrir(b);
    }

    private void abrir(Bundle b) {
        web = new WebView(this);
        web.setBackgroundColor(jogo ? 0xFF000000 : 0xFFFFFFFF);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (escolha != null) escolha.onReceiveValue(null);
                escolha = cb;
                try { startActivityForResult(p.createIntent(), 7); return true; } catch (Exception e) { escolha = null; return false; }
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return CASA.equals(r.getUrl().getHost()) ? arquivo(r.getUrl()) : null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (CASA.equals(r.getUrl().getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception e) { Toast.makeText(Principal.this, "Nenhum aplicativo abre este link.", Toast.LENGTH_SHORT).show(); }
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { v.destroy(); abrir(null); return true; }
        });
        setContentView(web);
        if (b == null || web.restoreState(b) == null) web.loadUrl("https://" + CASA + "/" + inicio());
        tela();
    }

    private String inicio() {
        try (InputStream i = getAssets().open("inicio")) { byte[] x = new byte[2000]; int n = i.read(x); return Uri.encode(new String(x, 0, n, "UTF-8"), "/"); } catch (IOException e) { return "index.html"; }
    }

    private WebResourceResponse arquivo(Uri u) {
        String p = u.getPath() == null ? "/" : u.getPath();
        if (p.endsWith("/")) p += "index.html";
        try {
            String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT), m = tipo(e);
            boolean txt = m.startsWith("text/") || m.endsWith("javascript") || m.endsWith("json") || m.endsWith("svg+xml");
            return new WebResourceResponse(m, txt ? "utf-8" : null, getAssets().open("www" + p));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }

    private static String tipo(String e) {
        switch (e) {
            case "html": case "htm": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": case "webmanifest": return "application/json";
            case "svg": return "image/svg+xml";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "wasm": return "application/wasm";
            case "webp": return "image/webp";
            case "glb": return "model/gltf-binary";
        }
        String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(e);
        return m == null ? "application/octet-stream" : m;
    }

    private void tela() {
        if (jogo) web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override public void onWindowFocusChanged(boolean tem) { super.onWindowFocusChanged(tem); if (tem) tela(); }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); if (!jogo) web.saveState(b); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); tela(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
    @Override protected void onActivityResult(int q, int r, Intent d) {
        if (q == 7 && escolha != null) { escolha.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r, d)); escolha = null; } else super.onActivityResult(q, r, d);
    }
    @Override public void onBackPressed() {
        if (!jogo && web.canGoBack()) { web.goBack(); return; }
        if (System.currentTimeMillis() - voltar < 2500) { finish(); return; }
        voltar = System.currentTimeMillis();
        Toast.makeText(this, "Toque de novo para sair", Toast.LENGTH_SHORT).show();
    }
}
