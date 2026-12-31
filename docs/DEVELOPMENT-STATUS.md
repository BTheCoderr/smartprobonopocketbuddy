# Development status

## Encrypted vault, 2026-12-31
1. **Branch and commit:** `upgrade/pocketbuddy-v2`, verified at `0327ca9` (PR #14, including the merged Watch app).
2. **Completed:** AES-256-GCM incident vault with a Keychain key, verified plaintext migration, damage recovery, lost-key handling, optional Face ID or passcode lock, plain text export, full erase, and the Watch import interface. Contacts, medical notes, session history, the kid schedule and the recordings list are encrypted with a separate key. See PRIVACY-ARCHITECTURE.md.
3. **Verified in CI at that commit:** 52 app tests, TypeScript, and 20 engine tests on macOS including the real Keychain. The app compiled with Xcode 26.6. On an iOS 26.2 simulator it migrated an old note, saved another, and reopened it after a relaunch. An older contact, medical notes and history entry were sealed at launch, and the contact and history still opened after the relaunch. No private test text was found in the app's files afterwards.
4. **Not tested:** a physical iPhone, Face ID and the notes lock on screen, the damaged-data and lost-key messages, starting a safety session when contacts cannot be read, saving while the phone is locked, moving to a new iPhone, VoiceOver, large text, and iOS versions before 26.
5. **Known gaps:** exports are not encrypted and there is no password-protected backup. Phone recording files are not encrypted by the app; PRIVACY-ARCHITECTURE.md explains why. VoiceOver may read the arrow icon in note rows.
6. **Release blockers:** physical iPhone testing. Raise the app version before release: updates are matched by version, and version 1.0.0 would let a new build accept an older over-the-air update that has no vault. Confirm the encryption export answer in app.json.
7. **Next:** a password-protected backup, then chunked encryption for recordings.
