# Incident toolkit v2 initial slice

Implemented: five offline guided note templates; local create/edit/delete; practice mode with no persistent data; report text preview and explicit platform sharing. Home prioritizes safety sessions and documentation. New onboarding permits skipping contact and location; recording is opt-in. No new dependency or provider.

Data uses a separate versioned AsyncStorage key; it is not an independently encrypted vault or proof of authenticity. Device backups may contain records. Corrupt data is not overwritten. User notes and device-clock metadata are identified separately. No AI calls, tracking, legal claims, photo attachments, PDF, or professional dispatch in this slice.

Tests: npm test (Node 22+) runs the pure incident model/store tests. Run mobile typecheck and physical iPhone/iPad smoke tests before release. Verify large text, screen reader, no permission prompts for incident toolkit, practice cleanup, persistent save, failed writes, delete, navigation away with unsaved edits and share cancellation. Do not merge or submit automatically.
