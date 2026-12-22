import OSLog
import UIKit
import UserNotifications
import WebKit

enum ReminderAccess { case notDetermined, denied, authorized, quiet }

@MainActor
protocol ReminderCenter {
    func access() async -> ReminderAccess
    func authorize() async throws -> Bool
    func pending() async -> [UNNotificationRequest]
    func add(_ request: UNNotificationRequest) async throws
    func remove(_ ids: [String])
}

struct DeviceReminderCenter: ReminderCenter {
    private let center = UNUserNotificationCenter.current()

    func access() async -> ReminderAccess {
        let settings = await center.notificationSettings()
        switch settings.authorizationStatus {
        case .notDetermined: return .notDetermined
        case .authorized:
            return settings.soundSetting == .enabled && settings.alertSetting == .enabled
                && settings.lockScreenSetting == .enabled ? .authorized : .quiet
        case .provisional, .ephemeral: return .quiet
        default: return .denied
        }
    }

    func authorize() async throws -> Bool {
        try await center.requestAuthorization(options: [.alert, .sound])
    }

    func pending() async -> [UNNotificationRequest] { await center.pendingNotificationRequests() }
    func add(_ request: UNNotificationRequest) async throws { try await center.add(request) }
    func remove(_ ids: [String]) { center.removePendingNotificationRequests(withIdentifiers: ids) }
}

@MainActor
final class ReminderScheduler {
    private let center: any ReminderCenter
    private let defaults: UserDefaults
    private let key = "Haru.reminderPlan"
    private var busy = false

    init(center: any ReminderCenter, defaults: UserDefaults) {
        self.center = center
        self.defaults = defaults
    }

    private func pending() async -> [UNNotificationRequest] {
        await center.pending().filter { $0.identifier.hasPrefix(ReminderPlan.prefix) }
    }

    private func status(_ error: String? = nil) async -> [String: Any] {
        let plan = defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(ReminderPlan.self, from: $0) }
        let active = await pending()
        let access = await center.access()
        let state: String
        if let error { state = error }
        else if access == .denied { state = "denied" }
        else if active.isEmpty { state = "off" }
        else if let plan, active.count == 2 + 7 * plan.n {
            state = access == .authorized ? "on" : "quiet"
        } else { state = "incomplete" }
        var reply: [String: Any] = ["status": state, "enabled": !active.isEmpty]
        if let plan {
            reply["plan"] = ["am": plan.am, "pm": plan.pm, "n": plan.n, "lang": plan.lang] as [String: Any]
        }
        return reply
    }

    func perform(_ action: String, plan: ReminderPlan? = nil) async -> [String: Any] {
        guard !busy else { return ["status": "failed"] }
        busy = true
        defer { busy = false }
        switch action {
        case "status": return await status()
        case "disable":
            center.remove(await pending().map(\.identifier))
            return await status()
        case "apply":
            guard let plan, plan.isValid else { return await status("invalid") }
            do {
                let access = await center.access()
                if access == .denied { return await status("denied") }
                if access == .notDetermined {
                    guard try await center.authorize() else { return await status("denied") }
                }
                let data = try JSONEncoder().encode(plan)
                try await replace(with: plan.requests())
                defaults.set(data, forKey: key)
                return await status()
            } catch {
                Store.log.error("Haru reminders: scheduling failed")
                return await status("failed")
            }
        default: return await status("invalid")
        }
    }

    // 같은 ID로 예약하면 이전 알림을 교체한다. 변경에 실패하면 원래 시각과 질문을 복구한다.
    private func replace(with requests: [UNNotificationRequest]) async throws {
        let previous = await pending()
        let oldIDs = Set(previous.map(\.identifier))
        let newIDs = Set(requests.map(\.identifier))
        do {
            for request in requests { try await center.add(request) }
            center.remove(Array(oldIDs.subtracting(newIDs)))
            guard Set(await pending().map(\.identifier)) == newIDs else { throw ScheduleError.incomplete }
        } catch {
            center.remove(Array(newIDs.subtracting(oldIDs)))
            for request in previous { try await center.add(request) }
            throw error
        }
    }

    private enum ScheduleError: Error { case incomplete }
}

@MainActor
final class ReminderBridge: NSObject, WKScriptMessageHandlerWithReply {
    private struct Command: Decodable {
        let action: String
        let plan: ReminderPlan?
    }
    private let scheduler: ReminderScheduler
    private let baseURL: URL

    init(scheduler: ReminderScheduler, baseURL: URL = siteURL) {
        self.scheduler = scheduler
        self.baseURL = baseURL
    }

    func accepts(_ url: URL?, isMainFrame: Bool) -> Bool {
        isMainFrame && Self.isAppPage(url, baseURL: baseURL)
    }

    static func isAppPage(_ url: URL?, baseURL: URL) -> Bool {
        guard let url, url.scheme == baseURL.scheme, url.host == baseURL.host, url.port == baseURL.port else { return false }
        return url.path == baseURL.path || url.path == baseURL.appendingPathComponent("index.html").path
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard accepts(message.frameInfo.request.url, isMainFrame: message.frameInfo.isMainFrame),
              let text = message.body as? String, text.utf8.count < 16_384,
              let command = try? JSONDecoder().decode(Command.self, from: Data(text.utf8)) else {
            replyHandler(nil, "Invalid reminder command")
            return
        }
        Task { @MainActor in
            if command.action == "settings",
               let url = URL(string: UIApplication.openNotificationSettingsURLString) {
                guard await UIApplication.shared.open(url) else {
                    replyHandler(nil, "Could not open Settings")
                    return
                }
            }
            let action = command.action == "settings" ? "status" : command.action
            replyHandler(await scheduler.perform(action, plan: command.plan), nil)
        }
    }
}
