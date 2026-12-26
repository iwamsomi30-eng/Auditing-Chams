package tz.go.gpsa.auditingchamps;

import android.app.Dialog;
import android.net.Uri;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Map;

/** Shows GIMIS's own login page and hands back the session token once GIMIS has signed the person in. */
@CapacitorPlugin(name = "GimisLogin")
public class GimisLoginPlugin extends Plugin {
    private boolean done;

    @PluginMethod
    public void login(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            clear();
            done = false;
            Dialog dialog = new Dialog(getActivity(), android.R.style.Theme_DeviceDefault_Light_NoActionBar);
            WebView web = new WebView(getActivity());
            web.getSettings().setJavaScriptEnabled(true);
            web.getSettings().setDomStorageEnabled(true);
            web.setWebViewClient(new WebViewClient() {
                @Override
                public void doUpdateVisitedHistory(WebView view, String address, boolean isReload) {
                    String path = Uri.parse(address).getPath();
                    // Password accepted: GIMIS's own dashboard is never shown
                    if (path != null && path.matches("/(home|inventory|store|pe|settings|reports|billing|vehicles|property-mgt|profile)(/.*)?"))
                        view.setVisibility(android.view.View.INVISIBLE);
                }

                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    Uri url = request.getUrl();
                    if (!"gimis.gpsa.go.tz".equals(url.getHost())) return null;
                    String token = url.isHierarchical() ? url.getQueryParameter("access_token") : null;
                    for (Map.Entry<String, String> h : request.getRequestHeaders().entrySet()) {
                        if (h.getKey().equalsIgnoreCase("authorization") && h.getValue().startsWith("Bearer "))
                            token = h.getValue().substring(7);
                    }
                    if (token != null) finish(token);
                    return null;
                }

                private void finish(String token) {
                    getActivity().runOnUiThread(() -> {
                        if (done) return;
                        done = true;
                        dialog.dismiss();
                        web.destroy();
                        call.resolve(new JSObject().put("token", token));
                    });
                }
            });
            android.widget.FrameLayout box = new android.widget.FrameLayout(getActivity());
            android.widget.TextView note = new android.widget.TextView(getActivity());
            note.setText("Opening Auditing Chams…");
            note.setGravity(android.view.Gravity.CENTER);
            box.addView(note);
            box.addView(web);
            dialog.setContentView(box);
            dialog.setOnCancelListener(d -> call.reject("Sign in was cancelled."));
            dialog.show();
            web.loadUrl("https://gimis.gpsa.go.tz/login");
        });
    }

    @PluginMethod
    public void logout(PluginCall call) {
        getActivity().runOnUiThread(() -> { clear(); call.resolve(); });
    }

    private void clear() {
        CookieManager.getInstance().removeAllCookies(null);
        WebStorage.getInstance().deleteOrigin("https://gimis.gpsa.go.tz");
    }
}
