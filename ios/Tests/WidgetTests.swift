import SwiftUI
import WebKit
import XCTest
@testable import Haru

/* 위젯 화면을 크기별 PNG로 그린다(SNAPSHOT_DIR). 시뮬레이터 홈 화면에 위젯을 올리는 일은 명령으로 할 수 없어서 이렇게 확인한다. */
@MainActor
final class WidgetTests: XCTestCase {
    let now = Date()

    func testLocalPageSendsGoalsThroughWKWebView() async throws {
        let page = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "index", withExtension: "html"))
        let received = expectation(description: "Web page sent daily and weekly goals")
        var result: Snapshot?
        let coordinator = WebView.Coordinator { snapshot in
            if snapshot.goals.first?.text == "이번 주 원고" {
                result = snapshot
                received.fulfill()
            }
            return true
        }
        let config = WebView.configuration(for: coordinator)
        config.websiteDataStore = .nonPersistent()
        let input = """
            setLang("ko");
            const day = logicalToday();
            setField("d:" + ymd(day), "one", "교정");
            setField(weekKey(day), "g2", "이번 주 원고");
            """
        config.userContentController.addUserScript(WKUserScript(source: input, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: config)
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        await fulfillment(of: [received], timeout: 15)
        web.stopLoading()
        let board = Board.make(try XCTUnwrap(result), now: Date(), weight: nil, agenda: [], calendarAllowed: false)
        XCTAssertEqual(board.one, "교정")
        XCTAssertEqual(board.goals, [Goal(text: "이번 주 원고", done: false)])
        try render(lock(GoalsRect(b: board), width: 172, height: 76), "bridge-lock")
        try render(TodayMedium(b: board).padding(16).frame(width: 364, height: 170).background(Color.white), "bridge-home")
    }

    func testAppAndEmbeddedWidgetUseTheSameGroup() throws {
        let group = try XCTUnwrap(Store.group)
        XCTAssertTrue(group.hasPrefix("group."))
        let plugins = try XCTUnwrap(Bundle.main.builtInPlugInsURL)
        let widget = try XCTUnwrap(Bundle(url: plugins.appendingPathComponent("HaruWidgets.appex")))
        XCTAssertEqual(widget.object(forInfoDictionaryKey: "HaruAppGroup") as? String, group)
    }

    func testSnapshotNeverFallsBackToPrivateDefaults() throws {
        let group = try XCTUnwrap(Store.group)
        let key = "HaruTests.\(UUID().uuidString)"
        let value = Snapshot(one: "공유 검사")
        if FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) == nil {
            XCTAssertFalse(Store.save(value, key))
            XCTAssertNil(Store.load(Snapshot.self, key))
            #if !targetEnvironment(simulator)
            XCTFail("Check App Groups for this device build.")
            #endif
        } else {
            let reader = try XCTUnwrap(UserDefaults(suiteName: group))
            defer { reader.removeObject(forKey: key) }
            XCTAssertTrue(Store.save(value, key))
            let data = try XCTUnwrap(reader.data(forKey: key))
            XCTAssertEqual(try JSONDecoder().decode(Snapshot.self, from: data).one, value.one)
            XCTAssertEqual(Store.load(Snapshot.self, key)?.one, value.one)
        }
        XCTAssertNil(UserDefaults.standard.object(forKey: key))
    }

    func testPendingReloadIsFlushedOnceWhenLeavingApp() {
        var count = 0
        let reload = WidgetReload { count += 1 }
        reload.active = true
        reload.request()
        reload.request()
        XCTAssertEqual(count, 0)
        reload.active = false
        reload.active = false
        XCTAssertEqual(count, 1)
        reload.request()
        XCTAssertEqual(count, 2)
    }

    func testReloadAlsoRunsWhenAppStaysActive() async {
        let updated = expectation(description: "Reload after typing")
        let reload = WidgetReload { updated.fulfill() }
        reload.active = true
        reload.request()
        reload.request()
        await fulfillment(of: [updated], timeout: 5)
        reload.active = false
    }

    func testWebSnapshotSurvivesUntilMondayAtFour() throws {
        let json = #"{"date":"2026-12-13","week":"2026-12-07","one":"초안","oneDone":false,"goals":[{"text":"이번 주","done":true}],"lang":"ko"}"#
        let snapshot = try JSONDecoder().decode(Snapshot.self, from: Data(json.utf8))
        let calendar = Calendar(identifier: .gregorian)
        let monday = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 12, day: 14, hour: 4)))
        let before = Board.make(snapshot, now: monday.addingTimeInterval(-1), weight: nil, agenda: [], calendarAllowed: false)
        XCTAssertEqual(before.one, "초안")
        XCTAssertEqual(before.goals, [Goal(text: "이번 주", done: true)])
        let after = Board.make(snapshot, now: monday, weight: nil, agenda: [], calendarAllowed: false)
        XCTAssertNil(after.one)
        XCTAssertTrue(after.goals.isEmpty)
    }

    func testStaleValuesAreDropped() {
        let yesterday = Day.logical(now).addingTimeInterval(-86400)
        let lastWeek = Day.monday(Day.logical(now)).addingTimeInterval(-7 * 86400)
        let old = Snapshot(date: Day.ymd(yesterday), week: Day.ymd(lastWeek), one: "어제 일", oneDone: true,
                           goals: [Goal(text: "지난주 목표", done: false)])
        let b = Board.make(old, now: now, weight: nil, agenda: [], calendarAllowed: true)
        XCTAssertNil(b.one)
        XCTAssertFalse(b.oneDone)
        XCTAssertTrue(b.goals.isEmpty)
    }

    func testTodayValuesAreKept() {
        let today = Day.logical(now)
        let s = Snapshot(date: Day.ymd(today), week: Day.ymd(Day.monday(today)), one: "원고", oneDone: true,
                         goals: [Goal(text: "a", done: false), Goal(text: "", done: false)])
        let b = Board.make(s, now: now, weight: nil, agenda: [], calendarAllowed: true)
        XCTAssertEqual(b.one, "원고")
        XCTAssertTrue(b.oneDone)
        XCTAssertEqual(b.goals.map(\.text), ["a"])
    }

    func testDayRulesMatchWebApp() {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd HH:mm"
        // 새벽 3시는 전날, 4시부터 그날 (index.html DAY_START_HOUR)
        XCTAssertEqual(Day.ymd(Day.logical(f.date(from: "2026-12-11 03:59")!)), "2026-12-10")
        XCTAssertEqual(Day.ymd(Day.logical(f.date(from: "2026-12-11 04:00")!)), "2026-12-11")
        // 주는 월요일부터 (2026-12-13은 일요일)
        XCTAssertEqual(Day.ymd(Day.monday(f.date(from: "2026-12-13 12:00")!)), "2026-12-07")
        XCTAssertEqual(Day.ymd(Day.monday(f.date(from: "2026-12-14 12:00")!)), "2026-12-14")
    }

    func testRenderWidgets() throws {
        let empty = Board(one: nil, goals: [], lang: "ko", weight: nil, agenda: [], calendarAllowed: false)
        let boards: [(String, Board)] = [("ko", .sample("ko")), ("en", .sample("en")), ("ko-empty", empty)]
        for (name, b) in boards {
            try render(TodayMedium(b: b).padding(16).frame(width: 364, height: 170).background(Color.white), "medium-\(name)")
            try render(lock(GoalsRect(b: b), width: 172, height: 76), "lock-rect-\(name)")
            try render(lock(WeightCircle(b: b), width: 76, height: 76), "lock-circle-\(name)")
        }
    }

    /* 잠금화면처럼: 어두운 배경 위 흰 글자 */
    private func lock(_ v: some View, width: CGFloat, height: CGFloat) -> some View {
        v.frame(width: width, height: height).foregroundStyle(.white).environment(\.colorScheme, .dark)
            .padding(10).background(Color(white: 0.15))
    }

    private func render(_ v: some View, _ name: String) throws {
        let r = ImageRenderer(content: v)
        r.scale = 3
        let png = try XCTUnwrap(r.uiImage?.pngData())
        let dir = ProcessInfo.processInfo.environment["SNAPSHOT_DIR"] ?? NSTemporaryDirectory()
        try png.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
    }
}
