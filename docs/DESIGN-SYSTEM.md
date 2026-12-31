# iPhone design system

Shared pieces live in `SmartProBonoPocket/src/ui`. Use them before writing new styles.

- **Color** (`src/theme/colors.ts`): graphite, navy and teal. Dark mode is true black with graphite surfaces. Use `onPrimary` for text on teal; white on the dark-mode teal is unreadable. `tests/theme.test.cjs` checks contrast against WCAG AA.
- **One emphasized surface per screen** (`hero`). Everything else is plain grouped lists: no gradients, shadows or bordered cards.
- **Lists** (`List.tsx`): `Section`, `Row`, `SwitchRow` and `Segments` follow iOS inset grouped lists. Explanations go in the section footer, once.
- **Symbols** (`Symbol.tsx`): SF Symbols on iOS, with an Ionicon fallback elsewhere. Add a name to the map before using it. Symbols are decorative; the row carries the label.
- **Haptics** (`haptics.ts`): selection changes, starting a session, success and warnings only.
- **Type**: 34 pt screen titles, 20 pt section titles, 17 pt body. Never disable text scaling. Only screen titles (1.4x) and segmented controls (1.3x) have a limit, because larger text broke words. Side-by-side tiles stack at large text sizes.

## Records
- The timeline and PDF order records by the device clock when they were saved. A typed event time is shown as written and never interpreted.
- "You wrote" and "Device" label the source of every field. Generated text is not included in the timeline or PDF.
- A PDF is unencrypted, so the app warns first, leaves session locations out unless chosen, and deletes its own copy after sharing and at the next launch.

## Checking screens
The `iPhone screens` workflow builds the app, walks it with fictional data (`e2e/screens-simulator.sh`) and saves screenshots in light, dark and large text. It then runs the vault check and photographs the notes screen while locked, damaged and missing its key (`e2e/notes-states-simulator.sh`).
