import OSLog
import UIKit
import UserNotifications
import WebKit

@MainActor
final class ReminderDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    let router = ReminderRouter()

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                           willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                           didReceive response: UNNotificationResponse) async {
        let request = response.notification.request
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              request.identifier.hasPrefix(ReminderPlan.prefix),
              let route = request.content.userInfo["route"] as? String else { return }
        await router.open(route)
    }
}

// 앱이 종료된 상태에서 누른 알림은 첫 페이지의 스크립트가 준비된 뒤에 보낸다.
@MainActor
final class ReminderRouter {
    private weak var web: WKWebView?
    private var pending: String?
    private let baseURL: URL

    init(baseURL: URL = siteURL) { self.baseURL = baseURL }

    func open(_ route: String) {
        guard route == "morning" || route == "night" || (0..<6).contains(where: { route == "now=\($0)" }) else { return }
        pending = route
        if let web, !web.isLoading { deliver(to: web) }
    }

    func didFinish(_ web: WKWebView) {
        self.web = web
        deliver(to: web)
    }

    private func deliver(to web: WKWebView) {
        guard let route = pending else { return }
        pending = nil
        if ReminderBridge.isAppPage(web.url, baseURL: baseURL) {
            web.callAsyncJavaScript("location.hash = route", arguments: ["route": route], in: nil, in: .page) { result in
                if case .failure = result { Store.log.error("Haru reminders: could not open entry") }
            }
        } else if let url = URL(string: "#" + route, relativeTo: baseURL)?.absoluteURL {
            web.load(URLRequest(url: url))
        }
    }
}
