package app.museloom;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String PAGES = "https://k0me1j1fan.github.io/muse-loom/";
    private WebView webView;
    private boolean triedRemote = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            webView = new WebView(this);
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            settings.setAllowFileAccessFromFileURLs(true);
            settings.setAllowUniversalAccessFromFileURLs(true);
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setMediaPlaybackRequiresUserGesture(false);
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (!request.isForMainFrame()) return;
                    String url = request.getUrl() == null ? "" : request.getUrl().toString();
                    if (!triedRemote && url.startsWith("file:")) {
                        triedRemote = true;
                        view.loadUrl(PAGES);
                        return;
                    }
                    showFallback("页面加载失败：" + error.getDescription());
                }

                @Override
                public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                    showFallback("WebView 渲染进程退出");
                    return true;
                }
            });
            webView.setBackgroundColor(0xFF14161A);
            if (state != null) {
                webView.restoreState(state);
            } else {
                webView.loadUrl("file:///android_asset/index.html");
            }
            setContentView(webView);
        } catch (Throwable error) {
            showFallback(error.toString());
        }
    }

    private void showFallback(String reason) {
        try {
            if (webView != null) {
                webView.destroy();
                webView = null;
            }
            LinearLayout layout = new LinearLayout(this);
            layout.setOrientation(LinearLayout.VERTICAL);
            layout.setGravity(Gravity.CENTER_HORIZONTAL);
            layout.setPadding(48, 96, 48, 48);
            layout.setBackgroundColor(0xFF14161A);

            TextView title = new TextView(this);
            title.setText("织灵无法在此设备启动");
            title.setTextSize(22);
            title.setTextColor(0xFFE9E5DD);
            title.setGravity(Gravity.CENTER);
            layout.addView(title);

            TextView detail = new TextView(this);
            String webview = "未知";
            try {
                if (Build.VERSION.SDK_INT >= 26 && WebView.getCurrentWebViewPackage() != null) {
                    webview = WebView.getCurrentWebViewPackage().packageName + " "
                        + WebView.getCurrentWebViewPackage().versionName;
                }
            } catch (Throwable ignored) {
            }
            detail.setText("\n原因：" + reason + "\n\nWebView：" + webview
                + "\n\n可以先点下面的按钮用浏览器打开；把这段文字发给我，我据此修 APK。");
            detail.setTextSize(14);
            detail.setTextColor(0xFF9AA0AA);
            detail.setPadding(0, 24, 0, 32);
            layout.addView(detail);

            Button open = new Button(this);
            open.setText("用浏览器打开");
            open.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View view) {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(PAGES)));
                }
            });
            layout.addView(open);

            Button copy = new Button(this);
            copy.setText("复制错误信息");
            copy.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View view) {
                    android.content.ClipboardManager clipboard =
                        (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                    clipboard.setPrimaryClip(android.content.ClipData.newPlainText("MuseLoom error",
                        "MuseLoom " + reason + " / WebView " + "见屏幕"));
                    android.widget.Toast.makeText(MainActivity.this, "已复制", android.widget.Toast.LENGTH_SHORT).show();
                }
            });
            layout.addView(copy);

            ScrollView scroll = new ScrollView(this);
            scroll.addView(layout);
            setContentView(scroll);
        } catch (Throwable ignored) {
            finish();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (webView != null) webView.saveState(out);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView != null) {
            String script = "(function(){var b=document.querySelector('.detail-head .btn');if(b){b.click();return '1';}return '0';})()";
            webView.evaluateJavascript(script, new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (!"\"1\"".equals(value)) {
                        finish();
                    }
                }
            });
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }
}
