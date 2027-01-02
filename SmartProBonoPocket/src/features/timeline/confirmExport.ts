import { Alert } from 'react-native';
import type { TimelineItem } from './model';
import { sharePdf } from './exportPdf';

const hasLocation = (item: TimelineItem) => item.kind === 'session' && !!(item.session.route?.length || item.session.locationLink);

/** Asks before any record leaves the encrypted vault. Resolves when the share sheet closes or the person cancels. */
export function confirmExport(items: TimelineItem[]): Promise<void> {
  return new Promise(resolve => {
    const run = (includeLocations: boolean) => {
      void sharePdf(items, includeLocations)
        .catch(() => Alert.alert('Could not make the PDF', 'Your records are not affected. Please try again.'))
        .finally(resolve);
    };
    const cancel = { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve() };
    const what = items.length === 1 ? 'this record' : `these ${items.length} records`;
    const detail = `The PDF contains ${what} in full and is not encrypted. The app you share it with may keep a copy.`;
    if (items.some(hasLocation)) {
      Alert.alert('Export as PDF?', detail + '\n\nIt can also include saved session locations.', [
        { text: 'Export without locations', isPreferred: true, onPress: () => run(false) },
        { text: 'Include locations', onPress: () => run(true) },
        cancel,
      ]);
    } else Alert.alert('Export as PDF?', detail, [cancel, { text: 'Export', isPreferred: true, onPress: () => run(false) }]);
  });
}
