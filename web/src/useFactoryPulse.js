import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import usePoll from './usePoll.js'

// Window events other parts of the app fire, so the mascot can react.
export const RECORD_SAVED = 'utskveta:record-saved'
export const AI_THINKING = 'utskveta:ai-thinking' // detail: true | false

// Live state of the factory for the shell: mascot mood + nav badges. Polls every 5 s.
export default function useFactoryPulse(cid) {
  const { data } = usePoll(async () => {
    if (!cid) return null
    const [report, prs, orders, alerts, stops] = await Promise.all([
      api.dailyReport(cid),
      api.purchaseRequests(cid),
      api.orders(cid).catch(() => null),
      api.alerts(cid, 10),
      api.activeIncidents(cid).catch(() => []),
    ])
    return { report, prs, orders, alerts, stops }
  }, [cid])

  const [happyUntil, setHappyUntil] = useState(0)
  const [toasts, setToasts] = useState([]) // new alerts that arrived while the app is open
  const [nudge, setNudge] = useState(0) // bumps → the mascot jolts
  const seen = useRef({ cid: null, ids: null, records: null })
  const lastLocalSave = useRef(0)

  // Spot alerts / records that appeared since the previous poll (e.g. the WhatsApp bot just wrote one).
  useEffect(() => {
    if (!data) return
    const s = seen.current
    const ids = data.alerts.map((a) => a.id)
    if (s.cid !== cid || s.ids == null) {
      seen.current = { cid, ids: new Set(ids), records: data.report.records }
      return
    }
    const fresh = data.alerts.filter((a) => !s.ids.has(a.id))
    ids.forEach((id) => s.ids.add(id))
    const newRecords = data.report.records > (s.records ?? 0)
    s.records = data.report.records
    const fromElsewhere = Date.now() - lastLocalSave.current > 8000 // the form shows its own result
    if ((fresh.length || newRecords) && fromElsewhere) {
      setNudge((n) => n + 1)
      const items = fresh.length
        ? [...fresh].sort((a, b) => (a.severity === 'critical' ? 0 : 1) - (b.severity === 'critical' ? 0 : 1)).slice(0, 2)
            .map((a, i, arr) => ({ id: `a${a.id}`, severity: a.severity, text: a.message + (i === arr.length - 1 && fresh.length > 2 ? ` · და კიდევ ${fresh.length - 2}` : '') }))
        : [{ id: `r${Date.now()}`, severity: 'info', text: 'ახალი ცვლის ჩანაწერი შემოვიდა' }]
      setToasts((t) => [...items, ...t].slice(0, 2))
      items.forEach((it) => setTimeout(() => setToasts((t) => t.filter((x) => x.id !== it.id)), 9000))
    }
  }, [data, cid])

  // how many lines the factory has: read once per factory, for the „ready“ status before the first report
  const [lines, setLines] = useState(null)
  useEffect(() => {
    setLines(null)
    if (cid) api.config(cid).then((c) => setLines(c.lines.length), () => {})
  }, [cid])

  const [thinking, setThinking] = useState(false)
  const [, tick] = useState(0)

  useEffect(() => {
    const onSaved = () => {
      lastLocalSave.current = Date.now()
      setHappyUntil(Date.now() + 3500)
      setTimeout(() => tick((n) => n + 1), 3600)
    }
    const onThinking = (e) => setThinking(!!e.detail)
    window.addEventListener(RECORD_SAVED, onSaved)
    window.addEventListener(AI_THINKING, onThinking)
    return () => { window.removeEventListener(RECORD_SAVED, onSaved); window.removeEventListener(AI_THINKING, onThinking) }
  }, [])

  const today = data?.report?.date
  const todays = (data?.alerts ?? []).filter((a) => a.created_at?.slice(0, 10) === today)
  const pending = data?.prs?.filter((p) => p.status === 'pending').length ?? 0
  const late = data?.orders?.filter((o) => o.status === 'late').length ?? 0
  const loss = data?.report?.impact_gel_total ?? 0
  const records = data?.report?.records ?? 0

  let mood = 'calm'
  if (!data) mood = 'calm'
  else if (data.stops?.length) mood = 'critical' // a line is stopped right now
  else if (records === 0) mood = 'calm' // no report yet is a normal morning, not an empty factory
  else if (todays.some((a) => a.severity === 'critical')) mood = 'critical'
  else if (loss > 0 || todays.length) mood = 'alert'
  if (thinking) mood = 'thinking'
  if (Date.now() < happyUntil) mood = 'happy'

  const dismiss = (id) => setToasts((t) => t.filter((x) => x.id !== id))
  const stopped = data?.stops?.[0]
  const status = stopped ? `${stopped.line_name} გაჩერებულია` : data && records === 0 && mood === 'calm' && lines ? `მზადაა · ${lines} ხაზი აქტიური` : null
  return { mood, status, pending, late, loss, records, ready: !!data, toasts, dismiss, nudge }
}
