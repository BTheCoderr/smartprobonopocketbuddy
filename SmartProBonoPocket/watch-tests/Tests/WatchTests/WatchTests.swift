import XCTest
@testable import WatchCore
@testable import WatchInboxCore

private func temporaryFolder() -> URL {
  FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
}
private func contractText() throws -> String {
  let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
  return try String(contentsOf: root.appendingPathComponent("contract.json"), encoding: .utf8)
}

final class CaptureStoreTests: XCTestCase {
  func testCaptureSurvivesRelaunch() throws {
    let root = temporaryFolder()
    let capture = Capture(kind: .accident, note: "Note", place: Place(latitude: 1, longitude: 2, accuracy: 3, recordedAt: Date()),
                          delivery: .queued(at: Date()))
    try CaptureStore(root: root).save(capture)
    XCTAssertEqual(try CaptureStore(root: root).load(), .init(captures: [capture], unreadable: 0))
  }

  func testDamagedFileIsSetAsideAndOthersSurvive() throws {
    let root = temporaryFolder()
    let store = try CaptureStore(root: root)
    let good = Capture()
    try store.save(good)
    let bad = root.appendingPathComponent("records/\(UUID().uuidString).json")
    try Data("{broken".utf8).write(to: bad)
    XCTAssertEqual(try store.load(), .init(captures: [good], unreadable: 1))
    XCTAssertEqual(try store.load().unreadable, 1, "stays reported on later launches")
    let aside = try FileManager.default.contentsOfDirectory(at: root.appendingPathComponent("damaged"), includingPropertiesForKeys: nil)
    XCTAssertEqual(try aside.map { try String(contentsOf: $0, encoding: .utf8) }, ["{broken"])
  }

  func testFailedSaveThrowsAndKeepsPreviousVersion() throws {
    let root = temporaryFolder()
    let store = try CaptureStore(root: root)
    var capture = Capture(note: "First")
    try store.save(capture)
    let records = root.appendingPathComponent("records").path
    try FileManager.default.setAttributes([.posixPermissions: 0o500], ofItemAtPath: records)
    capture.note = "Second"
    XCTAssertThrowsError(try store.save(capture))
    try FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: records)
    XCTAssertEqual(try store.load().captures.first?.note, "First")
  }

  func testDeleteRemovesAudioToo() throws {
    let store = try CaptureStore(root: temporaryFolder())
    let capture = Capture(voice: VoiceNote(fileName: "a.aac", duration: 1, bytes: 3))
    try Data("abc".utf8).write(to: store.audioURL(fileName: "a.aac"))
    XCTAssertEqual(store.audioBytes(fileName: "a.aac"), 3)
    try store.save(capture)
    try store.delete(capture)
    XCTAssertEqual(store.audioBytes(fileName: "a.aac"), 0)
    XCTAssertEqual(try store.load().captures, [])
  }

  func testAudioNamesCannotLeaveTheFolder() throws {
    let store = try CaptureStore(root: temporaryFolder())
    XCTAssertEqual(store.audioURL(fileName: "../../x.aac").deletingLastPathComponent().lastPathComponent, "audio")
  }
}

final class SyncPlannerTests: XCTestCase {
  private let now = Date(timeIntervalSince1970: 1_800_000_000)
  private func capture(_ delivery: Delivery, age: TimeInterval = 0) -> Capture {
    Capture(capturedAt: now.addingTimeInterval(-age), delivery: delivery)
  }

  func testSendsSavedCapturesOldestFirstAndNeverOpenOrConfirmed() {
    let new = capture(.saved), old = capture(.saved, age: 60)
    let all = [new, capture(.open), capture(.onPhone(at: now)), old]
    XCTAssertEqual(SyncPlanner.toSend(all, inFlight: [], now: now).map(\.id), [old.id, new.id])
  }

  func testDoesNotDuplicateWhatTheSystemStillHolds() {
    let waiting = capture(.queued(at: now.addingTimeInterval(-9_999_999)))
    XCTAssertEqual(SyncPlanner.toSend([waiting], inFlight: [waiting.id], now: now), [])
  }

  func testResendsOnlyAfterTheConfirmationIsOverdue() {
    let at = now.addingTimeInterval(-SyncPlanner.resendAfter)
    XCTAssertEqual(SyncPlanner.toSend([capture(.queued(at: at.addingTimeInterval(1)))], inFlight: [], now: now), [])
    XCTAssertEqual(SyncPlanner.toSend([capture(.queued(at: at))], inFlight: [], now: now).count, 1)
    XCTAssertEqual(SyncPlanner.toSend([capture(.queued(at: now.addingTimeInterval(60)))], inFlight: [], now: now).count, 1,
                   "a clock change must not block sending")
  }

  func testOnlyConfirmedCapturesExpire() {
    let past = now.addingTimeInterval(-SyncPlanner.keepConfirmed)
    let confirmed = capture(.onPhone(at: past))
    let all = [confirmed, capture(.queued(at: past)), capture(.saved, age: 1e8), capture(.onPhone(at: now))]
    XCTAssertEqual(SyncPlanner.expired(all, now: now), [confirmed])
  }
}

final class CheckInTests: XCTestCase {
  private let now = Date(timeIntervalSince1970: 1_800_000_000)

  func testDueAndReminders() {
    let checkIn = CheckIn(minutes: 30, now: now)
    XCTAssertFalse(checkIn.isDue(at: now.addingTimeInterval(1799)))
    XCTAssertTrue(checkIn.isDue(at: now.addingTimeInterval(1800)))
    XCTAssertEqual(checkIn.reminders.map { $0.timeIntervalSince(now) }, [1800, 1920, 2100])
  }

  func testExtendingNeverLandsInThePast() {
    var running = CheckIn(minutes: 30, now: now), overdue = running
    running.extend(now: now.addingTimeInterval(60))
    XCTAssertEqual(running.endsAt, now.addingTimeInterval(45 * 60))
    overdue.extend(now: now.addingTimeInterval(7200))
    XCTAssertEqual(overdue.endsAt, now.addingTimeInterval(7200 + 900))
  }
}

final class ContractTests: XCTestCase {
  func testWatchWritesExactlyTheSharedContract() throws {
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let capture = Capture(
      id: UUID(uuidString: "6F1C2A34-5B6D-4E7F-8A90-B1C2D3E4F506")!, kind: .accident,
      capturedAt: iso.date(from: "2026-12-31T18:14:31.250Z")!, timeZone: "America/New_York",
      note: "Gray sedan. “Quoted” & 🚗",
      place: Place(latitude: 41.5, longitude: -71.25, accuracy: 12.5, recordedAt: iso.date(from: "2026-12-31T18:14:33.000Z")!),
      voice: VoiceNote(fileName: "x.aac", duration: 84.5, bytes: 5), delivery: .saved)
    let written = try JSONDecoder().decode(WatchContract.Payload.self, from: Data(WatchContract.encode(capture).utf8))
    let shared = try JSONDecoder().decode(WatchContract.Payload.self, from: Data(contractText().utf8))
    XCTAssertEqual(written, shared)
  }

  func testAcknowledgementsIgnoreJunk() {
    let id = UUID()
    XCTAssertEqual(WatchContract.acknowledgedIDs(in: [WatchContract.ackKey: [id.uuidString.lowercased(), "nope"]]), [id])
    XCTAssertEqual(WatchContract.acknowledgedIDs(in: ["other": 1]), [])
  }
}

final class InboxTests: XCTestCase {
  private final class FailingRecords: InboxRecords {
    func write(name: String, text: String) throws { throw CocoaError(.fileWriteNoPermission) }
    func readAll() throws -> [String: String] { [:] }
    func remove(name: String) throws {}
  }
  private let id = "6f1c2a34-5b6d-4e7f-8a90-b1c2d3e4f506"
  private func inbox(_ root: URL) throws -> WatchInbox {
    try WatchInbox(records: ProtectedFileRecords(folder: root.appendingPathComponent("records")),
                   audio: root.appendingPathComponent("audio"))
  }
  private func audioFile(_ text: String) throws -> URL {
    let url = temporaryFolder()
    try Data(text.utf8).write(to: url)
    return url
  }
  private let plain = #"{"v":1,"id":"6F1C2A34-5B6D-4E7F-8A90-B1C2D3E4F506"}"#

  func testDeliveryAndRepeatGiveOnePendingRecordThatSurvivesRelaunch() throws {
    let root = temporaryFolder()
    XCTAssertEqual(try inbox(root).receive(payload: plain), id)
    XCTAssertEqual(try inbox(root).receive(payload: plain), id)
    XCTAssertEqual(try inbox(root).pending(), [plain])
    try inbox(root).complete(id: id)
    XCTAssertEqual(try inbox(root).pending(), [])
  }

  func testRejectsHostileOrUnknownPayloadsWithoutStoring() throws {
    let inbox = try inbox(temporaryFolder())
    for bad in ["", "[]", #"{"v":1,"id":"../../etc"}"#, #"{"v":2,"id":"\#(id)"}"#,
                #"{"v":1,"id":"\#(id)","note":""# + String(repeating: "x", count: 70_000) + #""}"#] {
      XCTAssertThrowsError(try inbox.receive(payload: bad))
    }
    XCTAssertThrowsError(try inbox.deleteAudio(id: "../x"))
    XCTAssertEqual(try inbox.pending(), [])
  }

  func testNothingIsAcknowledgedWhenStorageFails() throws {
    let inbox = try WatchInbox(records: FailingRecords(), audio: temporaryFolder())
    XCTAssertThrowsError(try inbox.receive(payload: plain))
  }

  func testAudioMustArriveComplete() throws {
    let inbox = try inbox(temporaryFolder())
    let payload = try contractText()
    XCTAssertThrowsError(try inbox.receive(payload: payload))
    XCTAssertThrowsError(try inbox.receive(payload: payload, file: audioFile("abc")))
    XCTAssertEqual(try inbox.pending(), [])
    try inbox.receive(payload: payload, file: audioFile("abcde"))
    XCTAssertEqual(inbox.audioIDs(), [id])
    XCTAssertEqual(try inbox.audioURL(id: id).map { try String(contentsOf: $0, encoding: .utf8) }, "abcde")
  }

  func testDeletedAudioDoesNotReturnWithARepeatedDelivery() throws {
    let inbox = try inbox(temporaryFolder())
    try inbox.receive(payload: contractText(), file: audioFile("abcde"))
    try inbox.deleteAudio(id: id)
    try inbox.receive(payload: contractText(), file: audioFile("abcde"))
    XCTAssertEqual(inbox.audioIDs(), [])
    XCTAssertNil(try inbox.audioURL(id: id))
  }
}
