import CoreLocation
import Foundation

/// One reading, only when asked. Nothing is tracked.
@MainActor
final class PlaceFinder: NSObject, CLLocationManagerDelegate {
  enum Failure: Error { case denied, unavailable, busy }

  private let manager = CLLocationManager()
  private var continuation: CheckedContinuation<Place, Error>?

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
  }

  func find() async throws -> Place {
    guard continuation == nil else { throw Failure.busy }
    return try await withCheckedThrowingContinuation { continuation in
      self.continuation = continuation
      advance()
    }
  }

  private func advance() {
    guard continuation != nil else { return }
    switch manager.authorizationStatus {
    case .notDetermined: manager.requestWhenInUseAuthorization()
    case .authorizedAlways, .authorizedWhenInUse: manager.requestLocation()
    default: finish(.failure(Failure.denied))
    }
  }

  private func finish(_ result: Result<Place, Error>) {
    continuation?.resume(with: result)
    continuation = nil
  }

  nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    Task { @MainActor in advance() }
  }

  nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let location = locations.last, location.horizontalAccuracy >= 0 else { return }
    let place = Place(latitude: location.coordinate.latitude, longitude: location.coordinate.longitude,
                      accuracy: location.horizontalAccuracy, recordedAt: location.timestamp)
    Task { @MainActor in finish(.success(place)) }
  }

  nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    Task { @MainActor in finish(.failure(Failure.unavailable)) }
  }
}
