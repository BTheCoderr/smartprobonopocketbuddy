const test = require('node:test');
const assert = require('node:assert/strict');
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
test('text colors meet WCAG AA in light and dark', async () => {
  const { colors } = await import('../src/theme/colors.ts');
  const pairs = [['text', 'background'], ['text', 'surface'], ['text', 'fill'], ['textMuted', 'background'], ['textMuted', 'surface'], ['primaryAccent', 'background'], ['primaryAccent', 'surface'],
    ['error', 'surface'], ['onPrimary', 'primaryAccent'], ['onPrimary', 'primary'], ['onPrimary', 'error'], ['onHero', 'hero'], ['onHeroMuted', 'hero']];
  for (const [name, theme] of Object.entries(colors)) for (const [front, back] of pairs)
    assert.ok(contrast(theme[front], theme[back]) >= 4.5, `${name} ${front} on ${back}: ${contrast(theme[front], theme[back]).toFixed(2)}`);
});
