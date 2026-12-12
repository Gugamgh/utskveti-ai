import { useRef, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, date, gel, num } from '../api.js'
import AlertList from '../components/AlertList.jsx'
import usePoll from '../usePoll.js'

const DAYS = 14

async function load(cid) {
  const [config, report, alerts, stock, prs, orders, downtime] = await Promise.all([
    api.config(cid),
    api.dailyReport(cid),
    api.alerts(cid, 8),
    api.stock(cid),
    api.purchaseRequests(cid),
    api.orders(cid).catch(() => null), // older backend without orders → tile hidden
    api.analytics(cid, 'downtime_reasons', { days: DAYS }),
  ])
  return { config, report, alerts, stock, prs, orders, downtime }
}

const LOSS_GROUPS = [
  { id: 'line', label: 'ხაზი' },
  { id: 'shift', label: 'ცვლა' },
  { id: 'product', label: 'პროდუქტი' },
  { id: 'metric', label: 'მაჩვენებელი' },
]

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

// Small segmented control; wraps on narrow screens.
function Switch({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={`rounded px-2.5 py-1 text-sm ${value === o.id ? 'bg-concrete-900 text-white' : 'bg-concrete-100 hover:bg-concrete-300'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// Horizontal bars; works at 400 px with long Georgian labels.
function Bars({ items, color = 'bg-signal', empty }) {
  if (!items.length) return <p className="text-sm text-concrete-500">{empty}</p>
  const max = Math.max(1e-9, ...items.map((i) => i.value))
  return (
    <ul className="grid gap-3">
      {items.map((i) => (
        <li key={i.key}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{i.label}</span>
            <span className="num shrink-0 font-medium">{i.text}</span>
          </div>
          <div className="mt-1 h-2 rounded bg-concrete-100">
            <div className={`h-2 rounded ${color}`} style={{ width: `${(i.value / max) * 100}%` }} />
          </div>
          {i.sub && <div className="num mt-0.5 text-xs text-concrete-500">{i.sub}</div>}
        </li>
      ))}
    </ul>
  )
}

// Company-wide norm for a metric from /config (ignores line/product-specific norms).
function configNorm(config, metric) {
  const n = config.norms.find((x) => x.metric === metric && !x.line && !x.product)
  return { max: n?.max ?? null, min: n?.min ?? null }
}

function TrendCard({ cid, config }) {
  const metrics = config.metrics
  const [metric, setMetric] = useState(config.norms[0]?.metric ?? metrics[0]?.id)
  const { data: trend, error } = usePoll(
    () => (metric ? api.analytics(cid, 'metric_trend', { metric, days: DAYS }) : Promise.resolve(null)),
    [cid, metric],
  )
  if (!metrics.length) return null
  const m = metrics.find((x) => x.id === metric)
  const fallback = configNorm(config, metric)
  const current = trend?.metric === metric ? trend : null // hide the previous metric's data while loading
  const normMax = current?.norm_max ?? fallback.max
  const normMin = current?.norm_min ?? fallback.min
  const unit = m?.unit && !m.label.includes(m.unit) ? `, ${m.unit}` : '' // "წუნის %" already has its unit

  return (
    <section className="min-w-0 rounded border border-concrete-300 bg-white p-4 lg:col-span-2">
      <div className="mb-3 grid gap-2">
        <h2 className="font-bold">{m?.label}{unit} · ბოლო {DAYS} დღე</h2>
        <Switch label="მაჩვენებელი" options={metrics.map((x) => ({ id: x.id, label: x.label }))} value={metric} onChange={setMetric} />
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {!current ? (
        <div className="flex h-[260px] items-center justify-center text-sm text-concrete-500">იტვირთება…</div>
      ) : current.points.length === 0 ? (
        <div className="flex h-[260px] items-center justify-center text-sm text-concrete-500">ამ პერიოდში მონაცემი არ არის.</div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={current.points} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#e3e7e8" vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d) => `${d.slice(8, 10)}.${d.slice(5, 7)}`} fontSize={12} minTickGap={8} />
            <YAxis
              domain={['auto', 'auto']}
              tickFormatter={(v) => num(v, 2)}
              fontSize={12}
              width={52}
            />
            <Tooltip
              labelFormatter={(d) => date(d)}
              formatter={(v) => [`${num(v, 2)}${m?.unit ? ` ${m.unit}` : ''}`, m?.label]}
            />
            {normMax != null && (
              <ReferenceLine y={normMax} ifOverflow="extendDomain" stroke="#bf4c0a" strokeDasharray="4 4" label={{ value: `ნორმა ≤ ${num(normMax, 2)}`, fontSize: 12, fill: '#bf4c0a', position: 'insideTopRight' }} />
            )}
            {normMin != null && (
              <ReferenceLine y={normMin} ifOverflow="extendDomain" stroke="#bf4c0a" strokeDasharray="4 4" label={{ value: `ნორმა ≥ ${num(normMin, 2)}`, fontSize: 12, fill: '#bf4c0a', position: 'insideBottomRight' }} />
            )}
            <Line type="monotone" dataKey="value" stroke="#2b5e6c" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </section>
  )
}

function LossesCard({ cid }) {
  const [group, setGroup] = useState('line')
  const { data } = usePoll(
    () => api.analytics(cid, 'losses_by', { group_by: group, days: DAYS }).then((rows) => ({ group, rows })),
    [cid, group],
  )
  const rows = data?.group === group ? data.rows : null
  const total = rows?.reduce((s, r) => s + r.impact_gel, 0) ?? 0
  return (
    <section className="min-w-0 rounded border border-concrete-300 bg-white p-4">
      <div className="mb-3 grid gap-2">
        <h2 className="font-bold">დანაკარგი · {DAYS} დღე{rows ? ` · ${gel(total)}` : ''}</h2>
        <Switch label="დაჯგუფება" options={LOSS_GROUPS} value={group} onChange={setGroup} />
      </div>
      {!rows ? (
        <p className="text-sm text-concrete-500">იტვირთება…</p>
      ) : (
        <Bars
          empty="დანაკარგი არ დაფიქსირებულა."
          items={rows.map((l) => ({ key: l.key, label: l.label, value: l.impact_gel, text: gel(l.impact_gel), sub: `${l.count} გადახრა` }))}
        />
      )}
    </section>
  )
}

export default function Dashboard({ cid, go }) {
  const { data, error } = usePoll(() => load(cid), [cid])
  // Alerts seen on the first load are "old"; anything arriving later is highlighted (stage moment).
  const seen = useRef(null)
  const fresh = useRef(new Map()) // alert id -> time it arrived
  const FRESH_MS = 60_000
  if (data) {
    const ids = data.alerts.map((a) => a.id)
    if (seen.current == null) seen.current = new Set(ids)
    for (const id of ids) {
      if (!seen.current.has(id)) {
        seen.current.add(id)
        fresh.current.set(id, Date.now())
      }
    }
  }

  if (error) return <p className="text-red-700">{error}</p>
  if (!data) return <p className="text-concrete-500">იტვირთება…</p>
  const { config, report, alerts, stock, prs, orders, downtime } = data
  const pending = prs.filter((p) => p.status === 'pending').length
  const low = stock.filter((s) => s.below_min).length
  const output = report.output.map((o) => `${num(o.qty, 0)} ${o.unit}`).join(' · ') || '—'
  const lateOrders = orders?.filter((o) => o.status === 'late').length ?? 0
  const activeOrders = orders?.filter((o) => o.status !== 'done').length ?? 0
  const downtimeTotal = downtime.reduce((s, d) => s + d.hours, 0)
  const isFresh = (a) => Date.now() - (fresh.current.get(a.id) ?? 0) < FRESH_MS
  const freshShown = alerts.filter(isFresh).length

  return (
    <div className="grid gap-6">
      <div className={`grid grid-cols-2 gap-3 ${orders ? 'md:grid-cols-3 lg:grid-cols-5' : 'md:grid-cols-4'}`}>
        <Tile label="დღევანდელი გამოშვება" value={output} />
        <Tile label="დღეს ნორმიდან გადახრა" value={gel(report.impact_gel_total)} tone={report.impact_gel_total > 0 ? 'bad' : null} />
        <Tile label="დასამტკიცებელი შესყიდვა" value={pending} tone={pending ? 'bad' : null} onClick={go && pending ? () => go('approvals') : undefined} />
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
        <TrendCard cid={cid} config={config} />
        <LossesCard cid={cid} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="min-w-0 rounded border border-concrete-300 bg-white p-4 lg:col-span-2">
          <h2 className="mb-3 flex flex-wrap items-center gap-2 font-bold">
            ბოლო გაფრთხილებები
            {freshShown > 0 && (
              <span className="rounded bg-signal px-2 py-0.5 text-xs font-medium text-white">{freshShown} ახალი</span>
            )}
          </h2>
          <AlertList alerts={alerts} highlight={isFresh} />
        </section>
        <section className="min-w-0 rounded border border-concrete-300 bg-white p-4">
          <h2 className="mb-3 font-bold">გაჩერების მიზეზები · {DAYS} დღე{downtime.length ? ` · ${num(downtimeTotal)} სთ` : ''}</h2>
          <Bars
            color="bg-amber-500"
            empty="გაჩერება არ დაფიქსირებულა."
            items={downtime.map((d) => ({ key: d.reason, label: d.reason, value: d.hours, text: `${num(d.hours)} სთ`, sub: `${d.count}-ჯერ` }))}
          />
        </section>
      </div>

      <section className="rounded border border-concrete-300 bg-white p-4">
        <h2 className="mb-3 font-bold">მარაგი</h2>
        <table className="w-full text-sm">
          <tbody>
            {stock.map((s) => (
              <tr key={s.material_id} className="border-b border-concrete-100 last:border-0">
                <td className="py-1.5 pr-2">{s.name}</td>
                <td className={`num whitespace-nowrap py-1.5 text-right ${s.below_min ? 'font-bold text-signal' : ''}`}>{num(s.qty, 0)} {s.unit}</td>
                <td className="num whitespace-nowrap py-1.5 pl-2 text-right text-concrete-500">ზღვარი {num(s.stock_min, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
