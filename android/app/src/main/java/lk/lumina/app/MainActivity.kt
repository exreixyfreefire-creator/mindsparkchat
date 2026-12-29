package lk.lumina.app

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private val appUrl = "https://exreixyfreefire-creator.github.io/luminaedu/"

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        filePathCallback?.onReceiveValue(uris)
        filePathCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.parseColor("#0A0512")
        window.navigationBarColor = Color.parseColor("#0A0512")

        webView = WebView(this)
        webView.setBackgroundColor(Color.parseColor("#0A0512"))
        setContentView(webView)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.allowFileAccess = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE

        webView.addJavascriptInterface(AndroidBiometricBridge(), "LuminaAndroidBio")

        webView.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                injectNativeBiometricWrapper()
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                injectNativeBiometricWrapper()
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: ""
                if (scheme in listOf("tel", "mailto", "whatsapp", "tg") || uri.host?.contains("wa.me") == true) {
                    try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) {}
                    return true
                }
                return false
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    val intent = params?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }
        }

        webView.loadUrl(appUrl)
    }

    private fun injectNativeBiometricWrapper() {
        val js = """
            (function() {
              if (window.LuminaNativeBiometric) return;
              const pending = {};
              let seq = 1;
              window.__luminaNativeBioResolve = function(id, payload) {
                const cb = pending[id];
                if (cb) { delete pending[id]; cb(payload); }
              };
              window.LuminaNativeBiometric = {
                platform: "android",
                isAvailable: function() { return true; },
                authenticate: function(reason) {
                  return new Promise(function(resolve) {
                    const id = "abio_" + (seq++);
                    pending[id] = resolve;
                    try {
                      window.LuminaAndroidBio.authenticate(id, String(reason || "Unlock Lumina Edu LK"));
                    } catch (e) {
                      delete pending[id];
                      resolve({ success: false, error: e.message || "Android biometric bridge error" });
                    }
                  });
                }
              };
            })();
        """.trimIndent()
        webView.evaluateJavascript(js, null)
    }

    private fun resolveBiometricJS(reqId: String, payload: JSONObject) {
        val safeId = reqId.replace("'", "")
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__luminaNativeBioResolve && window.__luminaNativeBioResolve('$safeId', ${payload});",
                null
            )
        }
    }

    inner class AndroidBiometricBridge {
        @JavascriptInterface
        fun authenticate(reqId: String, reason: String) {
            runOnUiThread {
                val authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG or
                    BiometricManager.Authenticators.BIOMETRIC_WEAK or
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL

                val executor = ContextCompat.getMainExecutor(this@MainActivity)
                val prompt = BiometricPrompt(
                    this@MainActivity,
                    executor,
                    object : BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                            resolveBiometricJS(reqId, JSONObject().apply {
                                put("success", true)
                                put("platform", "android-biometric")
                            })
                        }

                        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                            resolveBiometricJS(reqId, JSONObject().apply {
                                put("success", false)
                                put("error", errString.toString())
                            })
                        }
                    }
                )

                val info = BiometricPrompt.PromptInfo.Builder()
                    .setTitle("Lumina Edu LK")
                    .setSubtitle(reason)
                    .setAllowedAuthenticators(authenticators)
                    .build()

                prompt.authenticate(info)
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }
}
