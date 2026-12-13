import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { api, dateTime, num } from '../api.js'
import Icon from '../components/Icon.jsx'
import Mascot from '../components/Mascot.jsx'
import { Loading, PageHead } from '../components/ui.jsx'
import usePoll from '../usePoll.js'

// Purchase requests: pending → approve / reject; approved → „მიღებულია“ when the material arrives (adds stock).

const STATUS = {
  pending: { label: 'მოლოდინში', cls: 'bg-[#fff1c2] text-[#7a5600]' },
  approved: { label: 'დამტკიცებული · ველოდებით მიწოდებას', cls: 'bg-teal-soft text-teal' },
  received: { label: 'მიღებულია', cls: 'bg-[#d8f0dc] text-[#1f6b33]' },
  rejected: { label: 'უარყოფილი', cls: 'bg-concrete-100 text-concrete-500' },
}
const ORDER = { pending: 0, approved: 1, received: 2, rejected: 3 } // needs action first

// request → approved → received, as stations on a line
function Steps({ p }) {
  const reduce = useReducedMotion()
  const rejected = p.status === 'rejected'
  const steps = [
    { label: 'მოთხოვნა', at: p.created_at, done: true },
    { label: rejected ? 'უარყოფილი' : 'დამტკიცება', at: p.decided_at, done: !!p.decided_at },
    ...(rejected ? [] : [{ label: 'მიღება', at: p.received_at, done: !!p.received_at }]),
  ]
  const reached = steps.filter((s) => s.done).length
  const frac = (reached - 1) / (steps.length - 1)
  return (
    <div className="relative mt-5">
      <div className="absolute left-3.5 right-3.5 top-3 h-1 rounded-full bg-concrete-200" aria-hidden="true">
        <motion.div
          className={`h-full rounded-full ${rejected ? 'bg-concrete-500' : 'bg-teal'}`}
          initial={reduce ? false : { width: 0 }}
          animate={{ width: `${frac * 100}%` }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
      <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => {
          const align = i === 0 ? 'justify-items-start text-left' : i === steps.length - 1 ? 'justify-items-end text-right' : 'justify-items-center text-center'
          const x = rejected && i === 1
          return (
            <li key={s.label} className={`grid gap-1 ${align}`}>
              <span className={`grid h-7 w-7 place-items-center rounded-full ring-4 ring-concrete-50 ${s.done ? (x ? 'bg-concrete-500 text-white' : 'bg-teal text-white') : 'bg-concrete-200'}`}>
                {s.done ? <Icon name={x ? 'close' : 'approvals'} size={15} strokeWidth={2.4} /> : <span className="h-2 w-2 rounded-full bg-concrete-500" />}
              </span>
              <span className={`text-xs font-semibold ${s.done ? 'text-concrete-900' : 'text-concrete-500'}`}>{s.label}</span>
              {s.at && <span className="num text-[11px] text-concrete-500">{dateTime(s.at)}</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export default function Approvals({ cid }) {
  const reduce = useReducedMotion()
  const { data, error, refresh } = usePoll(() => api.purchaseRequests(cid), [cid])
  const [busy, setBusy] = useState(null) // request id being changed
  const [actionError, setActionError] = useState(null)
  const [stamp, setStamp] = useState(null) // {id, text, bad}
  // ids already on screen: a request that appears later drops in from above
  const seen = useRef(null)
  useEffect(() => {
    if (data) seen.current = new Set([...(seen.current ?? []), ...data.map((p) => p.id)])
  }, [data])

  if (error) return <p className="rounded-xl bg-red-100 p-3 text-red-800">{error}</p>
  if (!data) return <Loading />

  const act = async (id, decision) => {
    setBusy(id)
    setActionError(null)
    try {
      await api.decide(cid, id, decision)
      setStamp({ id, text: decision === 'approve' ? 'დამტკიცდა' : decision === 'receive' ? 'მიღებულია' : 'უარყოფილია', bad: decision === 'reject' })
      setTimeout(() => setStamp(null), 1400)
      await refresh()
    } catch (e) {
      setActionError(`#${id}: ვერ მოხერხდა — ${e.message}`)
      refresh()
    } finally {
      setBusy(null)
    }
  }

  const sorted = [...data].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || b.id - a.id)
  const pending = data.filter((p) => p.status === 'pending').length

  return (
    <div className="grid gap-5">
      <PageHead
        title="დამტკიცებები"
        sub={pending ? `${pending} შესყიდვა ელის თქვენს გადაწყვეტილებას.` : 'ყველა მოთხოვნა განხილულია.'}
      />
      {actionError && <p className="rounded-xl bg-red-100 p-3 text-sm text-red-800">{actionError}</p>}

      {!data.length ? (
        <div className="panel grid gap-6 p-6 sm:p-8">
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            <Mascot mood="calm" size={96} />
            <p className="max-w-md text-concrete-700">შესყიდვის მოთხოვნა ჯერ არ არის. სისტემა მას თვითონ ქმნის — თქვენ მხოლოდ ამტკიცებთ.</p>
          </div>
          <ol className="grid gap-3 sm:grid-cols-3">
            {[
              { t: 'ნაშთი ზღვარს ჩამოსცდა', d: 'ცვლის ანგარიში ნედლეულს საწყობიდან აკლებს.' },
              { t: 'იქმნება მოთხოვნა', d: 'რაოდენობა ქარხნის ბარათიდან, ავტომატურად.' },
              { t: 'თქვენ ამტკიცებთ', d: 'აქ ან WhatsApp-ში, ერთი ღილაკით.' },
            ].map((s, i) => (
              <li key={s.t} className="relative rounded-xl bg-concrete-100 p-4">
                <span className="gauge text-3xl text-concrete-500">{i + 1}</span>
                <div className="mt-1 font-semibold text-concrete-900">{s.t}</div>
                <div className="mt-0.5 text-sm text-concrete-500">{s.d}</div>
              </li>
            ))}
          </ol>
          <p className="text-sm text-concrete-500">„მიღებულია“ — მასალა ჩამოვიდა: რაოდენობა მარაგს ავტომატურად დაემატება.</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {sorted.map((p, i) => {
            const st = STATUS[p.status] ?? { label: p.status, cls: 'bg-concrete-100' }
            return (
              <motion.li
                key={p.id}
                layout={!reduce}
                initial={reduce ? false : (p.status === 'pending' && seen.current && !seen.current.has(p.id)
                  ? { opacity: 0, y: -60, scale: 0.96 } : { opacity: 0, y: 14 })}
                animate={stamp?.id === p.id && !stamp.bad && !reduce ? { opacity: 1, y: 0, scale: [1, 0.96, 1] } : { opacity: 1, y: 0, scale: 1 }}
                transition={p.status === 'pending' ? { type: 'spring', stiffness: 380, damping: 24, delay: reduce ? 0 : Math.min(i, 8) * 0.05 } : { delay: reduce ? 0 : Math.min(i, 8) * 0.05 }}
                className={`panel relative overflow-hidden p-5 ${p.status === 'pending' ? 'ring-2 ring-hat/70' : ''} ${p.status === 'rejected' ? 'opacity-70' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                    <div className="display mt-2 text-2xl">{p.material_name}</div>
                    <div className="num text-sm text-concrete-500">მოთხოვნა #{p.id}</div>
                  </div>
                  <div className="gauge shrink-0 text-right text-4xl text-concrete-900">
                    {num(p.qty, 0)}<span className="ml-1 text-lg text-concrete-500">{p.unit}</span>
                  </div>
                </div>

                <Steps p={p} />

                {p.status === 'pending' && (
                  <div className="mt-5 grid grid-cols-2 gap-2">
                    <motion.button whileTap={{ scale: 0.97 }} disabled={busy === p.id} onClick={() => act(p.id, 'approve')}
                      className="min-h-12 rounded-xl bg-concrete-900 font-semibold text-white hover:bg-concrete-700 disabled:opacity-50">
                      {busy === p.id ? 'ინახება…' : 'დამტკიცება'}
                    </motion.button>
                    <motion.button whileTap={{ scale: 0.97 }} disabled={busy === p.id} onClick={() => act(p.id, 'reject')}
                      className="min-h-12 rounded-xl font-semibold text-concrete-700 ring-1 ring-concrete-300 hover:bg-concrete-100 disabled:opacity-50">
                      უარყოფა
                    </motion.button>
                  </div>
                )}
                {p.status === 'approved' && (
                  <motion.button whileTap={{ scale: 0.97 }} disabled={busy === p.id} onClick={() => act(p.id, 'receive')}
                    className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal font-semibold text-white hover:brightness-110 disabled:opacity-50">
                    <Icon name="orders" /> {busy === p.id ? 'ინახება…' : 'მასალა მიღებულია'}
                  </motion.button>
                )}
                {p.status === 'approved' && <p className="mt-2 text-xs text-concrete-500">დაჭერისას {num(p.qty, 0)} {p.unit} მარაგს დაემატება.</p>}

                {/* rubber stamp after a decision */}
                <AnimatePresence>
                  {stamp?.id === p.id && (
                    <motion.div
                      className="pointer-events-none absolute inset-0 grid place-items-center bg-concrete-50/60"
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    >
                      <motion.span
                        className={`display rounded-xl border-4 px-5 py-2 text-3xl ${stamp.bad ? 'border-concrete-500 text-concrete-500' : 'border-teal text-teal'}`}
                        initial={reduce ? false : { scale: 2.2, rotate: -14, opacity: 0 }}
                        animate={{ scale: 1, rotate: -8, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 22 }}
                      >
                        {stamp.text}
                      </motion.span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
