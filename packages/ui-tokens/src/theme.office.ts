import { palette } from './palette'
import type { Theme } from './theme.dark'

/*
 * Office redesign themes: light (default) and its dark twin, both with the
 * violet brand. Same semantic keys as the legacy dark theme, so every
 * component keeps working — only the values change. The POS app keeps the
 * legacy orange dark theme until it is redesigned too.
 */

const tiles = (bgFor: (hue: readonly [string, string]) => string) => ({
  tileViolet: palette.tile.violet[0],
  tileVioletBg: bgFor(palette.tile.violet),
  tileGreen: palette.tile.green[0],
  tileGreenBg: bgFor(palette.tile.green),
  tileOrange: palette.tile.orange[0],
  tileOrangeBg: bgFor(palette.tile.orange),
  tileBlue: palette.tile.blue[0],
  tileBlueBg: bgFor(palette.tile.blue),
  tileRed: palette.tile.red[0],
  tileRedBg: bgFor(palette.tile.red),
  tileTeal: palette.tile.teal[0],
  tileTealBg: bgFor(palette.tile.teal),
  tileAmber: palette.tile.amber[0],
  tileAmberBg: bgFor(palette.tile.amber),
  tilePink: palette.tile.pink[0],
  tilePinkBg: bgFor(palette.tile.pink),
})

export const lightTheme: Theme = {
  bg: palette.light.bg,
  surface: palette.light.surface,
  surfaceRaised: palette.light.surface,
  card: palette.light.surface,
  border: palette.light.border,
  borderStrong: palette.light.borderStrong,
  overlay: 'rgba(23, 24, 45, 0.45)',

  text: palette.light.text,
  textMuted: palette.light.textMuted,
  textFaint: palette.light.textFaint,
  onPrimary: palette.white,

  primary: palette.violet[500],
  primaryPressed: palette.violet[600],
  primaryDark: palette.violet[600],
  primaryTint: palette.violet[100],

  danger: '#e5484d',
  success: '#16a34a',
  warning: '#d97706',
  info: '#2f6fed',

  focusRing: palette.violet[500],

  scheme: 'light',
  shadow: 'rgba(47, 43, 110, 0.10)',
  ...tiles((hue) => hue[1]),
}

export const nightTheme: Theme = {
  bg: palette.night.bg,
  surface: palette.night.surface,
  surfaceRaised: palette.night.raised,
  card: palette.night.raised,
  border: palette.night.border,
  borderStrong: palette.night.borderStrong,
  overlay: 'rgba(0, 0, 0, 0.6)',

  text: '#f1f1f8',
  textMuted: '#a6a8c0',
  textFaint: '#6f7290',
  onPrimary: palette.white,

  primary: palette.violet[400],
  primaryPressed: palette.violet[500],
  primaryDark: palette.violet[500],
  primaryTint: palette.violet[300],

  danger: '#f2555a',
  success: '#22c55e',
  warning: '#f59e0b',
  info: '#4f8cff',

  focusRing: palette.violet[400],

  scheme: 'dark',
  shadow: 'transparent',
  ...tiles((hue) => `${hue[0]}2e`),
}
