import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { createPlus, plusMode, type Plus } from './plus';
import { sampleStore } from './sample';

/** What Plus includes. Empty until Baheem approves the list, and selling can't be switched on while it is empty. */
export const PLUS_BENEFITS: readonly string[] = [];

/** The policy the App Store listing uses, and Apple's standard license, which applies because the app has no terms of its own there. */
export const PRIVACY_URL = 'https://smartpocketbuddy.netlify.app/privacy';
export const TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

/** EXPO_PUBLIC_PLUS is `on`, `preview` or unset (off). Off means no Plus screen and no contact with the billing service. */
const key = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
const mode = Platform.OS === 'ios' ? plusMode(process.env.EXPO_PUBLIC_PLUS, key, PLUS_BENEFITS) : 'off';
export const isPreview = mode === 'preview';

function open(): Plus | null {
  if (mode === 'off') return null;
  if (mode === 'preview') return createPlus(sampleStore());
  // Loaded only when selling, and never allowed to stop the app: an older build may lack the native module.
  try { return createPlus((require('./store') as typeof import('./store')).revenueCat(key!)); } catch { return null; }
}
/** Null while Plus is off. */
export const plus = open();

export const startPlus = () => { plus?.start(); };

/** Null while Plus is off. Safety, emergency contact, notes and export features must never depend on this. */
export function usePlus() {
  return useSyncExternalStore(plus?.subscribe ?? noSubscription, () => plus?.get() ?? null);
}
const noSubscription = () => () => {};
