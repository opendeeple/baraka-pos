import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { radius, spacing, tileColors, type, type TileTone } from '@baraka/ui-tokens'
import { useTheme } from '../theme/ThemeProvider'
import { elevation } from './basics'
import { type IconName } from './Icon'
import { IconTile } from './IconTile'
import { Sparkline } from './Sparkline'
import { Text } from './Text'

export interface KpiTileProps {
  label: string
  value: string
  /** Signed percent vs the prior period, e.g. +12.5 → "▲ 12.5%". */
  deltaPct?: number | null
  sparkline?: number[]
  /** Redesign: coloured icon tile in the corner, tone also tints the trend. */
  icon?: IconName
  tone?: TileTone
  /** 0..1 — thin bar along the bottom (e.g. today vs. the period's best day). */
  progress?: number | null
}

const SPARK_HEIGHT = 28

/**
 * Label, big value, then delta and trend line. The sparkline is sized to the
 * tile's MEASURED inner width (a fixed width used to run out of the tile).
 * With `icon` the tile takes the redesign layout: icon tile on top, trend
 * and progress bar in the tone's colour.
 */
export function KpiTile({ label, value, deltaPct, sparkline, icon, tone = 'violet', progress }: KpiTileProps) {
  const theme = useTheme()
  const [sparkWidth, setSparkWidth] = useState(0)
  const deltaColor =
    deltaPct == null || deltaPct === 0 ? theme.textFaint : deltaPct > 0 ? theme.success : theme.danger
  const hasSpark = !!sparkline && sparkline.length > 1
  const accent = icon ? tileColors(theme, tone) : null

  return (
    <View style={[styles.base, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }, elevation(theme)]}>
      {icon ? <IconTile icon={icon} tone={tone} size="md" style={styles.icon} /> : null}
      <Text style={[type.xs, styles.label, { color: theme.textMuted }]} numberOfLines={1}>
        {label.toUpperCase()}
      </Text>
      <Text
        style={[type.moneyLg, { color: theme.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {value}
      </Text>
      {deltaPct != null ? (
        <Text style={[type.xs, { color: deltaColor, fontWeight: '700' }]} numberOfLines={1}>
          {deltaPct > 0 ? '▲' : deltaPct < 0 ? '▼' : '—'} {Math.abs(deltaPct).toFixed(1)}%
        </Text>
      ) : null}
      {hasSpark ? (
        <View style={styles.spark} onLayout={(e) => setSparkWidth(Math.floor(e.nativeEvent.layout.width))}>
          {sparkWidth > 0 ? (
            <Sparkline data={sparkline!} width={sparkWidth} height={SPARK_HEIGHT} color={accent?.fg} />
          ) : null}
        </View>
      ) : null}
      {accent && progress != null ? (
        <View style={[styles.track, { backgroundColor: accent.bg }]}>
          <View style={[styles.fill, { backgroundColor: accent.fg, width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }]} />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  base: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
    overflow: 'hidden',
  },
  icon: { marginBottom: spacing.xs },
  label: { fontWeight: '700', letterSpacing: 0.5 },
  spark: { alignSelf: 'stretch', height: SPARK_HEIGHT, marginTop: spacing.xxs },
  track: { height: 4, borderRadius: radius.full, marginTop: spacing.xs, overflow: 'hidden' },
  fill: { height: 4, borderRadius: radius.full },
})
