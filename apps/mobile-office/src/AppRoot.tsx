import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { NavigationContainer, DarkTheme, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native'
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { StatusBar } from 'expo-status-bar'
import { PULL_TABLE_ORDER } from '@baraka/sync-engine'
import {
  Icon,
  IconButton,
  SyncStatusBadge,
  ThemeProvider,
  ToastProvider,
  useTheme,
  type IconName,
  type ThemeMode,
  Text,
} from '@baraka/mobile-ui'
import { useSyncStatus } from '@baraka/mobile-shell'
import { initI18n, loadPersistedLanguage, useTranslation } from '@baraka/mobile-i18n'
import { lightTheme, nightTheme, spacing, radius, type Theme } from '@baraka/ui-tokens'
import { openDatabase } from './platform/database'
import { getServices } from './platform/services'
import { useAuthStore } from './platform/authStore'

// Starts synchronously on the default language so nothing blocks on a DB
// read — loadPersistedLanguage() below reconciles with the saved choice
// once the database is open. Mirrors desktop's client/src/i18n/index.ts.
initI18n()
import { LoginScreen } from './screens/LoginScreen'
import { DashboardScreen } from './screens/DashboardScreen'
import { ProductsScreen } from './screens/ProductsScreen'
import { CustomersScreen } from './screens/CustomersScreen'
import { SalesScreen } from './screens/SalesScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { ExpensesScreen } from './screens/ExpensesScreen'
import { WarehouseScreen } from './screens/WarehouseScreen'
import { PurchasesScreen } from './screens/PurchasesScreen'
import { CategoriesScreen } from './screens/CategoriesScreen'
import { SuppliersScreen } from './screens/SuppliersScreen'
import { CreditorsScreen } from './screens/CreditorsScreen'
import { EmployeesScreen } from './screens/EmployeesScreen'
import { JournalScreen } from './screens/JournalScreen'
import { ReportsScreen } from './screens/ReportsScreen'
import { SideMenu } from './components/SideMenu'
import type { RootStackParamList } from './navigation'

const Tab = createBottomTabNavigator()
const RootStack = createNativeStackNavigator<RootStackParamList>()
// Imperative nav ref: lets SideMenu (rendered outside any navigator, so it
// stays on top of everything) push a screen without needing to be inside
// the stack it's navigating.
const navigationRef = createNavigationContainerRef<RootStackParamList>()

/** Device-local (not synced) light/dark choice; light is the default look. */
const THEME_SETTING = 'office_theme_mode'

function navThemeFor(theme: Theme) {
  const base = theme.scheme === 'light' ? DefaultTheme : DarkTheme
  return {
    ...base,
    colors: {
      ...base.colors,
      background: theme.bg,
      card: theme.surface,
      border: theme.border,
      primary: theme.primary,
      text: theme.text,
    },
  }
}

function HeaderRight({ onAvatar }: { onAvatar?: () => void }) {
  const theme = useTheme()
  const status = useSyncStatus()
  const user = useAuthStore((s) => s.user)
  const initials = (user?.name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w[0]?.toUpperCase())
    .join('') || '•'
  return (
    <View style={styles.headerRight}>
      <SyncStatusBadge compact state={status.state} pendingCount={status.pendingCount} />
      {onAvatar ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={user?.name ?? 'Profile'}
          onPress={onAvatar}
          style={[styles.avatar, { backgroundColor: theme.primary }]}
        >
          <Text style={[styles.avatarText, { color: theme.onPrimary }]} maxFontSizeMultiplier={1}>{initials}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const TAB_ICONS: Record<string, IconName> = {
  Dashboard: 'dashboard',
  Products: 'package',
  Customers: 'users',
  Sales: 'sales',
  Settings: 'settings',
}

const TAB_TITLES: Record<string, string> = {
  Dashboard: 'nav.dashboard',
  Products: 'nav.products',
  Customers: 'nav.customers',
  Sales: 'nav.sales',
  Settings: 'nav.settings',
}

const TAB_LABELS: Record<string, string> = {
  Dashboard: 'nav.dashboardTab',
  Products: 'nav.productsTab',
  Customers: 'nav.customers',
  Sales: 'nav.sales',
  Settings: 'nav.settings',
}

/** Bottom bar of the redesign: active tab in the brand colour, underlined. */
function OfficeTabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  return (
    <View
      style={[
        styles.tabBar,
        { backgroundColor: theme.surface, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, spacing.xs) },
      ]}
    >
      {state.routes.map((route, index) => {
        const focused = state.index === index
        const color = focused ? theme.primary : theme.textMuted
        const label = t(TAB_LABELS[route.name] ?? route.name)
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name)
            }}
            style={styles.tabItem}
          >
            <Icon name={TAB_ICONS[route.name] ?? 'none'} size={24} color={color} />
            <Text
              style={[styles.tabLabel, { color, fontWeight: focused ? '700' : '500' }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1}
            >
              {label}
            </Text>
            <View style={[styles.tabIndicator, { backgroundColor: focused ? theme.primary : 'transparent' }]} />
          </Pressable>
        )
      })}
    </View>
  )
}

// The 5 primary destinations. Every other screen (Expenses, Warehouse, ...)
// is a RootStack sibling reached via the hamburger button's SideMenu, not a
// tab — see navigation.ts.
function MainTabs({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { t } = useTranslation()
  const theme = useTheme()
  return (
    <Tab.Navigator
      tabBar={(props) => <OfficeTabBar {...props} />}
      screenOptions={({ route, navigation }) => ({
        title: TAB_TITLES[route.name] ? t(TAB_TITLES[route.name]) : route.name,
        headerStyle: { backgroundColor: theme.surface },
        headerShadowVisible: false,
        headerTintColor: theme.text,
        headerTitleStyle: { fontWeight: '800', fontSize: 20 },
        headerLeft: () => (
          <IconButton
            icon="menu"
            accessibilityLabel={t('nav.moreMenu')}
            onPress={onOpenMenu}
            style={styles.menuButton}
          />
        ),
        headerRight: () => <HeaderRight onAvatar={() => navigation.navigate('Settings')} />,
        headerTitleAlign: 'left',
        headerTitleContainerStyle: styles.headerTitleContainer,
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} />
      <Tab.Screen name="Products" component={ProductsScreen} />
      <Tab.Screen name="Customers" component={CustomersScreen} />
      <Tab.Screen name="Sales" component={SalesScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  )
}

export default function AppRoot() {
  const { t } = useTranslation()
  const [ready, setReady] = useState(false)
  const [bootError, setBootError] = useState('')
  const [sideMenuOpen, setSideMenuOpen] = useState(false)
  const [mode, setMode] = useState<ThemeMode>('light')
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const theme = mode === 'dark' ? nightTheme : lightTheme
  const navTheme = useMemo(() => navThemeFor(theme), [theme])

  useEffect(() => {
    try {
      openDatabase()
      const { repos } = getServices()
      loadPersistedLanguage(repos.settings)
      if (repos.settings.get(THEME_SETTING) === 'dark') setMode('dark')
      setReady(true)
    } catch (err) {
      console.error('Database init failed', err)
      setBootError(err instanceof Error ? err.message : t('common.dbInitFailed'))
    }
  }, [])

  function changeMode(next: ThemeMode) {
    setMode(next)
    try { getServices().repos.settings.set(THEME_SETTING, next) } catch { /* cosmetic */ }
  }

  // Background sync on sign-in (and app relaunch): pull everything, flush the
  // outbox, and keep flushing periodically — screens then read fresh local data.
  useEffect(() => {
    if (!ready || !isAuthenticated) return
    const { engine } = getServices()
    Promise.resolve().then(async () => {
      try {
        for (const table of PULL_TABLE_ORDER) await engine.pullTableV2(table)
        await engine.flushOutbox()
      } catch { /* offline — local data is authoritative */ }
    })
    const flushInterval = setInterval(() => {
      getServices().engine.flushOutbox().catch(() => {})
    }, 60_000)
    return () => clearInterval(flushInterval)
  }, [ready, isAuthenticated])

  let body
  if (bootError) {
    body = (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <Text style={{ color: theme.danger, textAlign: 'center' }}>{bootError}</Text>
      </View>
    )
  } else if (!ready) {
    body = (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator color={theme.primary} size="large" />
      </View>
    )
  } else {
    body = (
      <NavigationContainer theme={navTheme} ref={navigationRef}>
        <StatusBar style={theme.scheme === 'light' ? 'dark' : 'light'} />
        {!isAuthenticated ? (
          <LoginScreen />
        ) : (
          <>
            <RootStack.Navigator
              screenOptions={{
                headerStyle: { backgroundColor: theme.surface },
                headerShadowVisible: false,
                headerTintColor: theme.text,
                headerTitleStyle: { fontWeight: '800', fontSize: 20 },
                headerRight: () => <HeaderRight />,
              }}
            >
              <RootStack.Screen name="Tabs" options={{ headerShown: false }}>
                {() => <MainTabs onOpenMenu={() => setSideMenuOpen(true)} />}
              </RootStack.Screen>
              <RootStack.Screen name="Expenses" component={ExpensesScreen} options={{ title: t('nav.expenses') }} />
              <RootStack.Screen name="Warehouse" component={WarehouseScreen} options={{ title: t('nav.warehouse') }} />
              <RootStack.Screen name="Purchases" component={PurchasesScreen} options={{ title: t('nav.purchases') }} />
              <RootStack.Screen name="Categories" component={CategoriesScreen} options={{ title: t('nav.categories') }} />
              <RootStack.Screen name="Suppliers" component={SuppliersScreen} options={{ title: t('nav.suppliers') }} />
              <RootStack.Screen name="Creditors" component={CreditorsScreen} options={{ title: t('nav.creditors') }} />
              <RootStack.Screen name="Employees" component={EmployeesScreen} options={{ title: t('nav.employees') }} />
              <RootStack.Screen name="Journal" component={JournalScreen} options={{ title: t('nav.journal') }} />
              <RootStack.Screen name="Reports" component={ReportsScreen} options={{ title: t('nav.reports') }} />
            </RootStack.Navigator>
            <SideMenu
              visible={sideMenuOpen}
              onClose={() => setSideMenuOpen(false)}
              onNavigate={(screen) => {
                setSideMenuOpen(false)
                navigationRef.current?.navigate(screen)
              }}
            />
          </>
        )}
      </NavigationContainer>
    )
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider theme={theme} mode={mode} onModeChange={changeMode}>
        <ToastProvider>{body}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  menuButton: { marginLeft: 4 },
  headerRight: { marginRight: 12, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerTitleContainer: { flexShrink: 1, maxWidth: '62%' },
  avatar: { width: 36, height: 36, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 13, fontWeight: '800' },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: spacing.xs },
  tabItem: { flex: 1, alignItems: 'center', gap: 2, paddingTop: spacing.xs, minHeight: 52 },
  tabLabel: { fontSize: 11 },
  tabIndicator: { width: 28, height: 3, borderRadius: radius.full, marginTop: 3 },
})
