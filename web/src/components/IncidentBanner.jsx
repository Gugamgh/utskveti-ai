import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { api, gel, num } from '../api.js'
import usePoll from '../usePoll.js'
import Icon from './Icon.jsx'
import Mascot from './Mascot.jsx'

// A line stopped mid-shift („ავარია“ in WhatsApp): red banner with a running timer and the ₾ lost so far.
// Polls every 3 s; the timer and the money tick every second from started_at.

const POLL_MS = 3000

function elapsedMs(startedAt, now) {
  return Math.max(0, now - new Date(startedAt).getTime())
}

function clock(ms) {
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
        animate={reduce ? undefined : { opacity: [0.0, 0.28, 0.0] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      />
      <div className="relative grid items-center gap-4 p-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:p-6">
        <Mascot mood="critical" size={84} className="hidden sm:block" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#ffc9bf]">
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
            <div className="text-xs uppercase tracking-wide text-[#ffc9bf]">გაჩერებულია</div>
            <div className="gauge num text-4xl sm:text-5xl">{clock(ms)}</div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wide text-[#ffc9bf]">ზარალი</div>
            <div className="gauge num text-4xl text-[#ffb08a] sm:text-5xl">{gel(loss)}</div>
            {inc.cost_per_hour_gel > 0 && (
              <div className="num text-xs text-[#ffc9bf]">≈ {num(inc.cost_per_hour_gel / 60, 0)} ₾ / წთ</div>
            )}
          </div>
        </div>
      </div>
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-white/15 px-5 py-3 sm:px-6">
        <span className="text-sm text-[#ffd9d2]">ხაზი რომ ჩაირთვება, მუშა წერს „ჩაირთო“ — ან დააჭირეთ აქ.</span>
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

export default function IncidentBanner({ cid, onChange }) {
  const { data, refresh } = usePoll(() => api.activeIncidents(cid).catch(() => []), [cid], POLL_MS)
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(null)
  const active = data ?? []

  useEffect(() => {
    if (!active.length) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active.length])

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
    </AnimatePresence>
  )
}
