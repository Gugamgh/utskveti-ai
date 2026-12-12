import { api, dateTime, num } from '../api.js'
import usePoll from '../usePoll.js'

const STATUS = { pending: 'მოლოდინში', approved: 'დამტკიცებული', rejected: 'უარყოფილი' }

export default function Approvals({ cid }) {
  const { data, error, refresh } = usePoll(() => api.purchaseRequests(cid), [cid])
  if (error) return <p className="text-red-700">{error}</p>
  if (!data) return <p className="text-concrete-500">იტვირთება…</p>
  if (!data.length) return <p className="text-concrete-500">შესყიდვის მოთხოვნები ჯერ არ არის. ისინი ავტომატურად ჩნდება, როცა მასალის ნაშთი ზღვარს ჩამოსცდება.</p>

  const decide = (id, d) => api.decide(cid, id, d).then(refresh)

  return (
    <ul className="grid gap-3">
      {data.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-4 rounded border border-concrete-300 bg-white p-4">
          <div className="min-w-0 flex-1">
            <div className="font-bold">#{p.id} · {p.material_name}</div>
            <div className="num text-sm text-concrete-500">{num(p.qty, 0)} {p.unit} · {dateTime(p.created_at)}</div>
          </div>
          {p.status === 'pending' ? (
            <div className="flex gap-2">
              <button className="rounded bg-concrete-900 px-3 py-1.5 text-sm text-white" onClick={() => decide(p.id, 'approve')}>დამტკიცება</button>
              <button className="rounded border border-concrete-300 px-3 py-1.5 text-sm" onClick={() => decide(p.id, 'reject')}>უარყოფა</button>
            </div>
          ) : (
            <span className="text-sm text-concrete-500">{STATUS[p.status]}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
