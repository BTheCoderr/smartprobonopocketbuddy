import * as Location from 'expo-location';
import { within } from './within';
import { LocationCoords } from '../types';

const LOCATION_LIMIT_MS = 8000;

export async function getCurrentLocation(): Promise<LocationCoords | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return null;
    }
    // iOS can wait for a fix without limit, for example indoors, and a session must still start.
    const loc = await within(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), LOCATION_LIMIT_MS)
      ?? await within(Location.getLastKnownPositionAsync({ maxAge: 2 * 60_000 }), 2000);
    if (!loc) return null;
    return { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
  } catch {
    return null;
  }
}

export function formatLocationForMaps(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat},${lng}`;
}

export type StartSafetySessionResult = {
  locationLink: string | undefined;
};

/** Resolve GPS + map link for Safety Mode confirm flow (before SMS + navigation). */
export async function startSafetySession(): Promise<StartSafetySessionResult> {
  const loc = await getCurrentLocation();
  const locationLink = loc ? formatLocationForMaps(loc.latitude, loc.longitude) : undefined;
  return { locationLink };
}
