import type { TimelineItem } from './model.ts';
import { fullDate, sessionFacts, sessionType } from './model.ts';

export type ReportOptions = {
  /** Session coordinates and map links. Off unless the person turns it on for this export. */
  includeLocations: boolean;
  generatedAt: Date;
  timeZone: string;
  locale?: string;
};
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, character => ENTITIES[character]);

type Source = 'yours' | 'device';
const field = (label: string, value: string, source: Source) =>
  `<tr><th>${escapeHtml(label)}<span class="${source}">${source === 'yours' ? 'You wrote' : 'Device'}</span></th><td>${escapeHtml(value)}</td></tr>`;

function rows(item: TimelineItem, options: ReportOptions): string {
  const date = (at: string | null) => fullDate(at, options.locale);
  if (item.kind === 'note') {
    const { note } = item;
    return [
      field('When it happened', note.when || 'Not entered', 'yours'),
      field('Where it happened', note.where || 'Not entered', 'yours'),
      field('What happened', note.account, 'yours'),
      field('Follow-up', note.followUp || 'Not entered', 'yours'),
      field('Note created', date(item.at), 'device'),
      field('Last edited', note.updatedAt === note.createdAt ? 'Not edited' : date(note.updatedAt), 'device'),
      ...(note.origin === 'watch' ? [field('Captured on', 'Apple Watch', 'device')] : []),
    ].join('');
  }
  const { session } = item;
  const out = [
    ...(session.label?.trim() ? [field('Name', session.label.trim(), 'yours')] : []),
    field('Type', sessionType(session), 'device'),
    field('Session saved', date(item.at), 'device'),
    field('Recording', session.recordingUri ? sessionFacts(session)[0] + '. Kept in the app; not part of this PDF.' : 'None', 'device'),
  ];
  const points = session.route ?? [];
  if (!points.length && !session.locationLink) out.push(field('Location', 'None saved', 'device'));
  else if (!options.includeLocations) out.push(field('Location', 'Saved in the app. Left out of this export.', 'device'));
  else {
    if (session.locationLink) out.push(field('Map link', session.locationLink, 'device'));
    if (points.length) {
      const point = (p: { t: string; lat: number; lng: number; accuracy?: number }) =>
        `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}${typeof p.accuracy === 'number' ? ` (within ${Math.round(p.accuracy)} m)` : ''}, ${date(Number.isFinite(Date.parse(p.t)) ? p.t : null)}`;
      out.push(field('Location points', String(points.length), 'device'), field('First point', point(points[0]), 'device'));
      if (points.length > 1) out.push(field('Last point', point(points[points.length - 1]), 'device'));
    }
  }
  return out.join('');
}

/** Oldest first, so the document reads in order. No text here is generated from the records or inferred. */
export function reportHtml(items: TimelineItem[], options: ReportOptions): string {
  const ordered = [...items].reverse().sort((a, b) => (a.at === null ? 1 : 0) - (b.at === null ? 1 : 0));
  const count = ordered.length === 1 ? '1 record' : ordered.length + ' records';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>SmartProBono records</title><style>
@page { margin: 54pt 48pt; }
body { font: 11pt/1.45 -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #0E1B26; margin: 0; }
h1 { font-size: 24pt; letter-spacing: -0.4pt; margin: 0 0 4pt; }
.meta, .key { color: #566470; margin: 0 0 4pt; }
.key { border-top: 0.75pt solid #D8DEE3; margin-top: 12pt; padding-top: 10pt; }
h2 { font-size: 14pt; margin: 24pt 0 6pt; break-after: avoid; }
table { width: 100%; border-collapse: collapse; }
section { break-inside: avoid; }
th { width: 30%; text-align: left; vertical-align: top; font-weight: 600; padding: 6pt 12pt 6pt 0; border-top: 0.5pt solid #D8DEE3; }
td { vertical-align: top; padding: 6pt 0; border-top: 0.5pt solid #D8DEE3; white-space: pre-wrap; overflow-wrap: anywhere; }
th span { display: block; font-size: 8pt; font-weight: 500; }
.yours { color: #0B7468; } .device { color: #566470; }
</style></head><body>
<h1>Records</h1>
<p class="meta">${count}, oldest first. Exported ${escapeHtml(fullDate(options.generatedAt.toISOString(), options.locale))} (${escapeHtml(options.timeZone)}).</p>
<p class="key"><strong class="yours">You wrote</strong> marks text entered by the person who made the record, shown exactly as saved. <strong class="device">Device</strong> marks details saved by the iPhone or Apple Watch, whose clock and location can be wrong. Records are ordered by the time they were saved, which may differ from when an event happened. Nothing here has been independently verified, and it is not legal advice.</p>
${ordered.map((item, index) => `<section><h2>${index + 1}. ${escapeHtml(item.title)}</h2><table>${rows(item, options)}</table></section>`).join('\n')}
</body></html>`;
}
export function reportFileName(generatedAt: Date): string {
  const part = (value: number) => String(value).padStart(2, '0');
  return `SmartProBono records ${generatedAt.getFullYear()}-${part(generatedAt.getMonth() + 1)}-${part(generatedAt.getDate())}.pdf`;
}
