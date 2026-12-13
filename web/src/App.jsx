import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { api, getPin, gel, PIN_REQUIRED, setPin } from './api.js'
import Icon from './components/Icon.jsx'
import Mascot, { MascotOutfit, MOODS, outfitFor } from './components/Mascot.jsx'
import Toasts from './components/Toasts.jsx'
import PinScreen from './components/PinScreen.jsx'
import useFactoryPulse from './useFactoryPulse.js'
import Dashboard from './pages/Dashboard.jsx'
import Records from './pages/Records.jsx'
import NewRecord from './pages/NewRecord.jsx'
import Orders from './pages/Orders.jsx'
import Import from './pages/Import.jsx'
import Approvals from './pages/Approvals.jsx'
import Onboarding from './pages/Onboarding.jsx'
import Ask from './pages/Ask.jsx'

const TABS = [
  { id: 'dashboard', label: 'მიმოხილვა', icon: 'dashboard', Page: Dashboard, main: true },
  { id: 'new-record', label: 'ახალი ჩანაწერი', short: 'ჩანაწერი', icon: 'plus', Page: NewRecord, main: true },
  { id: 'records', label: 'ჩანაწერები', icon: 'records', Page: Records },
  { id: 'orders', label: 'შეკვეთები', icon: 'orders', Page: Orders, main: true },
  { id: 'approvals', label: 'დამტკიცებები', short: 'დამტკ.', icon: 'approvals', Page: Approvals, main: true },
  { id: 'import', label: 'იმპორტი', icon: 'import', Page: Import },
  { id: 'ask', label: 'კითხვა', icon: 'ask', Page: Ask },
  { id: 'onboarding', label: 'ახალი ქარხანა', icon: 'factory', Page: Onboarding },
]

function Brand({ small }) {
  return (
    <div className={`display text-white ${small ? 'text-lg' : 'text-xl'}`}>
      უწყვეტი <span className="text-flame">AI</span>
    </div>
  )
}

// A count that went up rings once (a new purchase request waits); no ring on first paint or when it drops.
function Badge({ n, tone = 'flame' }) {
  const reduce = useReducedMotion()
  const prev = useRef(n)
  const [ring, setRing] = useState(0)
  useEffect(() => {
    if (n > (prev.current ?? 0)) setRing((r) => r + 1)
    prev.current = n
  }, [n])
  if (!n) return null
  const bg = tone === 'flame' ? 'bg-flame' : 'bg-red-500'
  return (
    <span className="relative grid">
      {ring > 0 && !reduce && (
        <motion.span
          key={`ring-${ring}`}
          className={`absolute inset-0 rounded-full ${bg}`}
          initial={{ scale: 1, opacity: 0.7 }}
          animate={{ scale: 2.6, opacity: 0 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          aria-hidden="true"
        />
      )}
      <motion.span
        key={`n-${n}`}
        initial={reduce ? false : { scale: 0.4 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 500, damping: 18 }}
        className={`num relative grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold leading-none ${bg} ${tone === 'flame' ? 'text-concrete-900' : 'text-white'}`}
      >
        {n}
      </motion.span>
    </span>
  )
}

function useBadges(pulse) {
  return { approvals: pulse.pending, orders: pulse.late }
}

function Sidebar({ tab, setTab, pulse, companies, cid, setCid, onLogout }) {
  const badges = useBadges(pulse)
  const mood = MOODS[pulse.mood]
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-concrete-900 text-concrete-300 lg:flex">
      <div className="px-5 pt-5">
        <Brand />
        <p className="mt-1 text-xs text-concrete-500">წარმოება წყვეტის გარეშე</p>
      </div>

      {/* the mascot lives in a small "control booth" */}
      <div className="mx-4 mt-5 rounded-2xl bg-[#241c17] p-3 ring-1 ring-white/5">
        <div className="flex items-end gap-3">
          <Mascot mood={pulse.mood} size={64} nudge={pulse.nudge} />
          <div className="min-w-0 pb-1">
            <p className="text-[11px] text-concrete-500">ბეტონა</p>
            <AnimatePresence mode="wait">
              <motion.p
                key={pulse.status ?? pulse.mood}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="text-sm font-semibold leading-snug text-white"
              >
                {pulse.status ?? mood.label}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
        {pulse.ready && (
          <div className="mt-3 flex items-baseline justify-between border-t border-white/5 pt-2.5">
            <span className="text-xs text-concrete-500">დღის ზარალი</span>
            <span className={`gauge text-xl ${pulse.loss > 0 ? 'text-flame' : 'text-teal-soft'}`}>{gel(pulse.loss)}</span>
          </div>
        )}
      </div>

      <nav className="mt-5 grid gap-0.5 px-3">
        {TABS.map((t) => {
          const on = tab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`relative flex h-11 items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors ${on ? 'text-white' : 'hover:bg-white/5 hover:text-white'}`}
            >
              {on && (
                <motion.span
                  layoutId="nav-pill"
                  className="absolute inset-0 rounded-xl bg-white/10 ring-1 ring-white/10"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              {on && <motion.span layoutId="nav-bar" className="absolute left-0 top-2.5 h-6 w-1 rounded-r bg-flame" />}
              <Icon name={t.icon} className={`relative ${on ? 'text-flame' : ''}`} />
              <span className="relative flex-1 truncate">{t.label}</span>
              <span className="relative"><Badge n={badges[t.id]} tone={t.id === 'orders' ? 'red' : 'flame'} /></span>
            </button>
          )
        })}
      </nav>

      <div className="mt-auto grid gap-2 p-4">
        <label htmlFor="company" className="text-[11px] text-concrete-500">ქარხანა</label>
        <select
          id="company"
          className="h-11 rounded-xl border-0 bg-white/5 px-3 text-sm text-white ring-1 ring-white/10 [&>option]:text-concrete-900"
          value={cid ?? ''}
          onChange={(e) => setCid(e.target.value)}
        >
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {getPin() && (
          <button onClick={onLogout} className="flex h-10 items-center gap-2 rounded-xl px-3 text-sm text-concrete-500 hover:bg-white/5 hover:text-white">
            <Icon name="logout" size={18} /> გასვლა
          </button>
        )}
      </div>
    </aside>
  )
}

function MobileTop({ pulse, companies, cid, setCid, onLogout }) {
  return (
    <header className="sticky top-0 z-30 bg-concrete-900 text-white lg:hidden">
      <div className="flex items-center gap-3 px-4 py-2">
        <Mascot mood={pulse.mood} size={40} nudge={pulse.nudge} />
        <div className="min-w-0 flex-1">
          <Brand small />
          <p className="truncate text-xs text-concrete-300">{pulse.status ?? MOODS[pulse.mood].label}</p>
        </div>
        {getPin() && (
          <button onClick={onLogout} aria-label="გასვლა" className="grid h-10 w-10 place-items-center rounded-lg text-concrete-300 hover:bg-white/10">
            <Icon name="logout" size={18} />
          </button>
        )}
      </div>
      {/* factory picker gets the full width: „დემო კვების საწარმო“ must not be clipped */}
      <div className="px-4 pb-2.5">
        <select
          id="company-m"
          aria-label="ქარხანა"
          className="h-10 w-full rounded-lg border-0 bg-white/10 px-3 text-sm text-white [&>option]:text-concrete-900"
          value={cid ?? ''}
          onChange={(e) => setCid(e.target.value)}
        >
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
    </header>
  )
}

function BottomBar({ tab, setTab, pulse }) {
  const [more, setMore] = useState(false)
  const badges = useBadges(pulse)
  const main = TABS.filter((t) => t.main)
  const rest = TABS.filter((t) => !t.main)
  const inRest = rest.some((t) => t.id === tab)
  const pick = (id) => { setTab(id); setMore(false) }

  return (
    <>
      <AnimatePresence>
        {more && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-concrete-900/40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMore(false)} />
            <motion.div
              className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl bg-concrete-50 p-4 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:hidden"
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            >
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-concrete-300" />
              <div className="grid grid-cols-2 gap-2">
                {rest.map((t) => (
                  <button key={t.id} onClick={() => pick(t.id)} className={`flex h-14 items-center gap-3 rounded-2xl px-4 text-left font-medium ${tab === t.id ? 'bg-concrete-900 text-white' : 'bg-white text-concrete-900'}`}>
                    <Icon name={t.icon} className={tab === t.id ? 'text-flame' : 'text-signal'} /> {t.label}
                  </button>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-concrete-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="grid grid-cols-5">
          {[...main, { id: '__more', label: 'მეტი', icon: 'more' }].map((t) => {
            const on = t.id === '__more' ? more || inRest : tab === t.id && !more
            return (
              <button
                key={t.id}
                onClick={() => (t.id === '__more' ? setMore((v) => !v) : pick(t.id))}
                className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] ${on ? 'text-white' : 'text-concrete-500'}`}
              >
                {on && <motion.span layoutId="tab-dot" className="absolute top-0 h-1 w-8 rounded-b bg-flame" />}
                <span className="relative">
                  <Icon name={t.icon} size={22} className={on ? 'text-flame' : ''} />
                  {badges[t.id] > 0 && <span className="absolute -right-3 -top-2"><Badge n={badges[t.id]} tone={t.id === 'orders' ? 'red' : 'flame'} /></span>}
                </span>
                <span className="max-w-full truncate px-1">{t.short ?? t.label}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </>
  )
}

export default function App() {
  const [companies, setCompanies] = useState([])
  const [cid, setCid] = useState(null)
  const [tab, setTab] = useState('dashboard')
  const [error, setError] = useState(null)
  const [needPin, setNeedPin] = useState(false)
  const [session, setSession] = useState(0) // bumped after unlocking → pages remount and reload
  const reduce = useReducedMotion()
  const pulse = useFactoryPulse(needPin ? null : cid)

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

  const go = (id) => { setTab(id); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }) }
  const logout = () => { setPin(''); setNeedPin(true) }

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

  const { Page, label } = TABS.find((t) => t.id === tab)
  const shell = { tab, setTab: go, pulse, companies, cid, setCid, onLogout: logout }

  const outfit = outfitFor(companies.find((c) => c.id === cid)?.industry)

  return (
    <MascotOutfit.Provider value={outfit}>
    <div className="flex min-h-screen">
      <Sidebar {...shell} />
      <div className="min-w-0 flex-1">
        <MobileTop {...shell} />
        <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">
          {error && <p className="mb-4 rounded-xl bg-red-100 p-3 text-red-800">{error}</p>}
          <motion.div
            key={`${tab}-${cid}-${session}`}
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {tab === 'dashboard' && <h1 className="sr-only">{label}</h1>}
            {(cid || tab === 'onboarding') && (
              <Page cid={cid} go={go} onCompanySaved={(id) => { loadCompanies(id); go('dashboard') }} />
            )}
          </motion.div>
        </main>
      </div>
      <BottomBar {...shell} />
      <Toasts items={pulse.toasts} onDismiss={pulse.dismiss} />
    </div>
    </MascotOutfit.Provider>
  )
}
