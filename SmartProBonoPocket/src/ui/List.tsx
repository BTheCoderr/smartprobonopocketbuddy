import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { haptics } from './haptics';
import { Symbol, type SymbolName } from './Symbol';
import { useTheme } from './theme';

/** Inset grouped list, as in iOS Settings. */
export function Section({ title, footer, children }: { title?: string; footer?: string; children: React.ReactNode }) {
  const theme = useTheme();
  const rows = React.Children.toArray(children);
  return (
    <View style={styles.section}>
      {!!title && <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{title}</Text>}
      <View style={[styles.group, { backgroundColor: theme.surface }]}>
        {rows.map((row, index) => (
          <View key={index}>
            {index > 0 && <View style={[styles.divider, { backgroundColor: theme.border }]} />}
            {row}
          </View>
        ))}
      </View>
      {!!footer && <Text style={[styles.footer, { color: theme.textMuted }]}>{footer}</Text>}
    </View>
  );
}

type RowProps = {
  title: string;
  subtitle?: string;
  subtitleLines?: number;
  value?: string;
  symbol?: SymbolName;
  onPress?: () => void;
  /** Read instead of the visible text. */
  label?: string;
  destructive?: boolean;
  disabled?: boolean;
  busy?: boolean;
  /** Present in selection mode. */
  selected?: boolean;
  chevron?: boolean;
};
export function Row({ title, subtitle, subtitleLines, value, symbol, onPress, label, destructive, disabled, busy, selected, chevron = !!onPress && !destructive }: RowProps) {
  const theme = useTheme();
  const color = destructive ? theme.error : theme.text;
  // At accessibility text sizes the value moves under the title, as in iOS Settings.
  const stacked = useWindowDimensions().fontScale > 1.4;
  const body = <>
    {selected !== undefined && <Symbol name={selected ? 'checkmark.circle.fill' : 'circle'} color={selected ? theme.primaryAccent : theme.textMuted} />}
    {symbol && <View style={styles.symbol}><Symbol name={symbol} color={destructive ? theme.error : theme.primaryAccent} /></View>}
    <View style={styles.text}>
      <Text style={[styles.rowTitle, { color }]}>{title}</Text>
      {!!subtitle && <Text numberOfLines={subtitleLines} style={[styles.subtitle, { color: theme.textMuted }]}>{subtitle}</Text>}
      {!!value && stacked && <Text style={[styles.subtitle, { color: theme.textMuted }]}>{value}</Text>}
    </View>
    {!!value && !stacked && <Text style={[styles.value, { color: theme.textMuted }]}>{value}</Text>}
    {busy ? <ActivityIndicator color={theme.textMuted} /> : chevron && selected === undefined ? <Symbol name="chevron.right" size={13} weight="semibold" color={theme.textMuted} /> : null}
  </>;
  const spoken = label ?? [title, subtitle, value].filter(Boolean).join(', ');
  // An explicit label, because a grouped view would otherwise read out the icon's name.
  if (!onPress) return <View accessible accessibilityLabel={spoken} style={styles.row}>{body}</View>;
  return (
    <Pressable accessibilityRole={selected === undefined ? 'button' : 'checkbox'} accessibilityLabel={spoken}
      accessibilityState={{ disabled: !!disabled, busy: !!busy, ...(selected === undefined ? {} : { checked: selected }) }}
      disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.fill }, disabled && styles.disabled]}>
      {body}
    </Pressable>
  );
}

export function SwitchRow({ title, subtitle, symbol, value, onChange, disabled }: {
  title: string; subtitle?: string; symbol?: SymbolName; value: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {symbol && <View style={styles.symbol}><Symbol name={symbol} color={theme.primaryAccent} /></View>}
      <View style={styles.text}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
        {!!subtitle && <Text style={[styles.subtitle, { color: theme.textMuted }]}>{subtitle}</Text>}
      </View>
      <Switch accessibilityLabel={title} value={value} disabled={disabled} trackColor={{ true: theme.primaryAccent }} onValueChange={next => { haptics.select(); onChange(next); }} />
    </View>
  );
}

export function Segments<T extends string | number>({ options, value, onChange, label }: {
  options: ReadonlyArray<{ value: T; title: string }>; value: T; onChange: (value: T) => void; label: string;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segments, { backgroundColor: theme.fill }]}>
      {options.map(option => {
        const on = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={option.title}
            onPress={() => { if (!on) { haptics.select(); onChange(option.value); } }}
            style={[styles.segment, on && { backgroundColor: theme.primaryAccent }]}>
            <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.segmentText, { color: on ? theme.onPrimary : theme.text }]}>{option.title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3, paddingHorizontal: 4 },
  group: { borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  footer: { fontSize: 13, lineHeight: 18, paddingHorizontal: 16 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  symbol: { width: 28, alignItems: 'center' },
  text: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 17, letterSpacing: -0.2 },
  subtitle: { fontSize: 14, lineHeight: 19 },
  value: { fontSize: 16, flexShrink: 1, textAlign: 'right' },
  disabled: { opacity: 0.45 },
  segments: { flexDirection: 'row', borderRadius: 11, borderCurve: 'continuous', padding: 3, gap: 2 },
  segment: { flex: 1, minHeight: 38, borderRadius: 9, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segmentText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
