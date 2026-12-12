import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, gel, num } from '../api.js'
import usePoll from '../usePoll.js'

async function load(cid) {
  const config = await api.config(cid)
  const metric = config.norms[0]?.metric ?? config.metrics[0]?.id
  const [report, losses, trend, alerts, stock, prs, orders] = await Promise.all([
    api.dailyReport(cid),
    api.analytics(cid, 'losses_by', { group_by: 'line', days: 14 }),
    metric ? api.analytics(cid, 'metric_trend', { metric, days: 14 }) : null,
    api.alerts(cid, 8),
    api.stock(cid),
    api.purchaseRequests(cid),
    api.orders(cid).catch(() => null), // older backend without orders → tile hidden
  ])
  return { config, report, losses, trend, alerts, stock, prs, orders }
}

function Tile({ label, value, tone, onClick }) {
  const body = (
    <>
      <div className="text-xs uppercase tracking-wide text-concrete-500">{label}</div>
      <div className={`num mt-1 text-2xl font-bold ${tone === 'bad' ? 'text-signal' : ''}`}>{value}</div>
    </>
  )
  const cls = 'rounded border border-concrete-300 bg-white p-4 text-left'
  return onClick
    ? <button onClick={onClick} className={`${cls} hover:border-concrete-500`}>{body}</button>
    : <div className={cls}>{body}</div>
}

export default function Dashboard({ cid, go }) {
  const { data, error } = usePoll(() => load(cid), [cid])
  if (error) return <p className="text-red-700">{error}</p>
  if (!data) return <p className="text-concrete-500">იტვირთება…</p>
  const { report, losses, trend, alerts, stock, prs, orders } = data
  const pending = prs.filter((p) => p.status === 'pending').length
  const low = stock.filter((s) => s.below_min).length
  const output = report.output.map((o) => `${num(o.qty, 0)} ${o.unit}`).join(' · ') || '—'
  const lateOrders = orders?.filter((o) => o.status === 'late').length ?? 0
  const activeOrders = orders?.filter((o) => o.status !== 'done').length ?? 0
  const maxLoss = Math.max(1, ...losses.map((l) => l.impact_gel))

  return (
    <div className="grid gap-6">
      <div className={`grid grid-cols-2 gap-3 ${orders ? 'md:grid-cols-3 lg:grid-cols-5' : 'md:grid-cols-4'}`}>
        <Tile label="დღევანდელი გამოშვება" value={output} />
        <Tile label="დღეს ნორმიდან გადახრა" value={gel(report.impact_gel_total)} tone={report.impact_gel_total > 0 ? 'bad' : null} />
        <Tile label="დასამტკიცებელი შესყიდვა" value={pending} tone={pending ? 'bad' : null} />
        <Tile label="მარაგი ზღვარს ქვემოთ" value={low} tone={low ? 'bad' : null} />
        {orders && (
          <Tile
            label="შეკვეთები"
            value={lateOrders ? `${lateOrders} აგვიანებს` : `${activeOrders} აქტიური`}
            tone={lateOrders ? 'bad' : null}
            onClick={go ? () => go('orders') : undefined}
          />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {trend && (
          <section className="rounded border border-concrete-300 bg-white p-4 lg:col-span-2">
            <h2 className="mb-3 font-bold">{trend.label}, {trend.unit} · ბოლო 14 დღე</h2>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={trend.points} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#e3e7e8" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={12} />
                <YAxis domain={['auto', 'auto']} fontSize={12} width={40} />
                <Tooltip formatter={(v) => num(v, 2)} />
                {trend.norm_max != null && (
                  <ReferenceLine y={trend.norm_max} stroke="#bf4c0a" strokeDasharray="4 4" label={{ value: `ნორმა ${trend.norm_max}`, fontSize: 12, fill: '#bf4c0a', position: 'insideTopRight' }} />
                )}
                <Line type="monotone" dataKey="value" stroke="#2b5e6c" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </section>
        )}

        <section className="rounded border border-concrete-300 bg-white p-4">
          <h2 className="mb-3 font-bold">დანაკარგი ხაზების მიხედვით · 14 დღე</h2>
          <ul className="grid gap-3">
            {losses.map((l) => (
              <li key={l.key}>
                <div className="flex justify-between text-sm">
                  <span>{l.label}</span>
                  <span className="num font-medium">{gel(l.impact_gel)}</span>
                </div>
                <div className="mt-1 h-2 rounded bg-concrete-100">
                  <div className="h-2 rounded bg-signal" style={{ width: `${(l.impact_gel / maxLoss) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded border border-concrete-300 bg-white p-4">
          <h2 className="mb-3 font-bold">ბოლო გაფრთხილებები</h2>
          <ul className="grid gap-2 text-sm">
            {alerts.map((a) => (
              <li key={a.id} className="flex gap-2">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.severity === 'critical' ? 'bg-red-600' : 'bg-amber-500'}`} />
                <span>{a.message}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded border border-concrete-300 bg-white p-4">
          <h2 className="mb-3 font-bold">მარაგი</h2>
          <table className="w-full text-sm">
            <tbody>
              {stock.map((s) => (
                <tr key={s.material_id} className="border-b border-concrete-100 last:border-0">
                  <td className="py-1.5">{s.name}</td>
                  <td className={`num py-1.5 text-right ${s.below_min ? 'font-bold text-signal' : ''}`}>{num(s.qty, 0)} {s.unit}</td>
                  <td className="num py-1.5 text-right text-concrete-500">ზღვარი {num(s.stock_min, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}
