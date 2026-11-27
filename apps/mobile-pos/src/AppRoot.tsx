import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { StatusBar } from 'expo-status-bar'
import { IconButton, SyncStatusBadge, ThemeProvider, ToastProvider, useTheme, type ThemeMode, Text } from '@baraka/mobile-ui'
import { useSyncStatus } from '@baraka/mobile-shell'
import { initI18n, loadPersistedLanguage, useTranslation } from '@baraka/mobile-i18n'
import { openDatabase } from './platform/database'
import { getServices } from './platform/services'
import { useAuthStore } from './platform/authStore'

// Starts synchronously on the default language so nothing blocks on a DB
// read — loadPersistedLanguage() below reconciles with the saved choice
// once the database is open. Mirrors desktop's client/src/i18n/index.ts.
initI18n()
import { LoginScreen } from './screens/LoginScreen'
import { OpenSessionScreen } from './screens/OpenSessionScreen'
import { RegisterScreen } from './screens/RegisterScreen'
import { PaymentScreen } from './screens/PaymentScreen'
import { CloseSessionScreen } from './screens/CloseSessionScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { SalesHistoryScreen } from './screens/SalesHistoryScreen'
import { PrinterSettingsScreen } from './screens/PrinterSettingsScreen'
import { lightTheme, nightTheme, radius, spacing, type Theme } from '@baraka/ui-tokens'
import type { RootStackParamList } from './navigation'

const Stack = createNativeStackNavigator<RootStackParamList>()

/** Device-local (not synced) light/dark choice; light is the default look. */
const THEME_SETTING = 'pos_theme_mode'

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

function HeaderSyncBadge() {
  const status = useSyncStatus()
  return (
    <View style={styles.syncWrap}>
      <SyncStatusBadge compact state={status.state} pendingCount={status.pendingCount} />
    </View>
  )
}

/** Cashier initials in a brand circle — opens Settings, like Office. */
function HeaderAvatar({ onPress }: { onPress: () => void }) {
  const theme = useTheme()
  const user = useAuthStore((s) => s.user)
  const initials = (user?.name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w[0]?.toUpperCase())
    .join('') || '•'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={user?.name ?? 'Profile'}
      onPress={onPress}
      style={[styles.avatar, { backgroundColor: theme.primary }]}
    >
      <Text style={[styles.avatarText, { color: theme.onPrimary }]} maxFontSizeMultiplier={1}>{initials}</Text>
    </Pressable>
  )
}

export default function AppRoot() {
  const { t } = useTranslation()
  const [ready, setReady] = useState(false)
  const [bootError, setBootError] = useState('')
  const { isAuthenticated, session, setSession } = useAuthStore()
  const [mode, setMode] = useState<ThemeMode>('light')
  const theme = mode === 'dark' ? nightTheme : lightTheme
  const navTheme = useMemo(() => navThemeFor(theme), [theme])

  function changeMode(next: ThemeMode) {
    setMode(next)
    try { getServices().repos.settings.set(THEME_SETTING, next) } catch { /* cosmetic */ }
  }

  useEffect(() => {
    try {
      openDatabase() // runs shared migrations on first open
      const { repos } = getServices()
      loadPersistedLanguage(repos.settings)
      if (repos.settings.get(THEME_SETTING) === 'dark') setMode('dark')
      setReady(true)
    } catch (err) {
      console.error('Database init failed', err)
      setBootError(err instanceof Error ? err.message : t('common.dbInitFailed'))
    }
  }, [])

  // Restore an open session for this terminal after login.
  useEffect(() => {
    if (!ready || !isAuthenticated) return
    const { repos } = getServices()
    const terminalId = repos.settings.get('terminal_id', 'ANDROID-1')
    setSession(repos.sessions.current(terminalId))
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
      <NavigationContainer theme={navTheme}>
        <StatusBar style={theme.scheme === 'light' ? 'dark' : 'light'} />
        {!isAuthenticated ? (
          <LoginScreen />
        ) : !session ? (
          <OpenSessionScreen />
        ) : (
          <Stack.Navigator
            screenOptions={{
              headerStyle: { backgroundColor: theme.surface },
              headerShadowVisible: false,
              headerTintColor: theme.text,
              headerTitleStyle: { fontWeight: '800', fontSize: 20 },
            }}
          >
            <Stack.Screen
              name="Register"
              component={RegisterScreen}
              options={({ navigation }) => ({
                title: 'BarakaPOS',
                headerRight: () => (
                  <View style={styles.headerActions}>
                    <HeaderSyncBadge />
                    <IconButton
                      icon="history"
                      accessibilityLabel={t('nav.sales')}
                      color={theme.primary}
                      onPress={() => navigation.navigate('SalesHistory')}
                    />
                    <IconButton
                      icon="lock"
                      accessibilityLabel={t('nav.closeRegister')}
                      color={theme.primary}
                      onPress={() => navigation.navigate('CloseSession')}
                    />
                    <HeaderAvatar onPress={() => navigation.navigate('Settings')} />
                  </View>
                ),
              })}
            />
            <Stack.Screen name="Payment" component={PaymentScreen} options={{ title: t('nav.payment') }} />
            <Stack.Screen name="CloseSession" component={CloseSessionScreen} options={{ title: t('nav.closeRegister') }} />
            <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: t('nav.settings') }} />
            <Stack.Screen name="SalesHistory" component={SalesHistoryScreen} options={{ title: t('nav.sales') }} />
            <Stack.Screen name="PrinterSettings" component={PrinterSettingsScreen} options={{ title: t('nav.printer') }} />
          </Stack.Navigator>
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
  headerActions: { flexDirection: 'row', gap: 0, alignItems: 'center', marginRight: 4 },
  syncWrap: { marginRight: 6 },
  avatar: { width: 36, height: 36, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.xs },
  avatarText: { fontSize: 13, fontWeight: '800' },
})
