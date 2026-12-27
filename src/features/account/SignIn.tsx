import { useState, type FormEvent } from 'react'
import { Field, Input, Problem } from '@/design/form'
import { Button } from '@/design/primitives'
import { explain, PHONE_SIGN_IN } from '@/lib/backend'
import { enterCode, sendCode, type Contact } from './account'

/**
 * Sign-in with a code rather than a link: a link opens in the browser, which on
 * an iPhone is a different place from the installed app.
 */
export function SignIn() {
  const [typed, setTyped] = useState('')
  const [contact, setContact] = useState<Contact | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const run = async (event: FormEvent, action: () => Promise<void>) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      await action()
    } catch (error) {
      setProblem(explain(error))
    } finally {
      setBusy(false)
    }
  }

  if (contact) {
    return (
      <form
        className="flex max-w-sm flex-col items-start gap-4"
        onSubmit={(e) => void run(e, () => enterCode(contact, code.trim()))}
      >
        <Field label={`Code sent to ${'email' in contact ? contact.email : contact.phone}`} className="w-full">
          <Input
            autoFocus
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="sc-num text-[20px]"
          />
        </Field>
        <Problem>{problem}</Problem>
        <div className="flex gap-2">
          <Button type="submit" variant="solid" disabled={busy || !code.trim()}>
            Sign in
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              setContact(null)
              setCode('')
              setProblem('')
            }}
          >
            Start again
          </Button>
        </div>
      </form>
    )
  }

  return (
    <form
      className="flex max-w-sm flex-col items-start gap-4"
      onSubmit={(e) =>
        void run(e, async () => {
          const value = typed.trim()
          const next: Contact = value.includes('@')
            ? { email: value.toLowerCase() }
            : { phone: value.replace(/[^\d+]/g, '') }
          await sendCode(next)
          setContact(next)
        })
      }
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
      <Button type="submit" variant="solid" disabled={busy || !typed.trim()}>
        Send code
      </Button>
    </form>
  )
}
