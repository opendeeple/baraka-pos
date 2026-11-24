import { palette } from './palette'

/**
 * Semantic dark theme. Keys are meanings, not colors — a future light theme
 * reuses the same keys with different palette entries (`themes.light`).
 *
 * Legacy aliases (`card`, `primaryDark`) are kept so the pre-refactor screen
 * code compiles unchanged; new code should prefer the semantic names.
 */
export const darkTheme = {
  // Surfaces
  bg: palette.neutral.bg,
  surface: palette.neutral.surface,
  surfaceRaised: palette.neutral.raised,
  /** @deprecated alias of surfaceRaised (pre-refactor name) */
  card: palette.neutral.raised,
  border: palette.neutral.border,
  borderStrong: palette.neutral.borderStrong,
  overlay: 'rgba(0, 0, 0, 0.6)',

  // Text
  text: palette.white,
  textMuted: palette.gray[400],
  textFaint: palette.gray[500],
  /** Text/icons placed on a primary/danger/success-filled background. */
  onPrimary: palette.white,

  // Brand
  primary: palette.orange[500],
  primaryPressed: palette.orange[600],
  /** @deprecated alias of primaryPressed (pre-refactor name) */
  primaryDark: palette.orange[600],
  primaryTint: palette.orange[300],

  // Status
  danger: palette.red[500],
  success: palette.green[500],
  warning: palette.amber[500],
  info: palette.blue[500],

  focusRing: palette.orange[500],

  // --- Added for the Office redesign; values here keep the legacy dark look.
  /** 'dark' | 'light' — drives the status bar and navigation theme. */
  scheme: 'dark',
  /** Card shadow colour (cards are flat in dark themes). */
  shadow: 'transparent',
  /** Icon tiles: coloured glyph on a soft tint of the same hue. */
  tileViolet: palette.tile.violet[0],
  tileVioletBg: `${palette.tile.violet[0]}2e`,
  tileGreen: palette.tile.green[0],
  tileGreenBg: `${palette.tile.green[0]}2e`,
  tileOrange: palette.tile.orange[0],
  tileOrangeBg: `${palette.tile.orange[0]}2e`,
  tileBlue: palette.tile.blue[0],
  tileBlueBg: `${palette.tile.blue[0]}2e`,
  tileRed: palette.tile.red[0],
  tileRedBg: `${palette.tile.red[0]}2e`,
  tileTeal: palette.tile.teal[0],
  tileTealBg: `${palette.tile.teal[0]}2e`,
  tileAmber: palette.tile.amber[0],
  tileAmberBg: `${palette.tile.amber[0]}2e`,
  tilePink: palette.tile.pink[0],
  tilePinkBg: `${palette.tile.pink[0]}2e`,
} as const

export type Theme = { [K in keyof typeof darkTheme]: string }

export const themes: { dark: Theme } = { dark: darkTheme }

/** Icon-tile hues available in every theme (see tile* keys). */
export type TileTone = 'violet' | 'green' | 'orange' | 'blue' | 'red' | 'teal' | 'amber' | 'pink'

/** Foreground + background colours of an icon tile in this theme. */
export function tileColors(theme: Theme, tone: TileTone): { fg: string; bg: string } {
  const key = `tile${tone[0].toUpperCase()}${tone.slice(1)}` as keyof Theme
  return { fg: theme[key], bg: theme[`${key}Bg` as keyof Theme] }
}
