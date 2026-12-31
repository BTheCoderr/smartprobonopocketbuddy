import * as Haptics from 'expo-haptics';

/** Haptics are an extra cue only. A device without them must behave the same. */
const quiet = (work: () => Promise<void>) => { try { void work().catch(() => undefined); } catch { /* Not supported here. */ } };
export const haptics = {
  select: () => quiet(() => Haptics.selectionAsync()),
  press: () => quiet(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => quiet(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => quiet(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
