import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { fmtUZS } from '@baraka/app-core'
import { PULL_TABLE_ORDER } from '@baraka/sync-engine'
import { useSyncSocket } from '@baraka/mobile-shell'
import { Badge, Card, Icon, IconTile, KpiTile, Row, SectionHeader, useTheme, Text } from '@baraka/mobile-ui'
import { useTranslation } from '@baraka/mobile-i18n'
import { radius, spacing, type as typeScale } from '@baraka/ui-tokens'
import { getServices } from '../platform/services'

function today() {
  return new Date().toISOString().split('T')[0]
}
function daysAgo(n: number) {
  return new Date(Date.now() - n * 86400_000).toISOString().split('T')[0]
}

const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']

/** "24 noyabr, 2026" — Intl has no Uzbek month names on Hermes/Chrome. */
function formatToday(lang: string): string {
  const d = new Date()
  if (lang === 'uz') return `${d.getDate()} ${UZ_MONTHS[d.getMonth()]}, ${d.getFullYear()}`
  return d.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function pctDelta(current: number, previous: number): number | null {
  if (!previous) return null
  return ((current - previous) / previous) * 100
}

const PAY_I18N: Record<string, string> = {
  Cash: 'payment.methodCash',
  Card: 'payment.methodCard',
  Click: 'payment.methodClick',
  Debt: 'payment.methodDebt',
}

export function DashboardScreen() {
  const theme = useTheme()
  const { t, i18n } = useTranslation()
  const navigation = useNavigation()
  const { repos, engine } = getServices()
  const [refreshing, setRefreshing] = useState(false)
  const [summary, setSummary] = useState(() => repos.reports.dailySummary(today()))
  const [series, setSeries] = useState(() => repos.reports.revenueSeries(daysAgo(13), today()))
  const [top, setTop] = useState(() => repos.reports.topProducts(daysAgo(7), today()))
  const [low, setLow] = useState(() => repos.reports.lowStock(10))

  const load = useCallback(() => {
    setSummary(repos.reports.dailySummary(today()))
    setSeries(repos.reports.revenueSeries(daysAgo(13), today()))
    setTop(repos.reports.topProducts(daysAgo(7), today()))
    setLow(repos.reports.lowStock(10))
  }, [])

  useFocusEffect(load)

  // Dashboard is the office's main screen and can stay open for a while —
  // without this, a sale rung up elsewhere or a warehouse adjustment only
  // reached it on the next tab focus or pull-to-refresh. Mirrors mobile-pos
  // RegisterScreen's same fix for the register.
  useSyncSocket(() => load())

  async function refresh() {
    setRefreshing(true)
    try {
      await engine.flushOutbox()
      for (const table of PULL_TABLE_ORDER) await engine.pullTableV2(table)
    } catch { /* offline — local data is still shown */ }
    load()
    setRefreshing(false)
  }

  const revenueSpark = series.map((d) => d.revenue)
  const salesSpark = series.map((d) => d.salesCount)
  const yesterday = series[series.length - 2]
  // Progress bars: today against the best day of the last two weeks.
  const bestRevenue = Math.max(0, ...revenueSpark)
  const bestSales = Math.max(0, ...salesSpark)
  const avgSale = summary.salesCount ? summary.grossSales / summary.salesCount : 0
  const dateLabel = formatToday(i18n.language)

  return (
    <ScrollView
      style={{ backgroundColor: theme.bg }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
    >
      <SectionHeader
        title={t('dashboard.today')}
        icon="calendar"
        right={
          <View style={[styles.dateChip, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Icon name="calendar" size={14} color={theme.textMuted} />
            <Text style={[typeScale.xs, { color: theme.textMuted, fontWeight: '600' }]} numberOfLines={1}>{dateLabel}</Text>
          </View>
        }
      />
      <View style={styles.tiles}>
        <KpiTile
          icon="cart"
          tone="violet"
          label={t('dashboard.sales')}
          value={String(summary.salesCount)}
          deltaPct={pctDelta(summary.salesCount, yesterday?.salesCount ?? 0)}
          sparkline={salesSpark}
          progress={bestSales ? summary.salesCount / bestSales : 0}
        />
        <KpiTile
          icon="coins"
          tone="green"
          label={t('dashboard.revenue')}
          value={fmtUZS(summary.grossSales)}
          deltaPct={pctDelta(summary.grossSales, yesterday?.revenue ?? 0)}
          sparkline={revenueSpark}
          progress={bestRevenue ? summary.grossSales / bestRevenue : 0}
        />
      </View>
      <View style={[styles.tiles, styles.tilesGap]}>
        <KpiTile icon="percent" tone="orange" label={t('dashboard.discounts')} value={fmtUZS(summary.discounts)} />
        <KpiTile icon="history" tone="blue" label={t('dashboard.avgSale')} value={summary.salesCount ? fmtUZS(avgSale) : '—'} />
      </View>

      <SectionHeader title={t('dashboard.byPaymentMethod')} icon="creditCard" tone="violet" />
      <Card>
        {summary.byMethod.length === 0 ? (
          <View style={styles.emptyLine}>
            <Icon name="search" size={16} color={theme.textFaint} />
            <Text style={[typeScale.sm, { color: theme.textFaint }]}>{t('dashboard.noSalesToday')}</Text>
          </View>
        ) : (
          summary.byMethod.map((m) => (
            <Row
              key={m.paymentMethod}
              label={PAY_I18N[m.paymentMethod] ? t(PAY_I18N[m.paymentMethod]) : m.paymentMethod}
              value={fmtUZS(m.total)}
            />
          ))
        )}
      </Card>

      <SectionHeader title={t('dashboard.topProducts')} icon="users" tone="violet" />
      {top.length === 0 ? (
        <Card>
          <View style={styles.emptyBlock}>
            <IconTile icon="cart" tone="violet" size="lg" />
            <Text style={[typeScale.md, { color: theme.text, fontWeight: '700', textAlign: 'center' }]}>{t('dashboard.noSalesWeek')}</Text>
          </View>
        </Card>
      ) : (
        <Card>
          {top.map((p, i) => (
            <View key={p.productId} style={styles.topRow}>
              <View style={[styles.rank, { backgroundColor: `${theme.primary}1f` }]}>
                <Text style={[typeScale.xs, { color: theme.primary, fontWeight: '800' }]}>{i + 1}</Text>
              </View>
              <View style={styles.topLeft}>
                <Text style={[typeScale.md, { color: theme.text, fontWeight: '600' }]} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={[typeScale.xs, { color: theme.textFaint }]} numberOfLines={1}>{t('dashboard.sold', { count: p.quantity })}</Text>
              </View>
              <Text style={[typeScale.money, styles.topValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
                {fmtUZS(p.revenue)}
              </Text>
            </View>
          ))}
        </Card>
      )}

      <SectionHeader title={t('dashboard.lowStock')} icon="star" tone="violet" />
      <Card>
        {low.length === 0 ? (
          <View style={styles.stockedUp}>
            <Badge label={t('dashboard.allStockedUp')} tone="success" />
          </View>
        ) : (
          low.map((p) => (
            <View key={p.productId} style={styles.topRow}>
              <IconTile icon="package" tone={p.stock <= 0 ? 'red' : 'amber'} size="sm" />
              <Text style={[typeScale.md, styles.topLeft, { color: theme.text, fontWeight: '600' }]} numberOfLines={1}>
                {p.name}
              </Text>
              <Badge label={t('dashboard.left', { count: p.stock })} tone={p.stock <= 0 ? 'danger' : 'warning'} />
            </View>
          ))
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('Products' as never)}
          style={({ pressed }) => [styles.allLink, { backgroundColor: `${theme.primary}1f`, opacity: pressed ? 0.8 : 1 }]}
        >
          <Icon name="package" size={20} color={theme.primary} />
          <Text style={[typeScale.sm, { color: theme.primary, fontWeight: '700', flex: 1 }]}>{t('dashboard.allProducts')}</Text>
          <Icon name="chevronRight" size={20} color={theme.primary} />
        </Pressable>
      </Card>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.x4l, maxWidth: 720, width: '100%', alignSelf: 'center' },
  tiles: { flexDirection: 'row', gap: spacing.md },
  tilesGap: { marginTop: spacing.md },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs + 1,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  topLeft: { flex: 1, minWidth: 0 },
  topValue: { flexShrink: 0, maxWidth: '50%' },
  rank: { width: 26, height: 26, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  stockedUp: { alignItems: 'flex-start' },
  emptyLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  emptyBlock: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },
  allLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginTop: spacing.xs,
  },
})
