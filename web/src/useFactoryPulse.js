import { useEffect, useState } from 'react'
import { api } from './api.js'
import usePoll from './usePoll.js'

// Window events other parts of the app fire, so the mascot can react.
export const RECORD_SAVED = 'utskveta:record-saved'
export const AI_THINKING = 'utskveta:ai-thinking' // detail: true | false

// Live state of the factory for the shell: mascot mood + nav badges. Polls every 5 s.
export default function useFactoryPulse(cid) {
  const { data } = usePoll(async () => {
    if (!cid) return null
    const [report, prs, orders, alerts] = await Promise.all([
      api.dailyReport(cid),
      api.purchaseRequests(cid),
      api.orders(cid).catch(() => null),
      api.alerts(cid, 10),
    ])
    return { report, prs, orders, alerts }
  }, [cid])

  const [happyUntil, setHappyUntil] = useState(0)
  const [thinking, setThinking] = useState(false)
  const [, tick] = useState(0)

  useEffect(() => {
    const onSaved = () => {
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
  else if (records === 0) mood = 'sleep'
  else if (todays.some((a) => a.severity === 'critical')) mood = 'critical'
  else if (loss > 0 || todays.length) mood = 'alert'
  if (thinking) mood = 'thinking'
  if (Date.now() < happyUntil) mood = 'happy'

  return { mood, pending, late, loss, records, ready: !!data }
}
