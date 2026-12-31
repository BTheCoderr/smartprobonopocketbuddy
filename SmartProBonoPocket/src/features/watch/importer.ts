import { parseCapture, toIncident, type WatchCapture, type WatchIncident } from './contract.ts';

export type IncidentSink = {
  /** Every result means the record is safe to clear from the inbox. Throwing keeps it. */
  importIncident(incident: WatchIncident): Promise<'imported' | 'duplicate' | 'deleted'>;
};
export type Inbox = { pending(): Promise<string[]>; complete(id: string): Promise<void> };
export type ImportSummary = { imported: number; waiting: number };

/** Moves Watch records into the incident store. Safe to interrupt and repeat at any point. */
export function createImporter(inbox: Inbox, getSink: () => IncidentSink | null, onVoice: (c: WatchCapture) => Promise<void> = async () => {}) {
  let running: Promise<ImportSummary> | null = null;
  async function run(): Promise<ImportSummary> {
    const items = await inbox.pending();
    const sink = getSink();
    const summary = { imported: 0, waiting: 0 };
    for (const raw of items) {
      try {
        if (!sink) throw new Error('No incident store.');
        const capture = parseCapture(raw);
        const result = await sink.importIncident(toIncident(capture));
        if (capture.voice) await onVoice(capture);
        await inbox.complete(capture.id);
        if (result === 'imported') summary.imported += 1;
      } catch {
        // Kept in the inbox. One bad or blocked record must not hold up the others.
        summary.waiting += 1;
      }
    }
    return summary;
  }
  return () => (running ??= run().finally(() => { running = null; }));
}
