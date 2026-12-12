import { useEffect, useRef, useState } from 'react'
import { api, setPin } from '../api.js'

// Shown when the backend answers 401 (WEB_PIN is set). The PIN lives in sessionStorage for this tab only.
export default function PinScreen({ onUnlocked }) {
  const [pin, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const input = useRef(null)

  useEffect(() => { input.current?.focus() }, [])

  const submit = async (e) => {
    e.preventDefault()
    if (!pin.trim()) return
    setBusy(true)
    setError(null)
    setPin(pin.trim())
    try {
      await api.companies() // any protected call: 401 means wrong PIN
      onUnlocked()
    } catch (e2) {
      setError(e2.status === 401 ? 'PIN არასწორია. სცადეთ ხელახლა.' : `ბექენდთან კავშირი ვერ დამყარდა: ${e2.message}`)
      setValue('')
      input.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="grid w-full max-w-xs gap-4 rounded border border-concrete-300 bg-white p-6 shadow-sm">
        <div className="text-lg font-bold">
          U-TSKVETA <span className="text-signal">AI</span>
        </div>
        <div>
          <label htmlFor="pin" className="mb-1 block text-sm font-medium">შეიყვანეთ PIN</label>
          <input
            ref={input}
            id="pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            className={`num w-full rounded border px-3 py-2.5 text-center text-xl tracking-[0.4em] ${error ? 'border-red-600' : 'border-concrete-300'}`}
            value={pin}
            onChange={(e) => setValue(e.target.value)}
          />
          {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
        <button type="submit" disabled={busy || !pin.trim()} className="rounded bg-concrete-900 px-4 py-2.5 font-medium text-white disabled:opacity-50">
          {busy ? 'მოწმდება…' : 'შესვლა'}
        </button>
        <p className="text-xs text-concrete-500">PIN ინახება მხოლოდ ამ ჩანართში, სანამ მას დახურავთ.</p>
      </form>
    </div>
  )
}
