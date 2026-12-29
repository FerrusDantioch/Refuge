/* Refuge — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

package com.omnisysteme.refuge;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private PermissionRequest pendingAudioRequest;
    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;

    private final ActivityResultLauncher<String> audioPermissionLauncher = registerForActivityResult(
        new ActivityResultContracts.RequestPermission(),
        isGranted -> {
            PermissionRequest request = pendingAudioRequest;
            pendingAudioRequest = null;
            if (request == null) {
                return;
            }
            if (Boolean.TRUE.equals(isGranted)) {
                request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            } else {
                request.deny();
            }
        }
    );

    private final ActivityResultLauncher<String[]> locationPermissionLauncher = registerForActivityResult(
        new ActivityResultContracts.RequestMultiplePermissions(),
        results -> {
            GeolocationPermissions.Callback callback = pendingGeoCallback;
            String origin = pendingGeoOrigin;
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
            if (callback == null || origin == null) {
                return;
            }
            boolean granted =
                Boolean.TRUE.equals(results.get(Manifest.permission.ACCESS_FINE_LOCATION)) ||
                Boolean.TRUE.equals(results.get(Manifest.permission.ACCESS_COARSE_LOCATION));
            callback.invoke(origin, granted, false);
        }
    );

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configurerBarresSystemeEtInsets();
        configurerClientsWebView();
    }

    private void configurerBarresSystemeEtInsets() {
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            View root = findViewById(android.R.id.content);
            if (root != null) {
                root.setBackgroundColor(ContextCompat.getColor(this, R.color.colorPrimary));
                ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
                    Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                    v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                    return WindowInsetsCompat.CONSUMED;
                });
                ViewCompat.requestApplyInsets(root);
            }
        }
    }

    private void configurerClientsWebView() {
        Bridge bridge = getBridge();
        if (bridge == null || bridge.getWebView() == null) {
            return;
        }

        bridge.setWebViewClient(
            new BridgeWebViewClient(bridge) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (request != null && ouvrirLienExterneSiApplicable(request.getUrl())) {
                        return true;
                    }
                    return super.shouldOverrideUrlLoading(view, request);
                }

                @Deprecated
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, String url) {
                    if (url != null && ouvrirLienExterneSiApplicable(Uri.parse(url))) {
                        return true;
                    }
                    return super.shouldOverrideUrlLoading(view, url);
                }
            }
        );

        bridge
            .getWebView()
            .setWebChromeClient(
                new BridgeWebChromeClient(bridge) {
                    @Override
                    public void onPermissionRequest(final PermissionRequest request) {
                        if (request == null) {
                            return;
                        }
                        String[] resources = request.getResources();
                        if (resources == null || resources.length == 0) {
                            request.deny();
                            return;
                        }
                        boolean uniquementAudio = true;
                        for (String res : resources) {
                            if (!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                                uniquementAudio = false;
                                break;
                            }
                        }
                        if (!uniquementAudio) {
                            request.deny();
                            return;
                        }

                        if (
                            ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) ==
                            PackageManager.PERMISSION_GRANTED
                        ) {
                            runOnUiThread(() ->
                                request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE })
                            );
                            return;
                        }

                        runOnUiThread(() -> {
                            if (pendingAudioRequest != null) {
                                pendingAudioRequest.deny();
                            }
                            pendingAudioRequest = request;
                            audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO);
                        });
                    }

                    @Override
                    public void onGeolocationPermissionsShowPrompt(
                        String origin,
                        GeolocationPermissions.Callback callback
                    ) {
                        if (callback == null || origin == null) {
                            return;
                        }
                        boolean fineOk =
                            ContextCompat.checkSelfPermission(
                                MainActivity.this,
                                Manifest.permission.ACCESS_FINE_LOCATION
                            ) ==
                            PackageManager.PERMISSION_GRANTED;
                        boolean coarseOk =
                            ContextCompat.checkSelfPermission(
                                MainActivity.this,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                            ) ==
                            PackageManager.PERMISSION_GRANTED;

                        if (fineOk || coarseOk) {
                            callback.invoke(origin, true, false);
                            return;
                        }

                        runOnUiThread(() -> {
                            if (pendingGeoCallback != null && pendingGeoOrigin != null) {
                                pendingGeoCallback.invoke(pendingGeoOrigin, false, false);
                            }
                            pendingGeoOrigin = origin;
                            pendingGeoCallback = callback;
                            locationPermissionLauncher.launch(
                                new String[] {
                                    Manifest.permission.ACCESS_FINE_LOCATION,
                                    Manifest.permission.ACCESS_COARSE_LOCATION,
                                }
                            );
                        });
                    }
                }
            );
    }

    private boolean ouvrirLienExterneSiApplicable(Uri url) {
        if (url == null) {
            return false;
        }
        String scheme = url.getScheme() != null ? url.getScheme().toLowerCase(Locale.ROOT) : "";
        if ("sms".equals(scheme) || "tel".equals(scheme) || "mailto".equals(scheme)) {
            lancerIntentExterne(url);
            return true;
        }
        if ("https".equals(scheme)) {
            String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.ROOT) : "";
            String appUrl = getBridge() != null ? getBridge().getAppUrl() : null;
            Uri appUri = appUrl != null ? Uri.parse(appUrl) : null;
            String appHost = appUri != null && appUri.getHost() != null
                ? appUri.getHost().toLowerCase(Locale.ROOT)
                : "localhost";
            if (!host.isEmpty() && !host.equals(appHost) && !"localhost".equals(host)) {
                lancerIntentExterne(url);
                return true;
            }
        }
        return false;
    }

    private void lancerIntentExterne(Uri url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, url);
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            // Aucune application installée pour ce schéma (ex. SMS/téléphone absent)
        }
    }
}
