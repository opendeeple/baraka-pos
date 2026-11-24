import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { fmtUZS } from '@baraka/app-core'
import type { ExpenseItem } from '@baraka/data'
import {
  Button,
  EmptyState,
  Input,
  ListRow,
  PinConfirmModal,
  Screen,
  Sheet,
  toast,
  useTheme,
  Text,
  Select,
  type IconName,
} from '@baraka/mobile-ui'
import { useTranslation } from '@baraka/mobile-i18n'
import { spacing, type as typeScale } from '@baraka/ui-tokens'
import { getServices } from '../platform/services'
import { useAuthStore } from '../platform/authStore'

const CATEGORIES = ['Rent', 'Utilities', 'Salaries', 'Transport', 'Supplies', 'Repairs', 'Owner', 'Other']
const CATEGORY_I18N: Record<string, string> = {
  Rent: 'expenses.categoryRent',
  Utilities: 'expenses.categoryUtilities',
  Salaries: 'expenses.categorySalaries',
  Transport: 'expenses.categoryTransport',
  Supplies: 'expenses.categorySupplies',
  Repairs: 'expenses.categoryRepairs',
  Owner: 'expenses.categoryOwner',
  Other: 'expenses.categoryOther',
}
const CATEGORY_ICON: Record<string, IconName> = {
  Rent: 'store',
  Utilities: 'refresh',
  Salaries: 'users',
  Transport: 'truck',
  Supplies: 'package',
  Repairs: 'settings',
  Owner: 'user',
  Other: 'more',
}

const PAYMENT_METHODS = ['Cash', 'Card', 'Bank Transfer', 'Mobile Money']
const PAYMENT_ICON: Record<string, IconName> = {
  Cash: 'banknote',
  Card: 'creditCard',
  'Bank Transfer': 'send',
  'Mobile Money': 'wallet',
}
const PAYMENT_I18N: Record<string, string> = {
  Cash: 'expenses.paymentCash',
  Card: 'expenses.paymentCard',
  'Bank Transfer': 'expenses.paymentBankTransfer',
  'Mobile Money': 'expenses.paymentMobileMoney',
}
const OWNER_CATEGORY = 'Owner'

function monthStart() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0]
}
function today() {
  return new Date().toISOString().split('T')[0]
}

interface FormState {
  category: string
  description: string
  amount: string
  paymentMethod: string
  reference: string
}

const EMPTY_FORM: FormState = { category: 'Supplies', description: '', amount: '', paymentMethod: 'Cash', reference: '' }

export function ExpensesScreen() {
  const theme = useTheme()
  const { t } = useTranslation()
  const { repos, engine } = getServices()
  const { user, store } = useAuthStore()
  const [expenses, setExpenses] = useState<ExpenseItem[]>([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [pendingSave, setPendingSave] = useState(false)
  const [ownerPin] = useState(() => repos.settings.get('owner_expense_pin'))

  const load = useCallback(() => {
    setExpenses(repos.expenses.list({ dateFrom: monthStart(), dateTo: today() }))
  }, [])

  useFocusEffect(load)

  const set = (k: keyof FormState, v: string) => setForm((prev) => ({ ...prev, [k]: v }))

  function saveExpense() {
    repos.expenses.create({
      storeId: store?.id ?? 1,
      sessionId: null,
      userId: user?.id ?? 1,
      expenseDate: today(),
      category: form.category,
      description: form.description.trim(),
      amount: Number(form.amount) || 0,
      paymentMethod: form.paymentMethod,
      reference: form.reference.trim() || null,
    })
    engine.flushOutbox().catch(() => {})
    setShowForm(false)
    setForm(EMPTY_FORM)
    toast.success(t('expenses.saved'))
    load()
  }

  // "Owner" expenses need the owner's PIN before the insert runs — mirrors
  // desktop's handleSaveClick; everything else saves immediately.
  function handleSaveClick() {
    if (!form.description.trim() || !form.amount) {
      toast.error(t('expenses.descriptionRequired'))
      return
    }
    if (form.category === OWNER_CATEGORY && ownerPin) {
      setPendingSave(true)
      return
    }
    saveExpense()
  }

  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0)

  return (
    <Screen padded={false} scroll>
      <View style={styles.header}>
        <View style={styles.flex1}>
          <Text style={[typeScale.sm, { color: theme.textMuted }]}>{t('expenses.thisMonth')}</Text>
          <Text style={[typeScale.lg, { color: theme.danger, fontWeight: '700' }]}>{fmtUZS(totalExpenses)}</Text>
        </View>
        <Button title={t('expenses.add')} icon="plus" size="sm" onPress={() => setShowForm(true)} />
      </View>

      <View style={styles.list}>
        {expenses.length === 0 ? (
          <EmptyState icon="receipt" title={t('expenses.noneThisMonth')} message={t('more.expensesSubtitle')} />
        ) : (
          expenses.map((e) => (
            <ListRow
              icon={CATEGORY_ICON[e.category] ?? 'receipt'}
              tone="violet"
              key={e.id}
              title={e.description || t(CATEGORY_I18N[e.category] ?? e.category)}
              subtitle={`${t(CATEGORY_I18N[e.category] ?? e.category)} · ${e.expenseDate} · ${t(PAYMENT_I18N[e.paymentMethod] ?? e.paymentMethod)}`}
              right={<Text style={[typeScale.money, { color: theme.text }]}>{fmtUZS(e.amount)}</Text>}
            />
          ))
        )}
      </View>

      <Sheet
        visible={showForm}
        onClose={() => setShowForm(false)}
        title={t('expenses.newExpense')}
        footer={
          <View style={styles.actions}>
            <Button title={t('common.cancel')} variant="secondary" onPress={() => setShowForm(false)} style={styles.flex1} />
            <Button title={t('common.save')} onPress={handleSaveClick} style={styles.flex2} />
          </View>
        }
      >
        <View style={styles.form}>
          <Select
            label={t('expenses.category')}
            value={form.category}
            onChange={(v) => set('category', v)}
            options={CATEGORIES.map((c) => ({ value: c, label: t(CATEGORY_I18N[c]), icon: CATEGORY_ICON[c] }))}
          />
          <Input label={t('common.description')} value={form.description} onChangeText={(v) => set('description', v)} />
          <Input
            label={t('expenses.amount')}
            value={form.amount}
            onChangeText={(v) => set('amount', v)}
            keyboardType="numeric"
          />
          <Select
            label={t('expenses.paidBy')}
            value={form.paymentMethod}
            onChange={(v) => set('paymentMethod', v)}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(PAYMENT_I18N[m]), icon: PAYMENT_ICON[m] }))}
          />
          <Input label={t('expenses.referenceOptional')} value={form.reference} onChangeText={(v) => set('reference', v)} />
        </View>
      </Sheet>

      <PinConfirmModal
        visible={pendingSave}
        expectedPin={ownerPin}
        title={t('expenses.ownerPinRequired')}
        onClose={() => setPendingSave(false)}
        onConfirmed={() => { setPendingSave(false); saveExpense() }}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  list: { padding: spacing.md, gap: spacing.sm, flex: 1 },
  form: { gap: spacing.sm, paddingBottom: spacing.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
})
