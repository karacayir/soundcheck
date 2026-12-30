import { useState } from 'react'
import { Field, Input, Problem } from '@/design/form'
import { Button } from '@/design/primitives'
import { explain, PHONE_SIGN_IN } from '@/lib/backend'
import { enterCode, sendCode, type Contact } from './account'
import { CODE_LENGTH, CodeInput } from './CodeInput'

/**
 * Sign-in with a code rather than a link: a link opens in the browser, which on
 * an iPhone is a different place from the installed app.
 */
export function SignIn({ mayJoin = false }: { /** Somebody new gets an account: see `sendCode`. */ mayJoin?: boolean }) {
  const [typed, setTyped] = useState('')
  const [contact, setContact] = useState<Contact | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setProblem('')
    try {
      await action()
      return true
    } catch (error) {
      setProblem(explain(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  const type = async (digits: string) => {
    setCode(digits)
    setProblem('')
    // The last digit is as good as a button press.
    if (!contact || busy || digits.length < CODE_LENGTH) return
    if (!(await run(() => enterCode(contact, digits)))) setCode('')
  }

  if (contact) {
    return (
      <div className="flex max-w-sm flex-col items-start gap-4">
        <CodeInput
          label={`Code sent to ${'email' in contact ? contact.email : contact.phone}`}
          value={code}
          onChange={(digits) => void type(digits)}
          disabled={busy}
          wrong={Boolean(problem)}
        />
        <Problem>{problem}</Problem>
        <div className="flex gap-2">
          <Button disabled={busy} onClick={() => void run(() => sendCode(contact, mayJoin))}>
            Send a new code
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              setContact(null)
              setCode('')
              setProblem('')
            }}
          >
            Use another address
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form
      className="flex max-w-sm flex-col items-start gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void run(async () => {
          const value = typed.trim()
          const next: Contact = value.includes('@')
            ? { email: value.toLowerCase() }
            : { phone: value.replace(/[^\d+]/g, '') }
          await sendCode(next, mayJoin)
          setContact(next)
        })
      }}
    >
      <Field
        label={PHONE_SIGN_IN ? 'Email, or phone with country code' : 'Email'}
        hint="We send you a code. There is no password."
        className="w-full"
      >
        <Input
          required
          type={PHONE_SIGN_IN ? 'text' : 'email'}
          autoComplete={PHONE_SIGN_IN ? 'username' : 'email'}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </Field>
      <Problem>{problem}</Problem>
      <Button type="submit" variant="solid" size="lg" disabled={busy || !typed.trim()}>
        Send code
      </Button>
    </form>
  )
}
