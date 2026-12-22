import UserNotifications
import XCTest
@testable import Haru

final class ReminderPlanTests: XCTestCase {
    private func plan(_ am: String = "08:00", _ pm: String = "22:00", _ n: Int = 4,
                      lang: String = "ko", morning: String = "아침", night: String = "밤",
                      questions: [String] = ["A", "B", "C", "D", "E", "F"]) -> ReminderPlan {
        ReminderPlan(am: am, pm: pm, n: n, lang: lang, morning: morning, night: night, questions: questions)
    }

    private func check(_ plan: ReminderPlan, start: Int, end: Int, gap: Int) throws {
        let requests = try plan.requests()
        XCTAssertEqual(requests.count, 2 + 7 * plan.n)
        XCTAssertLessThanOrEqual(requests.count, 58)
        XCTAssertEqual(Set(requests.map(\.identifier)).count, requests.count)
        var slots = Set<String>()
        var previous = 0
        for (index, request) in requests.enumerated() {
            let trigger = try XCTUnwrap(request.trigger as? UNCalendarNotificationTrigger)
            XCTAssertTrue(trigger.repeats)
            let date = trigger.dateComponents
            XCTAssertNil(date.timeZone)
            XCTAssertNil(date.day)
            let hour = try XCTUnwrap(date.hour)
            let minute = try XCTUnwrap(date.minute)
            let local = hour * 60 + minute
            let content = request.content
            XCTAssertEqual(content.sound, UNNotificationSound.default)
            XCTAssertEqual(content.userInfo.count, 1)
            let route = try XCTUnwrap(content.userInfo["route"] as? String)
            if index < 2 {
                XCTAssertNil(date.weekday)
                XCTAssertEqual(local, index == 0 ? start : end % 1440)
                XCTAssertEqual(route, index == 0 ? "morning" : "night")
                XCTAssertEqual(content.body, index == 0 ? plan.morning : plan.night)
                XCTAssertEqual(request.identifier, "haru.reminder." + route)
                continue
            }
            let day = (index - 2) / plan.n + 1
            let i = (index - 2) % plan.n
            let q = (index - 2) % 6
            XCTAssertEqual(request.identifier, "haru.reminder.q.\(day).\(i)")
            XCTAssertEqual(route, "now=\(q)")
            XCTAssertEqual(content.body, plan.questions[q])
            let weekday = try XCTUnwrap(date.weekday)
            XCTAssertTrue(slots.insert("\(weekday).\(local)").inserted)
            let time = local < start ? local + 1440 : local
            XCTAssertEqual(weekday, time >= 1440 ? day % 7 + 1 : day)
            XCTAssertGreaterThanOrEqual(time, start + 30)
            XCTAssertLessThan(time, end - 30)
            if i > 0 { XCTAssertGreaterThanOrEqual(time - previous, gap) }
            previous = time
        }
    }

    func testEverySupportedCount() throws {
        for n in [0, 2, 3, 4, 5, 6, 8] {
            try check(plan("08:00", "22:00", n), start: 480, end: 1320, gap: 60)
        }
    }

    func testMidnightAndSaturdayWrap() throws {
        try check(plan("23:45", "05:00", 4, lang: "en"), start: 1425, end: 1740, gap: 60)
        try check(plan("23:28", "00:32", 4), start: 1408, end: 1472, gap: 1)
    }

    func testShortIntervals() throws {
        try check(plan("08:00", "09:31", 4), start: 480, end: 571, gap: 10)
        try check(plan("08:00", "08:01", 0), start: 480, end: 481, gap: 0)
    }

    func testInvalidInput() {
        for invalid in [plan("8:00"), plan("24:00"), plan("08:60"), plan("08:0x"),
                        plan("08:00", "08:00", 0), plan("08:00", "09:03", 4),
                        plan("08:00", "22:00", 1), plan("08:00", "22:00", 9),
                        plan(lang: "ja"), plan(morning: ""), plan(night: " "),
                        plan(questions: ["A"]), plan(questions: ["", "B", "C", "D", "E", "F"]),
                        plan(morning: String(repeating: "가", count: 201))] {
            XCTAssertFalse(invalid.isValid)
            XCTAssertThrowsError(try invalid.requests())
        }
        XCTAssertTrue(plan(morning: String(repeating: "가", count: 200)).isValid)
    }
}
