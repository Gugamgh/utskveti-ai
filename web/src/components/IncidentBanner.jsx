import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { api, gel, num } from '../api.js'
import usePoll from '../usePoll.js'
import Icon from './Icon.jsx'
import Mascot from './Mascot.jsx'

// A line stopped mid-shift („ავარია“ in WhatsApp): red banner with a running timer and the ₾ lost so far.
// Polls every 3 s; the timer and the money tick every second from started_at.

const POLL_MS = 3000

export function elapsedMs(startedAt, now) {
  return Math.max(0, now - new Date(startedAt).getTime())
}

export function clock(ms) {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

function Incident({ inc, now, onResolve, busy }) {
  const reduce = useReducedMotion()
  const ms = elapsedMs(inc.started_at, now)
  const loss = (ms / 3_600_000) * inc.cost_per_hour_gel
  return (
    <motion.section
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12 }}
      className="relative overflow-hidden rounded-[24px] bg-[#7a1410] text-white shadow-xl ring-2 ring-[#e0312a]"
      role="alert"
    >
      <motion.div
        className="pointer-events-none absolute inset-0 bg-[#e0312a]"
        animate={reduce ? undefined : { opacity: [0.0, 0.18, 0.0] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      />
      {/* the line is stopped: hazard tape crawls along the top edge until it runs again */}
      <div className="stripes-crawl absolute inset-x-0 top-0 h-2.5" aria-hidden="true" />
      <div className="relative grid items-center gap-4 p-5 pt-7 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:p-6 sm:pt-8">
        <Mascot mood="critical" size={84} className="hidden sm:block" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#ffc9bf]">
            <span className="relative flex h-2.5 w-2.5">
              <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-white" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
            </span>
            ავარია · ხაზი გაჩერებულია
          </div>
          <h2 className="display mt-1 text-3xl sm:text-4xl">{inc.line_name}</h2>
          {inc.reason && <p className="mt-1 text-[#ffd9d2]">{inc.reason}</p>}
          {inc.reported_by && <p className="mt-0.5 text-sm text-[#ffb3a7]">შეატყობინა: {inc.reported_by}</p>}
        </div>
        <div className="grid grid-cols-2 gap-5 sm:text-right">
          <div>
            <div className="text-xs text-[#ffc9bf]">გაჩერებულია</div>
            <div className="gauge num text-5xl sm:text-6xl">{clock(ms)}</div>
          </div>
          <div>
            <div className="text-xs text-[#ffc9bf]">ზარალი</div>
            <div className="gauge num text-5xl text-[#ffb08a] sm:text-6xl">{loss < 1000 ? `${num(loss, 2)} ₾` : gel(loss)}</div>
            {inc.cost_per_hour_gel > 0 && (
              <div className="num text-xs text-[#ffc9bf]">≈ {num(inc.cost_per_hour_gel / 60, 0)} ₾ / წთ</div>
            )}
          </div>
        </div>
      </div>
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-white/15 px-5 py-3 sm:px-6">
        <span className="text-sm text-[#ffd9d2]">როცა ხაზი ჩაირთვება, მუშა წერს „ჩაირთო“ — ან დააჭირეთ აქ.</span>
        <motion.button
          whileTap={{ scale: 0.97 }}
          disabled={busy}
          onClick={() => onResolve(inc.id)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-semibold text-[#7a1410] hover:bg-[#ffe9e4] disabled:opacity-50"
        >
          <Icon name="approvals" size={18} /> {busy ? 'ინახება…' : 'ჩაირთო'}
        </motion.button>
      </div>
    </motion.section>
  )
}

// „ჩაირთო“: the red banner folds into a short green line with the final minutes and ₾, then leaves
function Resolved({ inc }) {
  const reduce = useReducedMotion()
  // same rounding as the backend's „ჩაირთო“ alert, so the banner and the alert never disagree
  const sec = inc.resolved_at ? Math.round((new Date(inc.resolved_at) - new Date(inc.started_at)) / 1000) : Math.round(inc.duration_min * 60)
  const dur = sec < 60 ? `${sec} წმ` : `${Math.round(sec / 60)} წთ`
  return (
    <motion.section
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, scaleY: 0.6 }}
      animate={{ opacity: 1, scaleY: 1 }}
      exit={{ opacity: 0, height: 0, marginTop: 0, marginBottom: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      className="flex origin-top flex-wrap items-center gap-x-4 gap-y-1 overflow-hidden rounded-[20px] bg-[#1f6b33] px-5 py-3.5 text-white"
      role="status"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15"><Icon name="approvals" size={18} strokeWidth={2.4} /></span>
      <span className="display text-xl">ჩაირთო · {inc.line_name}</span>
      <span className="gauge num text-2xl text-[#c9f0d2]">{dur}</span>
      {inc.loss_gel > 0 && <span className="gauge num text-2xl text-[#ffd0b8]">{num(inc.loss_gel, 2)} ₾</span>}
    </motion.section>
  )
}

const RESOLVED_MS = 6000

export default function IncidentBanner({ cid, onChange, onActive }) {
  const { data, refresh } = usePoll(() => api.activeIncidents(cid).catch(() => []), [cid], POLL_MS)
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(null)
  const active = data ?? []
  useEffect(() => { if (data) onActive?.(data) }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!active.length) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active.length])

  // an incident that leaves the active list (here or by „ჩაირთო“ in WhatsApp) shows its final numbers briefly
  const [done, setDone] = useState([])
  const last = useRef([])
  const showDone = (inc) => {
    setDone((d) => [...d.filter((x) => x.id !== inc.id), inc])
    setTimeout(() => setDone((d) => d.filter((x) => x.id !== inc.id)), RESOLVED_MS)
  }
  useEffect(() => {
    if (!data) return
    const gone = last.current.filter((o) => !data.some((n) => n.id === o.id))
    last.current = data
    if (!gone.length) return
    api.incidents(cid, 10).then((rows) => {
      for (const g of gone) {
        const inc = rows.find((r) => r.id === g.id && r.status === 'resolved')
        if (inc) showDone(inc)
      }
    }).catch(() => {})
  }, [data, cid])
  useEffect(() => { last.current = []; setDone([]) }, [cid])

  const resolve = async (id) => {
    setBusy(id)
    try {
      await api.resolveIncident(cid, id)
      await refresh()
      onChange?.()
    } finally {
      setBusy(null)
    }
  }

  return (
    <AnimatePresence initial={false}>
      {active.map((inc) => (
        <Incident key={inc.id} inc={inc} now={now} busy={busy === inc.id} onResolve={resolve} />
      ))}
      {done.filter((d) => !active.some((a) => a.id === d.id)).map((inc) => (
        <Resolved key={`done-${inc.id}`} inc={inc} />
      ))}
    </AnimatePresence>
  )
}
