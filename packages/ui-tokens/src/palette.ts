/**
 * Raw color ramps — never import these in app code. Screens and components
 * consume the semantic theme (`theme.dark.ts`); the palette exists so themes
 * can be composed from one set of physical colors.
 */
export const palette = {
  orange: {
    300: '#fdba74',
    500: '#f97316',
    600: '#ea580c',
  },
  // The desktop Tailwind values are canonical (the mobile theme had drifted).
  neutral: {
    bg: '#1e1e2e',
    surface: '#2a2a3e',
    raised: '#313145',
    border: '#404060',
    borderStrong: '#565685',
  },
  white: '#ffffff',
  gray: {
    400: '#9ca3af',
    500: '#6b7280',
  },
  red: { 500: '#ef4444' },
  green: { 500: '#22c55e' },
  amber: { 500: '#f59e0b' },
  blue: { 500: '#3b82f6' },
  black: '#000000',

  // --- Office redesign (light, violet brand) -------------------------------
  violet: {
    50: '#f4f2ff',
    100: '#ebe7ff',
    200: '#d8d1ff',
    300: '#b9adff',
    400: '#9580ff',
    500: '#6d5dfc',
    600: '#5a46eb',
    700: '#4a37c8',
  },
  /** Light-theme neutrals (slate-ish, a hint of violet). */
  light: {
    bg: '#f5f6fb',
    surface: '#ffffff',
    raised: '#f8f8fd',
    border: '#e6e7f0',
    borderStrong: '#d3d5e3',
    text: '#1f2140',
    textMuted: '#626683',
    textFaint: '#9a9db5',
  },
  /** Dark neutrals for the violet dark theme. */
  night: {
    bg: '#14151f',
    surface: '#1c1d2b',
    raised: '#252738',
    border: '#33354a',
    borderStrong: '#45475f',
  },
  /** Icon-tile accents: [foreground, light tint] per hue. */
  tile: {
    violet: ['#6d5dfc', '#ebe7ff'],
    green: ['#16a34a', '#dcfce7'],
    orange: ['#ea7a17', '#ffedd5'],
    blue: ['#2f6fed', '#dbe8ff'],
    red: ['#e5484d', '#fee2e2'],
    teal: ['#0d9488', '#ccfbf1'],
    amber: ['#d97706', '#fef3c7'],
    pink: ['#db2777', '#fce7f3'],
  },
} as const
