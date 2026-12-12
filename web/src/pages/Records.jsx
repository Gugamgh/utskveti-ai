import { api, date, num } from '../api.js'
import usePoll from '../usePoll.js'
import ExportBar from '../components/ExportBar.jsx'

const SOURCE = { whatsapp: 'WhatsApp', web: 'ვები', import: 'იმპორტი' }

export default function Records({ cid }) {
  const { data, error } = usePoll(async () => {
    const [config, records] = await Promise.all([api.config(cid), api.records(cid, 60)])
    return { config, records }
  }, [cid])
  if (error) return <p className="text-red-700">{error}</p>
  if (!data) return <p className="text-concrete-500">იტვირთება…</p>
  const { config, records } = data
  const names = Object.fromEntries(['lines', 'products', 'shifts'].map((r) => [r, Object.fromEntries(config[r].map((e) => [e.id, e.name]))]))
  const fields = config.report_fields.filter((f) => f.type !== 'text')

  const show = (f, v) => (v == null ? '—' : f.type === 'ref' ? names[f.ref][v] ?? v : f.type === 'number' ? num(v) : v)

  return (
    <div className="grid gap-5">
    <ExportBar cid={cid} />
    <div className="overflow-x-auto rounded border border-concrete-300 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-concrete-50 text-left text-xs uppercase tracking-wide text-concrete-500">
          <tr>
            <th className="px-3 py-2">თარიღი</th>
            {fields.map((f) => <th key={f.key} className="px-3 py-2">{f.label}</th>)}
            {config.metrics.map((m) => <th key={m.id} className="px-3 py-2">{m.label}</th>)}
            <th className="px-3 py-2">წყარო</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.id} className="border-t border-concrete-100">
              <td className="num whitespace-nowrap px-3 py-1.5">{date(r.shift_date)}</td>
              {fields.map((f) => <td key={f.key} className="num whitespace-nowrap px-3 py-1.5">{show(f, r.values[f.key])}</td>)}
              {config.metrics.map((m) => <td key={m.id} className="num px-3 py-1.5">{num(r.metrics[m.id], 2)}</td>)}
              <td className="px-3 py-1.5 text-concrete-500">{SOURCE[r.source]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </div>
  )
}
