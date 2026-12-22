import UserNotifications
import WebKit
import XCTest
@testable import Haru

@MainActor
private final class TestCenter: ReminderCenter {
    var permission = ReminderAccess.notDetermined
    var grant = true
    var prompts = 0
    var requests: [String: UNNotificationRequest] = [:]
    var failOnce: String?

    func access() async -> ReminderAccess { permission }
    func authorize() async throws -> Bool {
        prompts += 1
        permission = grant ? .authorized : .denied
        return grant
    }
    func pending() async -> [UNNotificationRequest] { Array(requests.values) }
    func add(_ request: UNNotificationRequest) async throws {
        if request.identifier == failOnce {
            failOnce = nil
            throw CocoaError(.fileWriteUnknown)
        }
        requests[request.identifier] = request
    }
    func remove(_ ids: [String]) {
        for id in ids { requests.removeValue(forKey: id) }
    }
}

@MainActor
final class ReminderSchedulerTests: XCTestCase {
    private func storage() throws -> UserDefaults {
        let suite = "HaruRemindersTests." + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        addTeardownBlock { defaults.removePersistentDomain(forName: suite) }
        return defaults
    }

    private func plan(_ am: String = "08:00", _ n: Int = 4) -> ReminderPlan {
        ReminderPlan(am: am, pm: "22:00", n: n, lang: "ko", morning: "아침", night: "밤",
                     questions: ["a", "b", "c", "d", "e", "f"])
    }

    func testOnlyExplicitValidApplyPromptsAndDeniedCanRecover() async throws {
        let center = TestCenter()
        let scheduler = ReminderScheduler(center: center, defaults: try storage())
        let initial = await scheduler.perform("status")
        XCTAssertEqual(initial["status"] as? String, "off")
        let bad = await scheduler.perform("apply", plan: plan("25:00"))
        XCTAssertEqual(bad["status"] as? String, "invalid")
        XCTAssertEqual(center.prompts, 0)
        center.grant = false
        let denied = await scheduler.perform("apply", plan: plan())
        XCTAssertEqual(denied["status"] as? String, "denied")
        XCTAssertEqual(center.prompts, 1)
        XCTAssertTrue(center.requests.isEmpty)
        center.permission = .quiet
        let quiet = await scheduler.perform("apply", plan: plan())
        XCTAssertEqual(quiet["status"] as? String, "quiet")
        XCTAssertEqual(center.prompts, 1)
        center.permission = .authorized
        let restored = await scheduler.perform("status")
        XCTAssertEqual(restored["status"] as? String, "on")
    }

    func testEditingReplacesOnlyHaruAlertsAndRestoresSettingsAfterRestart() async throws {
        let defaults = try storage()
        let center = TestCenter()
        let other = UNNotificationRequest(identifier: "unrelated", content: UNMutableNotificationContent(), trigger: nil)
        try await center.add(other)
        let scheduler = ReminderScheduler(center: center, defaults: defaults)
        let first = await scheduler.perform("apply", plan: plan())
        XCTAssertEqual(first["status"] as? String, "on")
        XCTAssertEqual(center.requests.count, 31)
        let changed = await scheduler.perform("apply", plan: plan("07:45", 0))
        XCTAssertEqual(changed["enabled"] as? Bool, true)
        XCTAssertEqual(center.prompts, 1)
        XCTAssertEqual(center.requests.count, 3)
        let trigger = try XCTUnwrap(center.requests["haru.reminder.morning"]?.trigger as? UNCalendarNotificationTrigger)
        XCTAssertEqual(trigger.dateComponents.hour, 7)
        XCTAssertEqual(trigger.dateComponents.minute, 45)
        let restarted = ReminderScheduler(center: center, defaults: defaults)
        let state = await restarted.perform("status")
        let saved = try XCTUnwrap(state["plan"] as? [String: Any])
        XCTAssertEqual(saved["am"] as? String, "07:45")
        XCTAssertEqual(saved["n"] as? Int, 0)
        center.remove(["haru.reminder.morning"])
        let partial = await restarted.perform("status")
        XCTAssertEqual(partial["status"] as? String, "incomplete")
        let off = await restarted.perform("disable")
        XCTAssertEqual(off["enabled"] as? Bool, false)
        XCTAssertEqual((off["plan"] as? [String: Any])?["am"] as? String, "07:45")
        XCTAssertEqual(Array(center.requests.keys), ["unrelated"])
    }

    func testPartialFailureRestoresTheOriginalRequests() async throws {
        let center = TestCenter()
        let scheduler = ReminderScheduler(center: center, defaults: try storage())
        _ = await scheduler.perform("apply", plan: plan())
        let before = center.requests
        center.failOnce = "haru.reminder.q.2.1"
        let result = await scheduler.perform("apply", plan: plan("06:00", 8))
        XCTAssertEqual(result["status"] as? String, "failed")
        XCTAssertEqual((result["plan"] as? [String: Any])?["am"] as? String, "08:00")
        XCTAssertEqual(center.requests, before)
    }

    func testLocalPageSchedulesAndOpensFromColdAndWarmTaps() async throws {
        let page = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "index", withExtension: "html"))
        let center = TestCenter()
        let scheduler = ReminderScheduler(center: center, defaults: try storage())
        let router = ReminderRouter(baseURL: page)
        let coordinator = WebView.Coordinator(router: router) { _ in false }
        let bridge = ReminderBridge(scheduler: scheduler, baseURL: page)
        let config = WebView.configuration(for: coordinator, reminders: bridge)
        config.websiteDataStore = .nonPersistent()
        let setup = """
            setLang('ko');
            setField('s', 'birth', '1992-05-14');
            setField('d:' + ymd(logicalToday()), 'alive', true);
            render();
            """
        config.userContentController.addUserScript(WKUserScript(source: setup, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        web.navigationDelegate = coordinator
        router.open("night")
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        defer { web.stopLoading() }

        func waitFor(_ condition: String) async throws {
            let deadline = Date().addingTimeInterval(10)
            while Date() < deadline {
                if !web.isLoading, try await web.evaluateJavaScript(condition) as? Bool == true { return }
                try await Task.sleep(nanoseconds: 50_000_000)
            }
            XCTFail("WKWebView did not reach \(condition)")
            throw CocoaError(.coderValueNotFound)
        }

        func capture(_ name: String) async throws {
            guard let dir = ProcessInfo.processInfo.environment["SNAPSHOT_DIR"] else { return }
            try await waitFor("document.fonts.status === 'loaded'")
            let image = try await web.takeSnapshot(configuration: nil)
            let png = try XCTUnwrap(image.pngData())
            try png.write(to: URL(fileURLWithPath: dir).appendingPathComponent("reminder-\(name).png"))
        }

        try await waitFor("!!document.querySelector('#f-diary')")
        try await capture("night")
        _ = try await web.evaluateJavaScript("document.querySelector('[data-tab=settings]').click()")
        try await waitFor("!!document.querySelector('[data-act=reminder-apply]')")
        XCTAssertEqual(center.prompts, 0)
        try await capture("off")
        _ = try await web.evaluateJavaScript("document.querySelector('[data-act=reminder-apply]').click()")
        try await waitFor("!!document.querySelector('[data-act=reminder-disable]')")
        XCTAssertEqual(center.prompts, 1)
        XCTAssertEqual(center.requests.count, 30)
        try await capture("on")
        let question = try XCTUnwrap(center.requests["haru.reminder.q.1.2"])
        let route = try XCTUnwrap(question.content.userInfo["route"] as? String)
        router.open(route)
        try await waitFor("!!document.querySelector('#f-now')")
        let shown = try await web.evaluateJavaScript("document.querySelector('.now-q').textContent")
        XCTAssertEqual(shown as? String, question.content.body)
        try await capture("question")
        router.open("morning")
        try await waitFor("!!document.querySelector('#f-one')")
        try await capture("morning")
    }

    func testBridgeChecksPageAndFrame() throws {
        let bridge = ReminderBridge(scheduler: ReminderScheduler(center: TestCenter(), defaults: try storage()))
        XCTAssertTrue(bridge.accepts(siteURL, isMainFrame: true))
        XCTAssertTrue(bridge.accepts(siteURL.appendingPathComponent("index.html"), isMainFrame: true))
        XCTAssertFalse(bridge.accepts(siteURL, isMainFrame: false))
        XCTAssertFalse(bridge.accepts(siteURL.deletingLastPathComponent(), isMainFrame: true))
        XCTAssertFalse(bridge.accepts(URL(string: "https://example.invalid/memento-mori/"), isMainFrame: true))
        XCTAssertFalse(bridge.accepts(siteURL.appendingPathComponent("privacy.html"), isMainFrame: true))
    }
}
