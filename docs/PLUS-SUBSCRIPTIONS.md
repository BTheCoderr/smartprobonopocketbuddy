# Plus subscriptions

Selling is off. A normal build has no Plus row, no Plus screen and never contacts RevenueCat.

`EXPO_PUBLIC_PLUS` is read when the app is built:

| Value | Result |
| --- | --- |
| unset | Off |
| `preview` | Plus screen with a sample store. Nothing can be bought. Used by the simulator checks. |
| `on` | Real store, but only with `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (the public `appl_` key) and a non-empty `PLUS_BENEFITS` in `src/features/plus/index.ts`. Otherwise it stays off. |

Rules: `src/features/plus/plus.ts`, tested by `tests/plus.test.cjs`. RevenueCat gets an anonymous ID and no customer attributes.

## What Plus includes

Approved by Baheem on 2027-01-01:

- PDF export, from the timeline, a record or an incident note.
- The last 50 sessions instead of 10.

Safety sessions, trusted contacts, notes, sharing a note as text, sharing recordings, backup and Apple Watch stay free and must never depend on Plus.

How it behaves:

- While selling is off, PDF export is open to everyone and the limit is 10, as before.
- A feature locks only when the store has said there is no subscription. If that is unknown, for example on a first launch offline, nothing locks and no session is dropped early.
- When Plus ends, extra sessions stay. Each new session replaces the oldest one, so the total never grows past what was saved.
- Restoring a backup keeps up to 50 sessions when selling is on, because on a new iPhone the backup may be restored before the purchase is.

`react-native-purchases` stays on 11.x until the app moves to React Native 0.88, which 12.x needs.

## Before selling

1. Approve the prices.
2. Update the privacy policy the App Store listing links to (smartpocketbuddy.netlify.app/privacy) to name RevenueCat and purchase history. The screen links to Apple's standard terms; change `TERMS_URL` if the app gets its own. Update the App Store privacy answers to match.
3. Set both variables in the EAS production environment.
4. Change the app version and make a new native build. An over-the-air update can't add purchases to 1.0.0.
5. On a real iPhone with an Apple sandbox account, check all three plans, cancelling, Ask to Buy, expiry, restoring on a fresh install, and opening the app offline.
6. Finish the three subscriptions in App Store Connect. On 2027-01-01 they were marked as missing metadata: no review screenshot and no countries selected. Submit the subscriptions for Apple review with that build.
