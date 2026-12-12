import { useState } from 'react'
import { api, dateTime, num } from '../api.js'
import usePoll from '../usePoll.js'

// Purchase requests: pending → approve / reject; approved → „მიღებულია“ when the material arrives (adds stock).

const STATUS = {
  pending: { label: 'მოლოდინში', cls: 'bg-amber-100 text-amber-900' },
  approved: { label: 'დამტკიცებული · ველოდებით მიწოდებას', cls: 'bg-sky-100 text-sky-800' },
  received: { label: 'მიღებულია', cls: 'bg-green-100 text-green-800' },
  rejected: { label: 'უარყოფილი', cls: 'bg-concrete-100 text-concrete-500' },
}
const ORDER = { pending: 0, approved: 1, received: 2, rejected: 3 } // needs action first

export default function Approvals({ cid }) {
  const { data, error, refresh } = usePoll(() => api.purchaseRequests(cid), [cid])
  const [busy, setBusy] = useState(null) // request id being changed
  const [actionError, setActionError] = useState(null)

  if (error) return <p className="text-red-700">{error}</p>
  if (!data) return <p className="text-concrete-500">იტვირთება…</p>
  if (!data.length) return <p className="text-concrete-500">შესყიდვის მოთხოვნები ჯერ არ არის. ისინი ავტომატურად ჩნდება, როცა მასალის ნაშთი ზღვარს ჩამოსცდება.</p>

  const act = async (id, decision) => {
    setBusy(id)
    setActionError(null)
    try {
      await api.decide(cid, id, decision)
      await refresh()
    } catch (e) {
      setActionError(`#${id}: ვერ მოხერხდა — ${e.message}`)
      refresh()
    } finally {
      setBusy(null)
    }
  }

  const sorted = [...data].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || b.id - a.id)
  const btn = 'rounded px-3 py-1.5 text-sm disabled:opacity-50'

  return (
    <div className="grid gap-3">
      {actionError && <p className="rounded bg-red-100 p-3 text-sm text-red-800">{actionError}</p>}
      <ul className="grid gap-3">
        {sorted.map((p) => {
          const st = STATUS[p.status] ?? { label: p.status, cls: 'bg-concrete-100' }
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded border border-concrete-300 bg-white p-4">
              <div className="min-w-0 flex-1">
                <div className="font-bold">#{p.id} · {p.material_name} — <span className="num">{num(p.qty, 0)} {p.unit}</span></div>
                <div className="num text-sm text-concrete-500">
                  მოთხოვნა {dateTime(p.created_at)}
                  {p.decided_at && ` · ${p.status === 'rejected' ? 'უარყოფილია' : 'დამტკიცდა'} ${dateTime(p.decided_at)}`}
                  {p.received_at && ` · მიღებულია ${dateTime(p.received_at)}`}
                </div>
              </div>
              {p.status === 'pending' ? (
                <div className="flex gap-2">
                  <button disabled={busy === p.id} className={`${btn} bg-concrete-900 text-white`} onClick={() => act(p.id, 'approve')}>დამტკიცება</button>
                  <button disabled={busy === p.id} className={`${btn} border border-concrete-300`} onClick={() => act(p.id, 'reject')}>უარყოფა</button>
                </div>
              ) : p.status === 'approved' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
                  <button disabled={busy === p.id} className={`${btn} bg-green-700 text-white`} onClick={() => act(p.id, 'receive')}>
                    {busy === p.id ? 'ინახება…' : '✓ მიღებულია'}
                  </button>
                </div>
              ) : (
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-concrete-500">„მიღებულია“ — მასალა ჩამოვიდა: რაოდენობა მარაგს დაემატება.</p>
    </div>
  )
}
