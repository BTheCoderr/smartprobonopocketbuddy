# PocketBuddy v2 competitive strategy

Research snapshot: 2026-12-31. Public listings describe advertised capabilities, not independently tested behavior. Reviews are qualitative signals, not prevalence estimates.

## Competitive evidence
- Apple already offers temporary and ongoing sharing, arrival and timer Check In, SOS and Safety Check: https://support.apple.com/en-us/105104 and https://support.apple.com/guide/iphone/use-check-in-iphc143bb7e9/27/ios/27. Do not rebuild these as the primary differentiator.
- Life360: family coordination is valuable; reviews describe intrusive sharing, map clutter and check-in regressions. https://apps.apple.com/us/app/life360-family-safety-gps/id384830320?see-all=reviews ; https://www.reddit.com/r/Life360/comments/1yl2fpk/what_is_going_on_with_this_app/
- Noonlight: professional dispatch and simple safety button; do not imply equivalent dispatch. https://www.noonlight.com/noonlight-app
- TurnSignl: live attorneys and recording; AI is not a substitute. https://www.turnsignl.com/ ; https://www.turnsignl.com/privacy-policy
- bSafe: recording, guardians and voice activation; historical review complains about repeated permission prompts. https://apps.apple.com/us/app/bsafe-never-walk-alone/id459709106?see-all=reviews
- Invoked: offline recording, rights and paid evidence packets. https://apps.apple.com/us/app/invoked-know-your-rights/id6825075354
- IncidentApp: guided capture, hashes, practice mode and free reports. https://apps.apple.com/us/app/accident-app-incident-app/id6760980378
- Get Out Of Jail Free: local evidence and rights. https://apps.apple.com/us/app/get-out-of-jail-free/id6772448230
- Hollie Guard: journey alerts and evidence capture. https://apps.apple.com/gb/app/hollie-guard-personal-safety/id1033851499

## Product hypothesis
Prepare, Protect, Document, Connect. Prioritize private incident intelligence over continuous tracking. Start with traffic stops and accidents, then validate demand for workplace and family documentation. Preserve existing sessions and history. No new mandatory account or permission wall.

## Implementation order and gates
1. Inventory routes, dependencies, permissions, storage, session lifecycle, CI and current guidance. Establish reproducible baseline and regression tests before SDK changes.
2. Add offline guided incident capture and practice mode, editable timelines, original-file preservation and export manifest. Distinguish user statements, observed metadata and AI inferences. Hashes do not prove authenticity or admissibility.
3. Modern native iOS UI, large accessible controls, light/dark mode, denied-permission fallbacks. Preserve old records through migration.
4. AI behind provider-neutral server interface; no client secrets. Explicit consent before sending selected sensitive content. Structured outputs, jurisdiction and source-date checks, abstention on unsupported claims, deterministic emergency guidance. Never auto-contact, diagnose danger, or imply dispatch. Evaluate hallucination, prompt injection, privacy leakage and offline behavior.
5. Consent-based family check-ins with visible expiry and revocation; no covert tracking. Show stale timestamps and actual delivery status; never imply background delivery without device verification.
6. Optional privacy-safe analytics: no precise locations, contact details, recordings, transcripts, incident narratives or child identifiers. Keep core capture and emergency actions free. No paid provider or deployment without approval.
7. Incremental Expo upgrades, CI tests, physical iPhone/iPad interruption and recording checks, migration and deletion verification before TestFlight; no App Store submission without approval.

## Success measures
Time to first useful action, practice completion, successful local capture and recovery, export completion, verified-source answer rate, unsupported-claim rate, permission-denied recovery. Avoid engagement incentives that encourage unsafe use.

## Open decisions
AI provider and budget, jurisdiction coverage, optional backup design, monetization and exact visual system. No claims of implementation or release readiness from this document alone.
