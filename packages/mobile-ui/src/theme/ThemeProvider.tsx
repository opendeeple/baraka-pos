import { createContext, useContext, type ReactNode } from 'react'
import { themes, type Theme } from '@baraka/ui-tokens'

const ThemeContext = createContext<Theme>(themes.dark)

export type ThemeMode = 'light' | 'dark'

interface ThemeModeValue {
  mode: ThemeMode
  /** Null when the app has a single fixed theme (no switch offered). */
  setMode: ((mode: ThemeMode) => void) | null
}

const ThemeModeContext = createContext<ThemeModeValue>({ mode: 'dark', setMode: null })

/**
 * Every mobile-ui component reads colours through useTheme(). An app either
 * passes one fixed `theme` (POS, for now: the legacy orange dark theme), or
 * a `mode` + `onModeChange` pair (Office: light/dark switch in Settings).
 */
export function ThemeProvider({
  theme = themes.dark,
  mode,
  onModeChange,
  children,
}: {
  theme?: Theme
  mode?: ThemeMode
  onModeChange?: (mode: ThemeMode) => void
  children: ReactNode
}) {
  const modeValue: ThemeModeValue = {
    mode: mode ?? (theme.scheme === 'light' ? 'light' : 'dark'),
    setMode: onModeChange ?? null,
  }
  return (
    <ThemeModeContext.Provider value={modeValue}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </ThemeModeContext.Provider>
  )
}

export function useTheme(): Theme {
  return useContext(ThemeContext)
}

/** Current light/dark mode and, if the app allows it, a setter. */
export function useThemeMode(): ThemeModeValue {
  return useContext(ThemeModeContext)
}
