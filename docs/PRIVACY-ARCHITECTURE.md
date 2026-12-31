# Encrypted storage

## What is protected
- **Incident vault:** incident notes and Watch deliveries.
- **Personal store:** trusted contacts, medical notes, session history with locations, the kid schedule, the active session marker and the list of recordings. It uses the same engine with a separate key and folder.

Audio and video files, and ordinary preferences, are not in either store. iOS file protection covers them.

## Personal store rules
- A storage problem must never stop a safety session. The active session marker is saved on a best-effort basis, without the route.
- If no trusted contact can be read, the app says that no message was prepared. If some can be read, it uses those.
- A failed read never counts as an empty list, so it cannot lead to saved data being overwritten.
- The separate key means a lost incident key does not stop someone from adding an emergency contact. If the personal key is lost, the app explains this at launch and asks before starting fresh.
- Android has no vault and keeps its existing storage. iPhone never falls back to it.

## Why recordings wait
The engine seals a whole value in memory and keeps two copies. That suits short Watch audio but not phone video, which can be hundreds of megabytes. Playback and sharing also need a file, so each use would write a decrypted copy. Recordings need chunked encryption, a decrypted temporary file with guaranteed cleanup, and crash tests during capture. Doing this badly could lose a recording.

# Incident vault

## How it works
- `modules/pocket-vault/ios/VaultEngine.swift` seals each record with AES-256-GCM through Apple CryptoKit, using a new nonce for every write. The collection, record ID and key ID are authenticated, so files cannot be altered or swapped unnoticed.
- One 256-bit key is held in the iOS Keychain and is never passed to JavaScript.
- Each write goes to a temporary file, is flushed, then renamed. A second sealed copy is used if the first is damaged. A record is reported as saved only after it has been read back and compared.
- There is no plaintext fallback. If the native module or key is unavailable, saving fails and the draft stays on screen.
- `src/features/incidents/store.ts` handles ordering, migration and Watch imports. `vault.ts` exports the single shared instance.

## Migration
Old notes are sealed and verified one by one, and the plaintext is deleted only after all of them pass. An interruption at any step restarts safely. Notes that cannot be parsed are left unchanged and the screen says so. Deleting the plaintext does not erase older device backups or guarantee physical erasure from flash storage.

## Decisions
| Question | Choice | Consequence |
| --- | --- | --- |
| When can the key be read? | After the first unlock following a restart | Capture and Watch delivery work while the phone is locked. This is weaker than requiring the phone to be unlocked. |
| Does the key move to a new iPhone? | Yes, with an encrypted computer backup or direct iPhone transfer. It is not put in iCloud Keychain. | Restoring an iCloud backup to a different iPhone can bring the sealed files without the key. Those notes then cannot be opened. |
| What if the key is lost? | Block, explain, and offer an explicit reset | A replacement key is never created silently. There is no recovery service. |
| Is Face ID required? | Optional, with the passcode as fallback | It hides saved notes in the app and relocks in the background. It is an access check, not part of the encryption. New notes can be written while locked. |
| Exports | Share one note or all notes as plain text, after a warning | Exports are not encrypted. For an encrypted copy, use a backup (below). |

## Password-protected backup
- One file holds incident notes, contacts, medical notes, the kid schedule and session history. The owner chooses where to keep it. Recordings are left out, and the screen says so.
- AES-256-GCM, with a key made from the password by PBKDF2-HMAC-SHA256 (600,000 rounds, new salt for every file). It does not use the Keychain key, so it opens on any iPhone. The format is in `modules/pocket-vault/ios/BackupFile.swift`.
- Anyone holding the file can guess passwords without limit, so the minimum is 10 characters. A forgotten password cannot be recovered.
- A hash at the end separates a damaged file from a wrong password.
- If the notes lock is on, making a backup needs Face ID or the passcode. Otherwise a backup would be a way around the lock.
- Restoring adds what is missing. It never replaces a readable contact, because an outdated number could send a safety message to the wrong person. A note is replaced only by a newer version of itself. Everything is checked before anything is written, and an interrupted restore can be repeated.
- Saved data that is damaged cannot be backed up. The app names it before sharing the file.

## Limits
The vault does not protect against a compromised or jailbroken unlocked phone, does not detect a whole file being replaced by its own older version, and does not prove when or by whom a note was written. Record IDs and counts are visible in file names. IDs of deleted Watch notes are kept so a repeated delivery cannot restore them.

## Tests
- `npm test`: store, migration interruption, damage reporting, key loss, Watch import.
- `swift test` in `modules/pocket-vault`: encryption, tampering, damage, locked and lost keys, and the real Keychain on macOS.
- `e2e/vault-simulator.sh`: migration, save and relaunch in the compiled app, then a search of its files for plaintext.
- `e2e/emergency-simulator.sh`: safety sessions and contacts with damaged data, read-only storage and a lost key.
- `e2e/backup-simulator.sh`: saves a backup through Files, erases the app and its keys, tries a wrong password, then restores.
