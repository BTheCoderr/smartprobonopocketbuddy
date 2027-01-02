export type ReviewTask = 'incident' | 'document';
export type Candidate = { id: number; text: string };
export type Review = { mode: 'offline' | 'on-device-ai'; reason?: 'not-requested' | 'unavailable' | 'too-long' | 'invalid-selection' | 'model-failed'; highlights: Candidate[] };
export type Selector = (candidates: Candidate[], task: ReviewTask) => Promise<unknown>;
export const MAX_TEXT = 8000;
export const MAX_MODEL_TEXT = 3500;
const MAX_MODEL_CANDIDATES = 40;
const MAX_HIGHLIGHTS = 5;

export function candidatesFor(source: string): Candidate[] {
  if (typeof source !== 'string' || !source.trim() || source.length > MAX_TEXT) throw new Error('Enter text within the review limit.');
  // Exact contiguous source excerpts, not generated paraphrases. Retain full
  // source in the screen for context. No legal or factual inference.
  const fragments: string[] = [];
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\n' || (/\s/u.test(c) && /[.!?]/u.test(source[i - 1] ?? ''))) {
      const fragment = source.slice(start, i).trim();
      if (fragment) fragments.push(fragment);
      start = i + 1;
    }
  }
  const remaining = source.slice(start).trim();
  if (remaining) fragments.push(remaining);
  return fragments.map((text, index) => ({ id: index + 1, text }));
}

const REVIEW_LANGUAGE = /\b(?:by|before|within|due|deadline|respond|reply|submit|file|hearing|appointment|appear|payment|pay|contact|call|bring|date|scheduled)\b|\b\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?\b|\b\d{4}-\d{2}-\d{2}\b/i;

export function offlineHighlights(candidates: Candidate[], task: ReviewTask): Candidate[] {
  if (task === 'incident') return candidates.slice(0, MAX_HIGHLIGHTS);
  const matching = candidates.filter(candidate => REVIEW_LANGUAGE.test(candidate.text));
  return matching.slice(0, MAX_HIGHLIGHTS);
}

export function validateSelection(raw: unknown, candidates: Candidate[]): Candidate[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_HIGHLIGHTS) return null;
  const ids = new Set<number>();
  for (const id of raw) {
    if (typeof id !== 'number' || !Number.isInteger(id) || ids.has(id) || !candidates.some(c => c.id === id)) return null;
    ids.add(id);
  }
  // Restore original order; never display model-generated text.
  return candidates.filter(c => ids.has(c.id));
}
export async function reviewSource(source: string, task: ReviewTask, options: { consent: boolean; selector?: Selector }): Promise<Review> {
  const candidates = candidatesFor(source);
  const fallback = (reason: Review['reason']): Review => ({ mode: 'offline', reason, highlights: offlineHighlights(candidates, task) });
  if (!options.consent) return fallback('not-requested');
  if (!options.selector) return fallback('unavailable');
  if (source.length > MAX_MODEL_TEXT || candidates.length > MAX_MODEL_CANDIDATES) return fallback('too-long');
  try {
    const selected = validateSelection(await options.selector(candidates, task), candidates);
    return selected ? { mode: 'on-device-ai', highlights: selected } : fallback('invalid-selection');
  } catch {
    return fallback('model-failed');
  }
}
export function incidentPreparation(draft: {when: string; where: string; account: string; followUp: string}) {
  return [
    { label: 'Event time', entered: !!draft.when.trim(), prompt: 'Add an approximate time if known; otherwise leave unknown.' },
    { label: 'Event location', entered: !!draft.where.trim(), prompt: 'Add a location only if needed and safe to retain.' },
    { label: 'Personal account', entered: !!draft.account.trim(), prompt: 'Describe your own observations without guessing.' },
    { label: 'Follow-up notes', entered: !!draft.followUp.trim(), prompt: 'Note any records or questions you want to review.' },
  ];
}
