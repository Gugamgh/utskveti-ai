import { useEffect, useRef, useState } from 'react'
import { api, setPin } from '../api.js'
import Mascot from './Mascot.jsx'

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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-concrete-900 p-4">
      <div className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(closest-side,rgb(255_106_43/0.3),transparent)]" />
      <div className="pointer-events-none absolute -bottom-40 -left-24 h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(closest-side,rgb(29_92_99/0.45),transparent)]" />
      <form onSubmit={submit} className="relative grid w-full max-w-sm gap-5 rounded-[28px] bg-concrete-50 p-6 shadow-2xl sm:p-8">
        <div className="-mt-20 justify-self-center sm:-mt-24">
          <Mascot mood={error ? 'alert' : busy ? 'thinking' : 'calm'} size={120} />
        </div>
        <div className="text-center">
          <div className="display text-3xl">U-TSKVETA <span className="text-signal">AI</span></div>
          <p className="mt-1 text-sm text-concrete-500">წარმოება წყვეტის გარეშე</p>
        </div>
        <div>
          <label htmlFor="pin" className="mb-1.5 block text-sm font-medium">შეიყვანეთ PIN</label>
          <input
            ref={input}
            id="pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            className={`gauge h-14 w-full rounded-xl border-2 bg-white px-3 text-center text-3xl tracking-[0.5em] focus:outline-none ${error ? 'border-red-600' : 'border-concrete-300 focus:border-flame'}`}
            value={pin}
            onChange={(e) => setValue(e.target.value)}
          />
          {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
        <button type="submit" disabled={busy || !pin.trim()} className="min-h-12 rounded-xl bg-concrete-900 px-4 font-semibold text-white hover:bg-concrete-700 disabled:opacity-50">
          {busy ? 'მოწმდება…' : 'შესვლა'}
        </button>
        <p className="text-center text-xs text-concrete-500">PIN ინახება მხოლოდ ამ ჩანართში, სანამ მას დახურავთ.</p>
      </form>
    </div>
  )
}
