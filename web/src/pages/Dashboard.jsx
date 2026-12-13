import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Area, ComposedChart, CartesianGrid, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, date, gel, num } from '../api.js'
import AlertList from '../components/AlertList.jsx'
import CountUp from '../components/CountUp.jsx'
import Icon from '../components/Icon.jsx'
import IncidentBanner, { clock, elapsedMs } from '../components/IncidentBanner.jsx'
import Mascot from '../components/Mascot.jsx'
import WhatsAppDemo from '../components/WhatsAppDemo.jsx'
import { Bars, Button, Loading, Panel, Switch, VerifiedPill } from '../components/ui.jsx'
import usePoll from '../usePoll.js'

const DAYS = 14

async function load(cid) {
  const [config, report, alerts, stock, prs, orders, downtime, losses] = await Promise.all([
    api.config(cid),
    api.dailyReport(cid),
    api.alerts(cid, 8),
    api.stock(cid),
    api.purchaseRequests(cid),
    api.orders(cid).catch(() => null), // older backend without orders → tile hidden
    api.analytics(cid, 'downtime_reasons', { days: DAYS }),
    api.analytics(cid, 'losses_by', { group_by: 'line', days: DAYS }),
  ])
  return { config, report, alerts, stock, prs, orders, downtime, losses }
}

const LOSS_GROUPS = [
  { id: 'line', label: 'ხაზი' },
  { id: 'shift', label: 'ცვლა' },
  { id: 'product', label: 'პროდუქტი' },
  { id: 'metric', label: 'ნორმა' },
]

/* ---------- hero: the finding of the day, set large ---------- */

// the shift running right now, from the config's start/end times (handles shifts that cross midnight)
function currentShift(shifts = []) {
  const d = new Date()
  const now = d.getHours() * 60 + d.getMinutes()
  const min = (t) => { const [h, m] = (t ?? '').split(':').map(Number); return h * 60 + (m || 0) }
  return shifts.find((s) => {
    if (!s.start || !s.end) return false
    const a = min(s.start)
    const b = min(s.end)
    return a < b ? now >= a && now < b : now >= a || now < b
  })
}

// ticks once a second, only while something on screen is counting
function useNow(active) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

function LineCard({ line, norms, metrics, loss, share, incident, now, i }) {
  const reduce = useReducedMotion()
  const stopped = !!incident
  const ms = stopped ? elapsedMs(incident.started_at, now) : 0
  const lost = stopped ? (ms / 3_600_000) * (incident.cost_per_hour_gel ?? 0) : 0
  const hot = share >= 0.5 && loss > 0
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: reduce ? 0 : 0.15 + i * 0.08, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={`relative min-w-0 rounded-2xl border p-4 transition-colors duration-300 ${stopped ? 'border-[#e0312a] bg-[#7a1410]/45 shadow-[0_0_28px_rgb(224_49_42/0.35)]' : 'border-white/10 bg-white/5'}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="display text-xl text-white">{line.name}</span>
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${stopped ? 'text-[#ffb3a7]' : 'text-[#7fd6c4]'}`}>
          <span className="relative flex h-2 w-2">
            <span className={`live-ping absolute inline-flex h-full w-full rounded-full ${stopped ? 'bg-[#e0312a]' : 'bg-[#2fb39a]'}`} />
            <span className={`relative inline-flex h-2 w-2 rounded-full ${stopped ? 'bg-[#e0312a]' : 'bg-[#2fb39a]'}`} />
          </span>
          {stopped ? 'გაჩერებულია' : 'მუშაობს'}
        </span>
      </div>

      {stopped ? (
        <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <span className="gauge num text-3xl text-white">{clock(ms)}</span>
          <span className="gauge num text-3xl text-[#ffb08a]">{lost < 1000 ? `${num(lost, 2)} ₾` : gel(lost)}</span>
          {incident.reason && <span className="w-full truncate text-xs text-[#ffd9d2]">{incident.reason}</span>}
        </div>
      ) : (
        <p className="mt-1.5 truncate text-xs text-concrete-300">
          {norms.length
            ? norms.map((n) => {
                const m = metrics.find((x) => x.id === n.metric)
                const v = n.max != null ? `≤ ${num(n.max, 2)}` : `≥ ${num(n.min, 2)}`
                return `${m?.label ?? n.metric} ${v}${m?.unit ? ` ${m.unit}` : ''}`
              }).join(' · ')
            : 'ნორმა არ არის მითითებული'}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-concrete-500">{DAYS} დღე:</span>
        <span className={`num rounded-full px-2 py-0.5 font-semibold ${hot ? 'bg-hat/20 text-hat ring-1 ring-hat/40' : 'bg-white/10 text-concrete-100'}`}>
          {loss > 0 ? `${gel(loss)} დანაკარგი` : 'დანაკარგი არ არის'}
        </span>
        {hot && <span className="num font-semibold text-hat">ჯამის {num(share * 100, 0)}%</span>}
      </div>
    </motion.li>
  )
}

function LineStrip({ config, losses, incidents }) {
  const now = useNow(incidents.length > 0)
  const lines = config.lines ?? []
  if (!lines.length) return null
  const week = losses.reduce((s, r) => s + r.impact_gel, 0)
  // norms that apply to a line: its own first, then factory-wide; two are enough for a card
  const normsFor = (id) => {
    const own = config.norms.filter((n) => n.line === id && !n.product)
    const all = config.norms.filter((n) => !n.line && !n.product && !own.some((o) => o.metric === n.metric))
    return [...own, ...all].slice(0, 2)
  }
  return (
    <ul className="relative grid gap-3 px-5 pb-6 sm:grid-cols-2 sm:px-8 sm:pb-8">
      {lines.map((l, i) => {
        const loss = losses.find((r) => r.key === l.id)?.impact_gel ?? 0
        return (
          <LineCard
            key={l.id}
            i={i}
            line={l}
            norms={normsFor(l.id)}
            metrics={config.metrics}
            loss={loss}
            share={week ? loss / week : 0}
            incident={incidents.find((x) => x.line === l.id)}
            now={now}
          />
        )
      })}
    </ul>
  )
}

function Hero({ config, report, losses, alerts, incidents, pending, lateOrders, low, go }) {
  const reduce = useReducedMotion()
  const loss = report.impact_gel_total
  const empty = report.records === 0
  const week = losses.reduce((s, r) => s + r.impact_gel, 0)
  const worst = [...losses].sort((a, b) => b.impact_gel - a.impact_gel)[0]
  const critical = alerts.some((a) => a.severity === 'critical' && a.created_at?.slice(0, 10) === report.date)
  const mood = incidents.length || critical ? 'critical' : empty ? 'calm' : loss > 0 ? 'alert' : 'calm'
  const shift = currentShift(config.shifts)
  const output = report.output.map((o) => `${num(o.qty, 0)} ${o.unit}`).join(' · ')

  // the day's loss grew while the director watches: one kick of the number, the mascot jolts
  const prevLoss = useRef(loss)
  const [kick, setKick] = useState(0)
  useEffect(() => {
    if (loss > prevLoss.current + 0.5) setKick((k) => k + 1)
    prevLoss.current = loss
  }, [loss])

  const headline = empty
    ? shift ? `საამქრო მუშაობს · ${shift.name}` : 'საამქრო მზადაა'
    : loss > 0
      ? 'დღეს ნორმიდან გადახრამ დაგვიჯდა'
      : 'დღეს ყველა მაჩვენებელი ნორმაშია'

  return (
    <section className="relative overflow-hidden rounded-[28px] bg-concrete-900 text-white">
      {/* warm furnace glow + a slow conveyor of hazard stripes along the bottom */}
      <div className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-[radial-gradient(closest-side,rgb(255_106_43/0.38),transparent)]" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgb(29_92_99/0.5),transparent)]" />
      <div className="absolute inset-x-0 bottom-0 h-2 overflow-hidden opacity-80">
        <motion.div
          className="h-full w-[200%] bg-[repeating-linear-gradient(135deg,#f2b705_0_14px,#1a1411_14px_28px)]"
          animate={reduce ? undefined : { x: ['0%', '-50%'] }}
          transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}
        />
      </div>

      <div className="relative grid gap-6 p-5 pb-8 sm:p-8 sm:pb-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-concrete-300">
            <span className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-[#2fb39a]" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#2fb39a]" />
            </span>
            ონლაინ · {date(report.date)}{!empty && ` · ${report.records} ჩანაწერი`}
            </span>
            <VerifiedPill config={config} dark />
          </div>

          <h2 className="display mt-4 text-[28px] text-concrete-100 sm:text-[36px]">{headline}</h2>

          {!empty && (
            <motion.div
              key={kick}
              className={`gauge mt-2 origin-left text-[72px] sm:text-[104px] ${loss > 0 ? 'text-flame' : 'text-[#7fd6c4]'}`}
              initial={false}
              animate={kick && !reduce ? { scale: [1, 1.07, 1], textShadow: ['0 0 0 rgb(255 106 43 / 0)', '0 0 28px rgb(255 106 43 / 0.55)', '0 0 0 rgb(255 106 43 / 0)'] } : undefined}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            >
              <CountUp value={loss} format={(v) => gel(Math.round(v))} />
            </motion.div>
          )}

          {empty ? (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button variant="flame" onClick={() => go?.('new-record')}><Icon name="plus" /> ჩანაწერის დამატება</Button>
              <span className="text-sm text-concrete-500">დღეს 0 ჩანაწერი · ველოდებით ცვლის ანგარიშს</span>
            </div>
          ) : (
            <p className="mt-3 max-w-xl text-concrete-300">
              {output && <>დღევანდელი გამოშვება: <b className="num text-white">{output}</b>. </>}
              {report.downtime_hours > 0 && <>გაჩერება <b className="num text-white">{downtime(report.downtime_hours)}</b>.</>}
            </p>
          )}

          {worst && worst.impact_gel > 0 && (
            <p className="mt-5 max-w-xl border-l-2 border-flame pl-3 text-sm text-concrete-300">
              ბოლო {DAYS} დღეში დანაკარგი <b className="text-white"><CountUp value={week} format={(v) => gel(Math.round(v))} /></b>, აქედან{' '}
              <b className="text-white">{worst.label}</b> — <b className="text-flame"><CountUp value={(worst.impact_gel / (week || 1)) * 100} format={(v) => `${num(v, 0)}%`} /></b>.
            </p>
          )}
        </div>

        {empty ? (
          <div className="relative justify-self-center md:-my-2">
            <WhatsAppDemo />
            <div className="absolute -left-16 bottom-16 hidden md:block"><Mascot mood={mood} size={80} /></div>
          </div>
        ) : (
          <div className="hidden justify-self-center md:block">
            <Mascot mood={mood} size={190} nudge={kick} />
          </div>
        )}
      </div>

      <LineStrip config={config} losses={losses} incidents={incidents} />

      {/* action strip */}
      <div className="relative grid grid-cols-1 border-t border-white/10 sm:grid-cols-3">
        {[
          { n: pending, label: 'შესყიდვა ელის დამტკიცებას', to: 'approvals' },
          { n: lateOrders, label: 'შეკვეთა აგვიანებს', to: 'orders' },
          { n: low, label: 'ნედლეული ზღვარს ქვემოთ', to: null },
        ].map((a, i) => {
          const Tag = a.to ? 'button' : 'div'
          return (
            <Tag
              key={a.label}
              onClick={a.to ? () => go?.(a.to) : undefined}
              className={`group flex items-center gap-3 px-5 py-4 text-left sm:px-8 ${i ? 'border-t border-white/10 sm:border-l sm:border-t-0' : ''} ${a.to ? 'hover:bg-white/5' : ''}`}
            >
              <span className={`gauge text-4xl ${a.n ? 'text-flame' : 'text-concrete-500'}`}>{a.n}</span>
              <span className={`min-w-0 flex-1 text-sm leading-snug ${a.n ? 'text-white' : 'text-concrete-500'}`}>{a.label}</span>
              {a.to && <Icon name="arrowUp" size={18} className="rotate-45 text-concrete-500 transition group-hover:text-flame" />}
            </Tag>
          )
        })}
      </div>
    </section>
  )
}

/* ---------- trend ---------- */

function configNorm(config, metric) {
  const n = config.norms.find((x) => x.metric === metric && !x.line && !x.product)
  return { max: n?.max ?? null, min: n?.min ?? null }
}

function ChartTip({ active, payload, label, m, normMax, normMin }) {
  if (!active || !payload?.length) return null
  const v = payload.find((p) => p.dataKey === 'value')?.value
  if (v == null) return null
  const over = (normMax != null && v > normMax) || (normMin != null && v < normMin)
  return (
    <div className="rounded-xl bg-concrete-900 px-3 py-2 text-sm text-white shadow-lg">
      <div className="text-xs text-concrete-300">{date(label)}</div>
      <div className="gauge text-2xl">{num(v, 2)}<span className="ml-1 text-sm font-normal text-concrete-300">{m?.unit}</span></div>
      {over && <div className="text-xs text-flame">ნორმის მიღმა</div>}
    </div>
  )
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
  const current = trend?.metric === metric ? trend : null
  const normMax = current?.norm_max ?? fallback.max
  const normMin = current?.norm_min ?? fallback.min
  const unit = m?.unit && !m.label.includes(m.unit) ? `, ${m.unit}` : ''
  const isOver = (v) => (normMax != null && v > normMax) || (normMin != null && v < normMin)
  const overDays = current?.points.filter((p) => isOver(p.value)).length ?? 0

  const lastDate = current?.points.at(-1)?.date
  const Dot = ({ cx, cy, payload }) => {
    if (cx == null || cy == null) return null
    const bad = isOver(payload.value)
    return (
      <g>
        {/* today's point over the norm keeps a slow ring: that is where to look */}
        {bad && payload.date === lastDate && <circle cx={cx} cy={cy} r={5} fill="none" stroke="#ff6a2b" strokeWidth={2} className="dot-ring" />}
        <circle cx={cx} cy={cy} r={bad ? 5 : 3.5} fill={bad ? '#ff6a2b' : '#1d5c63'} stroke="#f8f6f3" strokeWidth={2} />
      </g>
    )
  }

  return (
    <Panel
      className="lg:col-span-2"
      delay={0.05}
      title={<>{m?.label}{unit}</>}
      aside={current && current.points.length > 0 && (
        <span className={`rounded-full px-3 py-1 text-sm ${overDays ? 'bg-[#ffe2d3] text-signal' : 'bg-teal-soft text-teal'}`}>
          {overDays ? `${overDays} დღე ნორმის მიღმა` : 'ყველა დღე ნორმაშია'}
        </span>
      )}
    >
      <div className="-mt-1 mb-4">
        <Switch scroll id="metric" label="მაჩვენებელი" options={metrics.map((x) => ({ id: x.id, label: x.label }))} value={metric} onChange={setMetric} />
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {!current ? (
        <div className="h-[260px] animate-pulse rounded-xl bg-concrete-100" />
      ) : current.points.length === 0 ? (
        <div className="flex h-[260px] items-center justify-center text-sm text-concrete-500">ამ პერიოდში მონაცემი არ არის.</div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={current.points} margin={{ top: 18, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#1d5c63" stopOpacity={0.22} />
                <stop offset="1" stopColor="#1d5c63" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#e0d9d1" vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d) => `${d.slice(8, 10)}.${d.slice(5, 7)}`} fontSize={12} minTickGap={8} tickLine={false} axisLine={false} stroke="#6c6259" />
            <YAxis domain={['auto', 'auto']} tickFormatter={(v) => num(v, 2)} fontSize={12} width={52} tickLine={false} axisLine={false} stroke="#6c6259" />
            <Tooltip content={<ChartTip m={m} normMax={normMax} normMin={normMin} />} cursor={{ stroke: '#1a1411', strokeOpacity: 0.2 }} />
            {normMax != null && (
              <ReferenceLine y={normMax} ifOverflow="extendDomain" stroke="#c4470d" strokeDasharray="5 5" label={{ value: `ნორმა ≤ ${num(normMax, 2)}`, fontSize: 12, fill: '#c4470d', position: 'insideTopLeft' }} />
            )}
            {normMin != null && (
              <ReferenceLine y={normMin} ifOverflow="extendDomain" stroke="#c4470d" strokeDasharray="5 5" label={{ value: `ნორმა ≥ ${num(normMin, 2)}`, fontSize: 12, fill: '#c4470d', position: 'insideBottomLeft' }} />
            )}
            <Area type="monotone" dataKey="value" stroke="none" fill="url(#trendFill)" isAnimationActive animationDuration={1200} />
            <Line type="monotone" dataKey="value" stroke="#1d5c63" strokeWidth={2} dot={<Dot />} activeDot={{ r: 6, fill: '#1a1411', stroke: '#f8f6f3', strokeWidth: 2 }} isAnimationActive animationDuration={1200} animationEasing="ease-out" />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </Panel>
  )
}

/* ---------- losses ---------- */

function LossesCard({ cid }) {
  const [group, setGroup] = useState('line')
  const { data } = usePoll(
    () => api.analytics(cid, 'losses_by', { group_by: group, days: DAYS }).then((rows) => ({ group, rows })),
    [cid, group],
  )
  const rows = data?.group === group ? data.rows : null
  const total = rows?.reduce((s, r) => s + r.impact_gel, 0) ?? 0
  return (
    <Panel title={`დანაკარგი · ${DAYS} დღე`} delay={0.1} aside={rows && <span className="gauge text-2xl text-signal"><CountUp value={total} format={(v) => gel(Math.round(v))} /></span>}>
      <div className="-mt-1 mb-5">
        <Switch scroll id="loss" label="დაჯგუფება" options={LOSS_GROUPS} value={group} onChange={setGroup} />
      </div>
      {!rows ? (
        <div className="h-40 animate-pulse rounded-xl bg-concrete-100" />
      ) : (
        <Bars
          key={group}
          empty="დანაკარგი არ დაფიქსირებულა."
          items={rows.map((l) => ({ key: l.key, label: l.label, value: l.impact_gel, text: gel(l.impact_gel), sub: `${l.count} გადახრა` }))}
        />
      )}
    </Panel>
  )
}

/* ---------- stock as silos ---------- */

function Silo({ s, i }) {
  const reduce = useReducedMotion()
  const cap = Math.max(s.qty, s.stock_min * 2.5, 1)
  const fill = Math.min(1, s.qty / cap)
  const minAt = Math.min(1, s.stock_min / cap)
  const color = s.below_min ? '#e0312a' : '#1d5c63'
  // refilled (purchase received) → one teal glow; dropped below the minimum → the threshold blinks once
  const prev = useRef(s)
  const [refill, setRefill] = useState(0)
  const [crossed, setCrossed] = useState(0)
  useEffect(() => {
    if (s.qty > prev.current.qty + 1e-9) setRefill((n) => n + 1)
    if (s.below_min && !prev.current.below_min) setCrossed((n) => n + 1)
    prev.current = s
  }, [s])
  return (
    <li className="flex min-w-0 flex-col items-center text-center">
      <div className="relative h-36 w-20" aria-hidden="true">
        <div className="absolute inset-x-1 top-0 h-4 rounded-t-[40px] bg-concrete-300" />
        {refill > 0 && !reduce && (
          <motion.div
            key={`r${refill}`}
            className="absolute inset-x-0 bottom-3 top-3 rounded-b-lg rounded-t-xl"
            initial={{ boxShadow: '0 0 0 0 rgb(29 92 99 / 0)' }}
            animate={{ boxShadow: ['0 0 0 0 rgb(29 92 99 / 0)', '0 0 0 7px rgb(29 92 99 / 0.35)', '0 0 0 0 rgb(29 92 99 / 0)'] }}
            transition={{ duration: 1.4 }}
          />
        )}
        <div className="absolute inset-x-0 bottom-3 top-3 overflow-hidden rounded-b-lg rounded-t-xl bg-concrete-100 ring-1 ring-concrete-300">
          <motion.div
            className="absolute inset-x-0 bottom-0"
            style={{ background: `linear-gradient(180deg, ${color}cc, ${color})` }}
            initial={reduce ? false : { height: 0 }}
            animate={{ height: `${fill * 100}%` }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 60, damping: 14, delay: refill ? 0 : 0.1 * i }}
          >
            {/* liquid surface: a slow wave riding on top of the fill */}
            <svg className="absolute -top-[5px] left-0 h-[6px] w-[200%]" viewBox="0 0 160 6" preserveAspectRatio="none">
              <motion.path
                d="M0 3 Q10 0 20 3 T40 3 T60 3 T80 3 T100 3 T120 3 T140 3 T160 3 V6 H0 Z"
                fill={`${color}cc`}
                animate={reduce ? undefined : { x: [0, -40] }}
                transition={{ duration: 3.2 + i * 0.4, repeat: Infinity, ease: 'linear' }}
              />
            </svg>
          </motion.div>
          <div className="absolute inset-y-0 left-1.5 w-1.5 rounded-full bg-white/35" />
          <motion.div
            key={`c${crossed}`}
            className={`absolute inset-x-0 border-t-2 border-dashed ${s.below_min ? 'border-[#e0312a]' : 'border-concrete-900/60'}`}
            style={{ bottom: `${minAt * 100}%` }}
            initial={false}
            animate={crossed && !reduce ? { opacity: [1, 0.1, 1, 0.1, 1] } : undefined}
            transition={{ duration: 1.2 }}
          />
        </div>
        <div className="absolute bottom-0 left-2 h-3 w-1.5 rounded-b bg-concrete-500" />
        <div className="absolute bottom-0 right-2 h-3 w-1.5 rounded-b bg-concrete-500" />
      </div>
      <div className="mt-2 text-sm font-semibold text-concrete-900">{s.name}</div>
      <div className={`gauge text-xl ${s.below_min ? 'text-red-700' : 'text-concrete-900'}`}>{num(s.qty, 0)} {s.unit}</div>
      <div className={`num text-xs ${s.below_min ? 'font-semibold text-red-700' : 'text-concrete-500'}`}>ზღვარი {num(s.stock_min, 0)}{s.below_min ? ' · ნაკლებია' : ''}</div>
    </li>
  )
}

/* ---------- page ---------- */

// under an hour in minutes: a 40-second breakdown is 0,01 h and would read „0 სთ“
const downtime = (h) => {
  const min = h * 60
  if (min < 1) return '<1 წთ'
  return min < 60 ? `${Math.round(min)} წთ` : `${num(h)} სთ`
}

export default function Dashboard({ cid, go }) {
  const { data, error } = usePoll(() => load(cid), [cid])
  const [incidents, setIncidents] = useState([]) // active stops, shared by the red banner and the line cards
  useEffect(() => setIncidents([]), [cid])
  // Alerts seen on the first load are "old"; anything arriving later is highlighted (stage moment).
  const seen = useRef(null)
  const fresh = useRef(new Map())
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

  if (error) return <p className="rounded-xl bg-red-100 p-3 text-red-800">{error}</p>
  if (!data) return <Loading />
  const { config, report, alerts, stock, prs, orders, downtime, losses } = data
  const pending = prs.filter((p) => p.status === 'pending').length
  const low = stock.filter((s) => s.below_min).length
  const lateOrders = orders?.filter((o) => o.status === 'late').length ?? 0
  const downtimeTotal = downtime.reduce((s, d) => s + d.hours, 0)
  const isFresh = (a) => Date.now() - (fresh.current.get(a.id) ?? 0) < FRESH_MS
  const freshShown = alerts.filter(isFresh).length

  return (
    <div className="grid gap-5 sm:gap-6">
      <IncidentBanner cid={cid} onActive={setIncidents} />
      <Hero config={config} incidents={incidents} report={report} losses={losses} alerts={alerts} pending={pending} lateOrders={lateOrders} low={low} go={go} />

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-3">
        <TrendCard cid={cid} config={config} />
        <LossesCard cid={cid} />
      </div>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          delay={0.15}
          title="ბოლო გაფრთხილებები"
          aside={freshShown > 0 && (
            <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-full bg-flame px-3 py-1 text-sm font-semibold text-concrete-900">
              {freshShown} ახალი
            </motion.span>
          )}
        >
          <AlertList alerts={alerts} highlight={isFresh} />
        </Panel>
        <Panel title="გაჩერების მიზეზები" delay={0.2} aside={downtime.length > 0 && <span className="gauge text-2xl text-concrete-900">{num(downtimeTotal)} სთ</span>}>
          <Bars
            color="bg-hat"
            empty="გაჩერება არ დაფიქსირებულა."
            items={downtime.map((d) => ({ key: d.reason, label: d.reason, value: d.hours, text: `${num(d.hours)} სთ`, sub: `${d.count}-ჯერ · ${DAYS} დღე` }))}
          />
        </Panel>
      </div>

      <Panel title="საწყობი" delay={0.25} aside={<span className="text-sm text-concrete-500">წყვეტილი ხაზი — მინიმალური ნაშთი</span>}>
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-x-4 gap-y-6">
          {stock.map((s, i) => <Silo key={s.material_id} s={s} i={i} />)}
        </ul>
      </Panel>
    </div>
  )
}
