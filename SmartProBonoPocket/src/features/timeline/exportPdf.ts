import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { TimelineItem } from './model';
import { retryStalled } from './retryStalled';
import { reportFileName, reportHtml } from './report';

const FOLDER = FileSystem.cacheDirectory + 'records-export/';
/** expo-print writes here before the file is renamed. */
const PRINT_FOLDER = FileSystem.cacheDirectory + 'Print/';
let exporting = false;

/** Removes PDFs left behind if the app was closed while the share sheet was open. */
export async function deleteLeftoverExports(): Promise<void> {
  if (exporting) return;
  await Promise.all([FOLDER, PRINT_FOLDER].map(folder => FileSystem.deleteAsync(folder, { idempotent: true })));
}
void deleteLeftoverExports().catch(() => undefined);

/** Makes an unencrypted PDF, opens the share sheet, then deletes the app's copy. */
export async function sharePdf(items: TimelineItem[], includeLocations: boolean): Promise<void> {
  if (exporting) return;
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available.');
  await deleteLeftoverExports();
  exporting = true;
  try {
    const generatedAt = new Date();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const html = reportHtml(items, { includeLocations, generatedAt, timeZone });
    // expo-print draws the PDF in a hidden web view and never reports back if that web view stalls.
    const { uri } = await retryStalled(() => Print.printToFileAsync({ html, margins: { top: 54, right: 48, bottom: 54, left: 48 } }),
      late => void FileSystem.deleteAsync(late.uri, { idempotent: true }).catch(() => undefined));
    await FileSystem.makeDirectoryAsync(FOLDER, { intermediates: true });
    const file = FOLDER + encodeURIComponent(reportFileName(generatedAt));
    await FileSystem.moveAsync({ from: uri, to: file });
    await Sharing.shareAsync(file, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  } finally {
    exporting = false;
    await deleteLeftoverExports();
  }
}
