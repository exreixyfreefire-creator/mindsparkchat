import UIKit
import WebKit
import LocalAuthentication

final class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var webView: WKWebView!
    private let appURL = URL(string: "https://exreixyfreefire-creator.github.io/luminaedu/")!

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.04, green: 0.02, blue: 0.07, alpha: 1.0)

        let contentController = WKUserContentController()
        contentController.add(self, name: "luminaBiometric")

        // Inject native Face ID / Touch ID bridge BEFORE page scripts run
        let bridgeJS = """
        (function() {
          if (window.LuminaNativeBiometric) return;
          const pending = {};
          let seq = 1;
          window.__luminaNativeBioResolve = function(id, payload) {
            const cb = pending[id];
            if (cb) { delete pending[id]; cb(payload); }
          };
          window.LuminaNativeBiometric = {
            platform: "ios",
            isAvailable: function() { return true; },
            authenticate: function(reason) {
              return new Promise(function(resolve) {
                const id = "bio_" + (seq++);
                pending[id] = resolve;
                try {
                  window.webkit.messageHandlers.luminaBiometric.postMessage({
                    id: id,
                    reason: String(reason || "Unlock Lumina Edu LK")
                  });
                } catch (e) {
                  delete pending[id];
                  resolve({ success: false, error: e.message || "Native bridge error" });
                }
              });
            }
          };
        })();
        """
        let userScript = WKUserScript(source: bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: false)
        contentController.addUserScript(userScript)

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.backgroundColor = view.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = true
        view.addSubview(webView)

        webView.load(URLRequest(url: appURL, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 30))
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "luminaBiometric",
              let body = message.body as? [String: Any],
              let reqId = body["id"] as? String else { return }
        let reason = (body["reason"] as? String) ?? "Unlock Lumina Edu LK"

        let context = LAContext()
        context.localizedCancelTitle = "Cancel"
        var authError: NSError?

        let policy: LAPolicy = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &authError)
            ? .deviceOwnerAuthenticationWithBiometrics
            : .deviceOwnerAuthentication

        if context.canEvaluatePolicy(policy, error: &authError) {
            context.evaluatePolicy(policy, localizedReason: reason) { [weak self] success, evalError in
                DispatchQueue.main.async {
                    if success {
                        let kind = (context.biometryType == .faceID) ? "ios-faceid" : "ios-touchid"
                        self?.resolveJS(id: reqId, payload: ["success": true, "platform": kind])
                    } else {
                        let msg = evalError?.localizedDescription ?? "Face ID / Touch ID cancelled."
                        self?.resolveJS(id: reqId, payload: ["success": false, "error": msg])
                    }
                }
            }
        } else {
            let msg = authError?.localizedDescription ?? "Face ID / Passcode is not enabled on this iPhone."
            resolveJS(id: reqId, payload: ["success": false, "error": msg])
        }
    }

    private func resolveJS(id: String, payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
              let jsonStr = String(data: data, encoding: .utf8) else { return }
        let safeId = id.replacingOccurrences(of: "'", with: "")
        webView.evaluateJavaScript("window.__luminaNativeBioResolve && window.__luminaNativeBioResolve('\(safeId)', \(jsonStr));", completionHandler: nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url,
           let scheme = url.scheme?.lowercased(),
           ["tel", "mailto", "whatsapp", "tg"].contains(scheme) || url.host?.contains("wa.me") == true {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
}
