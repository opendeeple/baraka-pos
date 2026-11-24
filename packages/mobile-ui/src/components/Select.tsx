import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTranslation } from '@baraka/mobile-i18n'
import { opacity, radius, spacing, type } from '@baraka/ui-tokens'
import { useTheme } from '../theme/ThemeProvider'
import { Icon, type IconName } from './Icon'
import { Input } from './Input'
import { Sheet } from './Sheet'
import { Text } from './Text'

export interface SelectOption<T extends string | number | null> {
  value: T
  label: string
  icon?: IconName
  /** Small second line under the label in the picker. */
  hint?: string
}

export interface SelectProps<T extends string | number | null> {
  label?: string
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  /** Shown when no option matches `value`. */
  placeholder?: string
  /** Picker sheet title; defaults to `label`. */
  title?: string
  /** Search box in the picker — on by default once there are more than 8 options. */
  searchable?: boolean
  containerStyle?: StyleProp<ViewStyle>
  testID?: string
}

/**
 * A single field that opens a picker sheet — the replacement for rows of
 * chips that wrapped across the form (expense category, payment method,
 * product category, journal filters). Long lists get a search box.
 */
export function Select<T extends string | number | null>({
  label,
  value,
  options,
  onChange,
  placeholder,
  title,
  searchable,
  containerStyle,
  testID,
}: SelectProps<T>) {
  const theme = useTheme()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selected = options.find((o) => o.value === value)
  const withSearch = searchable ?? options.length > 8

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options
  }, [query, options])

  function pick(v: T) {
    onChange(v)
    setOpen(false)
    setQuery('')
  }

  return (
    <View style={containerStyle}>
      {label ? <Text style={[type.sm, styles.label, { color: theme.textMuted }]}>{label}</Text> : null}
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${selected?.label ?? placeholder ?? ''}` : selected?.label}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.field,
          { backgroundColor: theme.surfaceRaised, borderColor: theme.border, opacity: pressed ? opacity.pressed : 1 },
        ]}
      >
        {selected?.icon ? <Icon name={selected.icon} size={20} color={theme.primary} /> : null}
        <Text
          style={[type.md, styles.value, { color: selected ? theme.text : theme.textFaint }]}
          numberOfLines={1}
        >
          {selected?.label ?? placeholder ?? t('common.choose')}
        </Text>
        <Icon name="chevronDown" size={20} color={theme.textMuted} />
      </Pressable>

      <Sheet visible={open} onClose={() => { setOpen(false); setQuery('') }} title={title ?? label} scrollBody>
        <View style={styles.list}>
          {withSearch ? (
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder={t('common.search')}
              left={<Icon name="search" size={16} color={theme.textFaint} />}
              autoFocus
            />
          ) : null}
          {shown.map((o) => {
            const active = o.value === value
            return (
              <Pressable
                key={String(o.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => pick(o.value)}
                style={({ pressed }) => [
                  styles.option,
                  {
                    borderColor: active ? theme.primary : theme.border,
                    backgroundColor: active ? `${theme.primary}1a` : theme.surfaceRaised,
                    opacity: pressed ? opacity.pressed : 1,
                  },
                ]}
              >
                {o.icon ? <Icon name={o.icon} size={20} color={active ? theme.primary : theme.textMuted} /> : null}
                <View style={styles.optionText}>
                  <Text style={[type.md, { color: theme.text, fontWeight: active ? '700' : '500' }]} numberOfLines={2}>
                    {o.label}
                  </Text>
                  {o.hint ? <Text style={[type.xs, { color: theme.textFaint }]} numberOfLines={1}>{o.hint}</Text> : null}
                </View>
                {active ? <Icon name="check" size={20} color={theme.primary} /> : null}
              </Pressable>
            )
          })}
          {shown.length === 0 ? (
            <Text style={[type.sm, styles.empty, { color: theme.textFaint }]}>{t('common.nothingFound')}</Text>
          ) : null}
        </View>
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  label: { marginBottom: spacing.xs, fontWeight: '600' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  value: { flex: 1, minWidth: 0 },
  list: { gap: spacing.xs, paddingBottom: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 52,
  },
  optionText: { flex: 1, minWidth: 0, gap: 2, paddingVertical: spacing.sm },
  empty: { textAlign: 'center', paddingVertical: spacing.lg },
})
