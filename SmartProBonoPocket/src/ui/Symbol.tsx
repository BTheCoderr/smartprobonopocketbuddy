import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';

/** SF Symbols on iOS, with the nearest Ionicon elsewhere. */
const SYMBOLS = {
  'house': 'home-outline', 'house.fill': 'home',
  'mic': 'mic-outline', 'mic.fill': 'mic',
  'clock': 'time-outline', 'clock.fill': 'time',
  'gearshape': 'settings-outline', 'gearshape.fill': 'settings',
  'shield.lefthalf.filled': 'shield-half', 'car.fill': 'car', 'figure.and.child.holdinghands': 'people',
  'figure.2.and.child.holdinghands': 'people', 'square.and.pencil': 'create-outline', 'doc.text.viewfinder': 'scan-outline',
  'chevron.right': 'chevron-forward', 'person.crop.circle.badge.plus': 'person-add-outline', 'person.crop.circle': 'person-circle-outline',
  'person.2': 'people-outline', 'calendar': 'calendar-outline', 'lock.fill': 'lock-closed', 'lock.open': 'lock-open-outline',
  'square.and.arrow.up': 'share-outline', 'trash': 'trash-outline', 'pencil': 'pencil', 'play.fill': 'play', 'pause.fill': 'pause',
  'map': 'map-outline', 'location': 'location-outline', 'location.fill': 'location', 'checkmark.circle.fill': 'checkmark-circle', 'circle': 'ellipse-outline',
  'note.text': 'document-text-outline', 'waveform': 'pulse-outline', 'video': 'videocam-outline', 'text.bubble': 'chatbubble-outline',
  'stethoscope': 'medkit-outline', 'exclamationmark.triangle': 'warning-outline', 'heart.text.square': 'heart-outline', 'applewatch': 'watch-outline',
  'doc.richtext': 'document-outline', 'timer': 'timer-outline', 'externaldrive': 'archive-outline', 'doc': 'document-outline', 'star': 'star-outline', 'checkmark': 'checkmark', 'hand.raised': 'hand-left-outline', 'arrow.clockwise': 'refresh',
} as const satisfies Partial<Record<SymbolViewProps['name'], React.ComponentProps<typeof Ionicons>['name']>>;
export type SymbolName = keyof typeof SYMBOLS;

type Props = { name: SymbolName; size?: number; color: string; weight?: SymbolViewProps['weight'] };
/** Decorative: the row or button around it carries the accessible label. */
export function Symbol({ name, size = 22, color, weight = 'medium' }: Props) {
  return (
    <SymbolView name={name} size={size} tintColor={color} weight={weight} style={{ width: size, height: size }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      fallback={<Ionicons name={SYMBOLS[name]} size={size} color={color} />} />
  );
}
