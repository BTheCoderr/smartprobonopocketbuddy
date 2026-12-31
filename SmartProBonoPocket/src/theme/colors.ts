/**
 * PocketBuddy palette: graphite, navy and teal.
 * Dark mode uses true black behind graphite surfaces for OLED displays.
 * Text pairs meet WCAG AA (4.5:1). tests/theme.test.cjs checks them.
 */
export const colors = {
  light: {
    background: '#F2F4F6',
    surface: '#FFFFFF',
    /** Pressed rows and quiet fills. */
    fill: '#E6EAED',
    primary: '#12324A',
    primaryAccent: '#0B7468',
    text: '#0E1B26',
    textMuted: '#566470',
    border: '#D8DEE3',
    recordingDot: '#D32F2F',
    error: '#C62828',
    onPrimary: '#FFFFFF',
    /** The one emphasized surface on a screen. */
    hero: '#12324A',
    onHero: '#FFFFFF',
    onHeroMuted: '#BFD0DC',
    heroAccent: '#7FE0D0',
    shadow: '#000000',
  },
  dark: {
    background: '#000000',
    surface: '#15191D',
    fill: '#242B31',
    primary: '#58CDBB',
    primaryAccent: '#58CDBB',
    text: '#F1F4F6',
    textMuted: '#9BA7B1',
    border: '#2B333A',
    recordingDot: '#FF5A52',
    error: '#FF7A73',
    onPrimary: '#04211D',
    hero: '#12303F',
    onHero: '#FFFFFF',
    onHeroMuted: '#B4C8D4',
    heroAccent: '#7FE0D0',
    shadow: '#000000',
  },
};
export type Theme = typeof colors.light;
