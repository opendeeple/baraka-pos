import { Linking, Share } from 'react-native'

/*
 * Phone-native ways to message a customer, needing neither the Telegram bot
 * nor an SMS gateway:
 * - SMS: opens the phone's own SMS app with the number and text filled in;
 *   the user taps Send, and it goes from their own SIM. No Android SMS
 *   permission is involved (that policy is what blocked silent sending).
 * - Share: the system share sheet — WhatsApp, Telegram, anything installed.
 */

/** Digits and a leading + only — what an sms: URI wants. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  const digits = trimmed.replace(/[^\d]/g, '')
  if (digits.length < 7) return null
  return trimmed.startsWith('+') ? `+${digits}` : digits
}

/** Opens the SMS app prefilled. Resolves false if no SMS app can open it. */
export async function openSmsComposer(phone: string, body: string): Promise<boolean> {
  const url = `sms:${phone}?body=${encodeURIComponent(body)}`
  try {
    await Linking.openURL(url)
    return true
  } catch {
    return false
  }
}

/** System share sheet. Resolves true unless the user dismissed it. */
export async function shareText(body: string): Promise<boolean> {
  try {
    const result = await Share.share({ message: body })
    return result.action !== Share.dismissedAction
  } catch {
    return false
  }
}
