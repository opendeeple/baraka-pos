import { SandboxGate } from '@baraka/mobile-shell'
import AppRoot from './src/AppRoot'

// SandboxGate is a pass-through except in the Chrome preview sandbox
// (web + EXPO_PUBLIC_SANDBOX=1), where it loads the database copy first.
export default function App() {
  return (
    <SandboxGate>
      <AppRoot />
    </SandboxGate>
  )
}
