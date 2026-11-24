import { View, type StyleProp, type ViewStyle } from 'react-native'
import { tileColors, type TileTone } from '@baraka/ui-tokens'
import { useTheme } from '../theme/ThemeProvider'
import { Icon, type IconName } from './Icon'

const SIZES = { sm: { box: 36, icon: 20, r: 10 }, md: { box: 44, icon: 24, r: 12 }, lg: { box: 52, icon: 28, r: 14 } } as const

/** A coloured glyph on a soft tint of the same hue — the redesign's icon tile. */
export function IconTile({
  icon,
  tone = 'violet',
  size = 'md',
  style,
}: {
  icon: IconName
  tone?: TileTone
  size?: keyof typeof SIZES
  style?: StyleProp<ViewStyle>
}) {
  const theme = useTheme()
  const { fg, bg } = tileColors(theme, tone)
  const s = SIZES[size]
  return (
    <View
      style={[
        { width: s.box, height: s.box, borderRadius: s.r, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' },
        style,
      ]}
    >
      <Icon name={icon} size={s.icon} color={fg} />
    </View>
  )
}
