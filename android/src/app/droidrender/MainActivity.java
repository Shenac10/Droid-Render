package app.droidrender;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;

public class MainActivity extends Activity {
  private static final String HOST = "appassets.androidplatform.net";
  private WebView web;
  private ValueCallback<Uri[]> chooser;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    web = new WebView(this);
    setContentView(web);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    web.addJavascriptInterface(new Saver(), "AndroidSaver");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        // Igual que colab/render.mjs: estos servidores pueden bloquear por CORS, así que los pide la app.
        String h = u.getHost();
        if (("osudroid.moe".equals(h) || "new.osudroid.moe".equals(h) || "odp.mysterken.com".equals(h) || "flagcdn.com".equals(h))
            && "https".equals(u.getScheme()) && "GET".equals(r.getMethod())) return proxy(u.toString(), r.getRequestHeaders());
        if (!HOST.equals(u.getHost())) return null;
        String p = u.getPath().equals("/") ? "/index.html" : u.getPath();
        try {
          InputStream in = p.equals("/shim.js") ? getAssets().open("shim.js") : getAssets().open("www" + p);
          if (p.equals("/index.html")) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
            in.close();
            String html = o.toString("UTF-8").replace("<head>", "<head><script src=\"/shim.js\"></script>");
            in = new ByteArrayInputStream(html.getBytes("UTF-8"));
          }
          String mime = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript"
              : p.endsWith(".css") ? "text/css" : p.endsWith(".png") ? "image/png" : p.endsWith(".svg") ? "image/svg+xml"
              : p.endsWith(".woff2") ? "font/woff2" : p.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
          return new WebResourceResponse(mime, "UTF-8", in);
        } catch (IOException e) {
          return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
        }
      }
      public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (HOST.equals(r.getUrl().getHost())) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { }
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
        if (chooser != null) chooser.onReceiveValue(null);
        chooser = cb;
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
        try { startActivityForResult(i, 1); } catch (ActivityNotFoundException e) { chooser = null; return false; }
        return true;
      }
    });
    web.loadUrl("https://" + HOST + "/index.html");
  }

  private WebResourceResponse proxy(String url, java.util.Map<String, String> sent) {
    java.util.Map<String, String> headers = new java.util.HashMap<String, String>();
    headers.put("Access-Control-Allow-Origin", "*");
    try {
      java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
      c.setConnectTimeout(8000);
      c.setReadTimeout(8000);
      for (String key : new String[] { "User-Agent", "Accept", "Accept-Language" }) {
        if (sent.get(key) != null) c.setRequestProperty(key, sent.get(key));
      }
      int code = c.getResponseCode();
      if (code >= 300 && code < 400) code = 502;
      InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
      if (in == null) in = new ByteArrayInputStream(new byte[0]);
      String type = c.getContentType() == null ? "application/octet-stream" : c.getContentType().split(";")[0];
      return new WebResourceResponse(type, "UTF-8", code, "Proxy", headers, in);
    } catch (IOException e) {
      return new WebResourceResponse("application/json", "UTF-8", 502, "Proxy", headers, new ByteArrayInputStream(new byte[0]));
    }
  }

  @Override protected void onActivityResult(int req, int res, Intent data) {
    if (req != 1 || chooser == null) return;
    Uri[] out = null;
    if (res == RESULT_OK && data != null) {
      if (data.getClipData() != null) {
        out = new Uri[data.getClipData().getItemCount()];
        for (int i = 0; i < out.length; i++) out[i] = data.getClipData().getItemAt(i).getUri();
      } else if (data.getData() != null) out = new Uri[] { data.getData() };
    }
    chooser.onReceiveValue(out);
    chooser = null;
  }

  @Override public void onBackPressed() { moveTaskToBack(true); }

  private void toast(final String m) {
    runOnUiThread(new Runnable() { public void run() { Toast.makeText(MainActivity.this, m, Toast.LENGTH_LONG).show(); } });
  }

  // Guarda en Descargas/DroidRender (MediaStore, Android 10+).
  private class Saver {
    private Uri uri;
    private OutputStream out;
    private boolean english;
    @JavascriptInterface public void language(String code) { english = "en".equals(code); }
    @JavascriptInterface public boolean begin(String name, String mime) {
      if (out != null) return false;
      try {
        ContentValues v = new ContentValues();
        v.put("_display_name", name);
        v.put("mime_type", mime);
        v.put("relative_path", "Download/DroidRender");
        v.put("is_pending", 1);
        uri = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
        out = getContentResolver().openOutputStream(uri);
        toast((english ? "Saving " : "Guardando ") + name + "…");
        return true;
      } catch (Exception e) { fail(e.toString()); return false; }
    }
    @JavascriptInterface public boolean chunk(String b64) {
      try { out.write(Base64.decode(b64, Base64.DEFAULT)); return true; }
      catch (Exception e) { fail(e.toString()); return false; }
    }
    @JavascriptInterface public void end() {
      try {
        out.close(); out = null;
        ContentValues v = new ContentValues();
        v.put("is_pending", 0);
        getContentResolver().update(uri, v, null, null);
        toast(english ? "Saved to Downloads/DroidRender" : "Guardado en Descargas/DroidRender");
      } catch (Exception e) { fail(e.toString()); }
    }
    @JavascriptInterface public void fail(String why) {
      try { if (out != null) out.close(); if (uri != null) getContentResolver().delete(uri, null, null); } catch (Exception ignored) { }
      out = null; uri = null;
      toast((english ? "Could not save: " : "No se pudo guardar: ") + why);
    }
  }
}
