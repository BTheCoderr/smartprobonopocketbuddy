/**
 * iOS moves an app's container to a new path when the app is updated, so a saved absolute path stops
 * working even though the file is still there. Recordings always live directly in Documents, so the
 * file name plus the current folder finds them again. Any other path is returned unchanged.
 */
export function currentRecordingUri(uri: string, documentDirectory: string | null): string {
  const name = /\/Documents\/(recording_\d+\.\w+)$/.exec(uri)?.[1];
  return name && documentDirectory ? documentDirectory + name : uri;
}
