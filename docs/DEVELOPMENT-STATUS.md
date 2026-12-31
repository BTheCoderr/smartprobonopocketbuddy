# Development status

## Encrypted vault, 2026-12-31
1. **Branch and commit:** `upgrade/pocketbuddy-v2`, verified at `9a8f547` (PR #14).
2. **Completed:** AES-256-GCM incident vault with a Keychain key, verified plaintext migration, damage recovery, lost-key handling, optional Face ID or passcode lock, plain text export, full erase, and the Watch import interface. See PRIVACY-ARCHITECTURE.md.
3. **Verified in CI at that commit:** 32 app tests, TypeScript, and 20 engine tests on macOS including the real Keychain. The app compiled with Xcode 26.6. On an iOS 26.2 simulator it migrated an old note, saved another, and reopened it after a relaunch. No incident text was found in the app's files afterwards.
4. **Not tested:** a physical iPhone, Face ID and the notes lock on screen, the damaged-note and lost-key screens, saving while the phone is locked, moving to a new iPhone, VoiceOver, large text, and iOS versions before 26.
5. **Known gaps:** exports are not encrypted and there is no password-protected backup. Session history, contacts, medical notes and phone recordings are outside the vault. VoiceOver may read the arrow icon in note rows.
6. **Release blockers:** physical iPhone testing. Raise the app version before release: updates are matched by version, and version 1.0.0 would let a new build accept an older over-the-air update that has no vault. Confirm the encryption export answer in app.json.
7. **Next:** encrypt session history, contacts and medical notes, then add a password-protected backup.
