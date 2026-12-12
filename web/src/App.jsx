import { useEffect, useState } from 'react'
import { api, getPin, PIN_REQUIRED, setPin } from './api.js'
import PinScreen from './components/PinScreen.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Records from './pages/Records.jsx'
import NewRecord from './pages/NewRecord.jsx'
import Orders from './pages/Orders.jsx'
import Import from './pages/Import.jsx'
import Approvals from './pages/Approvals.jsx'
import Onboarding from './pages/Onboarding.jsx'
import Ask from './pages/Ask.jsx'

const TABS = [
  { id: 'dashboard', label: 'მიმოხილვა', Page: Dashboard },
  { id: 'new-record', label: 'ახალი ჩანაწერი', Page: NewRecord },
  { id: 'records', label: 'ჩანაწერები', Page: Records },
  { id: 'orders', label: 'შეკვეთები', Page: Orders },
  { id: 'approvals', label: 'დამტკიცებები', Page: Approvals },
  { id: 'import', label: 'იმპორტი', Page: Import },
  { id: 'ask', label: 'კითხვა', Page: Ask },
  { id: 'onboarding', label: 'ახალი ქარხანა', Page: Onboarding },
]

export default function App() {
  const [companies, setCompanies] = useState([])
  const [cid, setCid] = useState(null)
  const [tab, setTab] = useState('dashboard')
  const [error, setError] = useState(null)
  const [needPin, setNeedPin] = useState(false)
  const [session, setSession] = useState(0) // bumped after unlocking → pages remount and reload

  const loadCompanies = (select) =>
    api.companies()
      .then((list) => {
        setCompanies(list)
        setCid((cur) => select ?? cur ?? list[0]?.id ?? null)
      })
      .catch((e) => { if (e.status !== 401) setError(`ბექენდთან კავშირი ვერ დამყარდა: ${e.message}`) })

  useEffect(() => { loadCompanies() }, [])

  useEffect(() => {
    const onPin = () => setNeedPin(true)
    window.addEventListener(PIN_REQUIRED, onPin)
    return () => window.removeEventListener(PIN_REQUIRED, onPin)
  }, [])

  if (needPin) {
    return (
      <PinScreen
        onUnlocked={() => {
          setNeedPin(false)
          setError(null)
          setSession((n) => n + 1)
          loadCompanies()
        }}
      />
    )
  }

  const { Page } = TABS.find((t) => t.id === tab)

  return (
    <div className="min-h-screen">
      <header className="border-b border-concrete-300 bg-concrete-50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <div className="text-lg font-bold">
            U-TSKVETA <span className="text-signal">AI</span>
          </div>
          <nav className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`rounded px-3 py-1.5 text-sm ${tab === t.id ? 'bg-concrete-900 text-white' : 'hover:bg-concrete-100'}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <select
            id="company"
            className="ml-auto rounded border border-concrete-300 bg-white px-2 py-1.5 text-sm"
            value={cid ?? ''}
            onChange={(e) => setCid(e.target.value)}
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          {getPin() && (
            <button
              onClick={() => { setPin(''); setNeedPin(true) }}
              className="rounded px-2 py-1.5 text-sm text-concrete-500 hover:bg-concrete-100"
            >
              გასვლა
            </button>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        {error && <p className="mb-4 rounded bg-red-100 p-3 text-red-800">{error}</p>}
        {(cid || tab === 'onboarding') && (
          <Page key={`${cid}-${session}`} cid={cid} go={setTab} onCompanySaved={(id) => { loadCompanies(id); setTab('dashboard') }} />
        )}
      </main>
    </div>
  )
}
