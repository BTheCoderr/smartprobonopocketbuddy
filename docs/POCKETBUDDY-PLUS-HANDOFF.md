# PocketBuddy Plus engineering handoff

Continue from the latest PR #16 head targeting upgrade/pocketbuddy-v2 (PR #14). Fetch both before editing. Preserve the native redesign, PDF export, encrypted vault and Watch companion. Check for concurrent updates and existing billing work first. Work in SmartProBonoPocket. No changes to main, deployment, paid jobs, Apple submission or live pricing.

## Implement iPhone subscriptions

1. Install react-native-purchases with the project Expo CLI and commit package.json and package-lock.json together. Verify npm ci from a clean checkout.
2. Configure once using only the public iOS SDK key from RevenueCat project proj6ca0a965, app app5b6d33b406, bundle com.bferrell514.smartpocketbuddy. Check the EAS build environment. Never log keys or use a server key. Keep safety tools usable without configuration or connectivity.
3. Add a native Settings entry for Plus. Use the default offering and localized StoreKit prices. Match $rc_annual, $rc_monthly and $rc_weekly to pocketbuddy_plus_annual, pocketbuddy_plus_monthly and pocketbuddy_plus_weekly. Show renewal terms, privacy, terms, manage subscriptions and restore. No assumed trial. Confirm the approved Plus benefits before enabling sales. Keep emergency features free.
4. Check active pocketbuddy_plus entitlement on launch, updates, purchase and restore. Handle cancellation, pending, expiry, offline cache and missing offerings. Prevent duplicate purchases. Keep private records out of billing and analytics.
5. Add tests, run TypeScript and npm test, inspect current CI and report commits and remaining device checks. A new native build is required. Verify all plans and restoration in Apple sandbox before release.

## Simulator safety

Check current logs before treating prior failures as current. Earlier failures involved two record selection, report saving and Files export. The share completion alert alone cannot prove persistence. Retain the external file, wrong password, fresh install restore and plaintext checks. The previous simulator script deletes matching backup filenames across the simulator and resets its keychain. Use only a disposable simulator and replace broad deletion with run-specific fixture isolation before local use.
