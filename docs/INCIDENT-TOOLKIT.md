# Incident toolkit v2 initial slice

Implemented: five offline guided note templates; local create/edit/delete; practice mode with no persistent data; report text preview and explicit platform sharing. Home prioritizes safety sessions and documentation. New onboarding permits skipping contact and location; recording is opt-in. No new dependency or provider.

Notes are stored in the encrypted incident vault described in PRIVACY-ARCHITECTURE.md. They are not proof of authenticity. User notes and device-clock metadata are identified separately. No AI calls, tracking, legal claims, photo attachments, PDF, or professional dispatch in this slice.

Tests: npm test (Node 22+) runs the pure incident model/store tests. Run mobile typecheck and physical iPhone/iPad smoke tests before release. Verify large text, screen reader, no permission prompts for incident toolkit, practice cleanup, persistent save, failed writes, delete, navigation away with unsaved edits and share cancellation. Do not merge or submit automatically.
