import EventKit
import HealthKit
import OSLog
import SwiftUI
import WebKit
import WidgetKit

/* 오늘 받은 하루 iOS 껍데기. Android TWA처럼 실제 사이트를 띄운다. 웹을 고치면 앱을 다시 빌드하지 않아도 된다.
   네이티브에서 목표를 공유하고 건강·캘린더 권한, 위젯 갱신, 기기 알림을 처리한다. */
let siteURL = URL(string: "https://sao-ka0n.github.io/memento-mori/")!

@main
struct HaruApp: App {
    @UIApplicationDelegateAdaptor(ReminderDelegate.self) private var appDelegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            WebView(router: appDelegate.router)
                .ignoresSafeArea()
                .background(Color.white)
                .task { await Permissions.askOnce() }
                .onChange(of: phase) { _, p in
                    if p == .active && !Permissions.skip { Task { _ = await Health.refresh(); WidgetCenter.shared.reloadAllTimelines() } }
                }
        }
    }
}

enum Permissions {
    static let skip = ProcessInfo.processInfo.environment["HARU_SKIP_PERMISSIONS"] != nil

    /* 처음 한 번만 묻는다. 거절해도 앱은 그대로 쓰고, 위젯의 그 칸만 비어 있다.
       HARU_SKIP_PERMISSIONS는 CI 스크린샷용(.github/workflows/ios.yml). */
    static func askOnce() async {
        if skip { return }
        if EKEventStore.authorizationStatus(for: .event) == .notDetermined {
            _ = try? await EKEventStore().requestFullAccessToEvents()
        }
        if HKHealthStore.isHealthDataAvailable() {
            try? await Health.store.requestAuthorization(toShare: [], read: [Health.bodyMass])
        }
        _ = await Health.refresh()
        WidgetCenter.shared.reloadAllTimelines()
    }
}

/* 입력 중에만 모아서 갱신한다. 앱이 멈추기 전에 대기 중인 요청을 보낸다. */
@MainActor
final class WidgetReload {
    private let reload: () -> Void
    private var pending: DispatchWorkItem?
    var active = false {
        didSet { if !active { flush() } }
    }

    init(reload: @escaping () -> Void = { WidgetCenter.shared.reloadAllTimelines() }) {
        self.reload = reload
    }

    func request() {
        guard active else { reload(); return }
        pending?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.flush() }
        pending = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8, execute: work)
    }

    private func flush() {
        guard let pending else { return }
        pending.cancel()
        self.pending = nil
        reload()
    }
}

struct WebView: UIViewRepresentable {
    let router: ReminderRouter
    @Environment(\.scenePhase) private var phase
    func makeCoordinator() -> Coordinator { Coordinator(router: router) }

    static func configuration(for coordinator: Coordinator, reminders: ReminderBridge? = nil) -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.userContentController.add(coordinator, name: "widget")
        let bridge = reminders ?? ReminderBridge(scheduler: ReminderScheduler(center: DeviceReminderCenter(), defaults: .standard))
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "reminders")
        return config
    }

    func makeUIView(context: Context) -> WKWebView {
        let web = WKWebView(frame: .zero, configuration: Self.configuration(for: context.coordinator))
        web.uiDelegate = context.coordinator
        web.navigationDelegate = context.coordinator
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never   // 안전 영역은 웹이 env(safe-area-inset-*)로 처리한다
        web.isOpaque = false
        web.backgroundColor = .white
        web.load(URLRequest(url: siteURL))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        context.coordinator.reload.active = phase == .active
    }

    @MainActor
    final class Coordinator: NSObject, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
        let reload = WidgetReload()
        private let router: ReminderRouter?
        private let saveSnapshot: (Snapshot) -> Bool
        private var files: [ObjectIdentifier: URL] = [:]
        private weak var web: WKWebView?

        init(router: ReminderRouter? = nil, saveSnapshot: @escaping (Snapshot) -> Bool = { Store.save($0, "snapshot") }) {
            self.router = router
            self.saveSnapshot = saveSnapshot
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            router?.didFinish(webView)
        }

        func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let text = message.body as? String,
                  let snap = try? JSONDecoder().decode(Snapshot.self, from: Data(text.utf8)) else {
                Store.log.error("Haru widget: invalid web snapshot")
                return
            }
            guard saveSnapshot(snap) else { return }
            Store.log.debug("Haru widget: snapshot sent to App Group")
            reload.request()
        }

        // MARK: 웹의 alert·confirm (불러오기·계정 삭제 확인에 쓴다). 없으면 WKWebView는 조용히 무시한다.
        private func present(_ alert: UIAlertController, from web: WKWebView) {
            var top = web.window?.rootViewController
            while let p = top?.presentedViewController { top = p }
            top?.present(alert, animated: false)
        }

        func webView(_ web: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            present(a, from: web)
        }

        func webView(_ web: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let ko = Locale.preferredLanguages.first?.hasPrefix("ko") ?? true
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: ko ? "취소" : "Cancel", style: .cancel) { _ in completionHandler(false) })
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            present(a, from: web)
        }

        /* target=_blank 링크는 같은 화면에서 연다 */
        func webView(_ web: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if action.targetFrame == nil { web.load(action.request) }
            return nil
        }

        // MARK: 내보내기(.json, .zip, .ics)는 받은 파일을 공유 시트로 넘긴다. 캘린더 파일은 거기서 캘린더에 넣는다.
        func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if action.shouldPerformDownload { return decisionHandler(.download) }
            if let url = action.request.url, let host = url.host, url.scheme?.hasPrefix("http") == true,
               host != siteURL.host, action.navigationType == .linkActivated {
                UIApplication.shared.open(url)   // 다른 사이트 링크는 Safari로
                return decisionHandler(.cancel)
            }
            decisionHandler(.allow)
        }

        func webView(_ web: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            decisionHandler(response.canShowMIMEType ? .allow : .download)
        }

        func webView(_ web: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            self.web = web
            download.delegate = self
        }

        func webView(_ web: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            self.web = web
            download.delegate = self
        }

        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(suggestedFilename)
            try? FileManager.default.removeItem(at: url)
            files[ObjectIdentifier(download)] = url
            completionHandler(url)
        }

        func downloadDidFinish(_ download: WKDownload) {
            guard let url = files.removeValue(forKey: ObjectIdentifier(download)), let web else { return }
            var top = web.window?.rootViewController
            while let p = top?.presentedViewController { top = p }
            let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            share.popoverPresentationController?.sourceView = web
            top?.present(share, animated: true)
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            files.removeValue(forKey: ObjectIdentifier(download))
        }
    }
}
