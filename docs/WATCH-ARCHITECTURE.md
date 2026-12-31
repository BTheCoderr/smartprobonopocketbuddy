# Apple Watch companion

Native SwiftUI, watchOS 10 or later. Sources are in `SmartProBonoPocket/targets/watch` and `targets/watch-widget`. `@bacons/apple-targets` adds both to the Xcode project on every `expo prebuild`; never edit `ios/`.

## How a record travels

1. **Saved on Watch.** One atomically written file per record. Damaged files are set aside, not deleted.
2. **Waiting for iPhone.** Handed to WatchConnectivity's persistent queue. Resent if unconfirmed after 10 minutes and no longer queued.
3. **On iPhone.** Shown only after the iPhone has sealed the record in PocketVault and confirmed it. The record leaves the Watch 7 days later.

The iPhone receiver (`modules/pocket-watch`) starts with the app and does not need JavaScript. `src/features/watch` then moves records into the incident store. IDs make every step safe to repeat. The format is fixed by `watch-tests/contract.json`, which the Swift and JavaScript tests both read.

## Decisions

- Recording starts only from a tap and keeps a recording screen visible. There is no hidden mode.
- Location is one reading, only when Add Location is tapped.
- The check-in timer reminds only the wearer. It contacts nobody, and the app says so.
- The complication only opens the app. It shows no counts or activity.
- Audio is an `.aac` stream, intended to stay playable if the app is ended mid-recording.
- Records on the Watch use iOS file protection. AES sealing happens on arrival at the iPhone.

## Needs a real Apple Watch and iPhone

The simulator does not deliver queued WatchConnectivity transfers, so none of these are verified:

- [ ] A record made with the iPhone out of range arrives later and changes to "On iPhone"
- [ ] Delivery while the iPhone is locked, and while PocketBuddy is closed
- [ ] Nothing is lost or duplicated after restarting either device mid-transfer
- [ ] Recording continues with the wrist down, and stops cleanly for a call
- [ ] A recording cut off by a crash or empty battery still plays
- [ ] Recording plays and shares on the iPhone
- [ ] Location, microphone and notification prompts, including Don't Allow
- [ ] Check-in reminders arrive on the wrist, and with the app closed
- [ ] Haptics, Always-On display, Digital Crown and VoiceOver
- [ ] Complication on several faces, Siri phrases and the Action button
- [ ] Battery use during a one-hour recording
