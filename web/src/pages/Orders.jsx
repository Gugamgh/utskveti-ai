import { motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { api, date, num } from '../api.js'
import usePoll from '../usePoll.js'
import { Loading } from '../components/ui.jsx'
import DateInput from '../components/DateInput.jsx'
import CountUp from '../components/CountUp.jsx'

// Customer orders with live progress (produced_qty is computed by the backend from confirmed output).

export const ORDER_STATUS = {
  open: { label: 'ღია', pill: 'bg-concrete-100 text-concrete-700', bar: '#6c6259' },
  in_progress: { label: 'მიმდინარე', pill: 'bg-teal-soft text-teal', bar: '#1d5c63' },
  done: { label: 'შესრულებული', pill: 'bg-[#d8f0dc] text-[#1f6b33]', bar: '#2f8f4a' },
  late: { label: 'აგვიანებს', pill: 'bg-[#ffe2d3] text-signal', bar: '#e0312a' },
}

// not late yet, but at today's pace it will miss the due date
const AT_RISK = { label: 'რისკის ქვეშ', pill: 'bg-hat/25 text-[#8a5a00] ring-1 ring-hat/60', bar: '#d99a00' }
const atRisk = (o) => o.status !== 'done' && o.status !== 'late' && (forecast(o)?.overdue ?? 0) > 0

const inDays = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('sv-SE') // YYYY-MM-DD, local time
}

export default function Orders({ cid }) {
  const { data, error, refresh } = usePoll(async () => {
    const [config, orders] = await Promise.all([api.config(cid), api.orders(cid)])
    return { config, orders }
  }, [cid])
  const [showForm, setShowForm] = useState(false)

  if (error) return <p className="text-red-700">{error}</p>
  if (!data) return <Loading />
  const { config, orders } = data
  const sorted = [...orders].sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id)
  const late = orders.filter((o) => o.status === 'late').length
  const risky = orders.filter(atRisk).length

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display text-[32px] sm:text-[40px]">შეკვეთები</h1>
          <p className="mt-1 text-concrete-500">
            {orders.length} შეკვეთა
            {late > 0 && <span className="font-medium text-red-700"> · {late} აგვიანებს</span>}
            {risky > 0 && <span className="font-medium text-[#8a5a00]"> · {risky} რისკის ქვეშ</span>}
          </p>
        </div>
        {!showForm && (
          <button onClick={() => setShowForm(true)} className="min-h-11 rounded-xl bg-flame px-5 font-semibold text-concrete-900 hover:brightness-105">
            + ახალი შეკვეთა
          </button>
        )}
      </div>

      {showForm && (
        <OrderForm
          cid={cid}
          products={config.products}
          onDone={(saved) => { setShowForm(false); if (saved) refresh() }}
        />
      )}

      {sorted.length === 0 ? (
        <p className="text-concrete-500">შეკვეთები ჯერ არ არის.</p>
      ) : (
        <ul className="grid gap-3">
          {sorted.map((o, i) => <OrderRow key={o.id} o={o} i={i} />)}
        </ul>
      )}
    </div>
  )
}

// At the pace so far (output since the order was created), when will the rest be made?
function forecast(o) {
  if (o.status === 'done' || o.status === 'open') return null
  const start = new Date(`${o.created_at.slice(0, 10)}T00:00:00`)
  const today = new Date(`${new Date().toLocaleDateString('sv-SE')}T00:00:00`)
  const days = Math.max(1, Math.round((today - start) / 86_400_000) + 1)
  const perDay = o.produced_qty / days
  if (perDay <= 0) return null
  const finish = new Date(today)
  finish.setDate(finish.getDate() + Math.ceil((o.qty - o.produced_qty) / perDay))
  const iso = finish.toLocaleDateString('sv-SE')
  const overdue = Math.round((finish - new Date(`${o.due_date}T00:00:00`)) / 86_400_000)
  return { iso, overdue, perDay }
}

function OrderRow({ o, i }) {
  const reduce = useReducedMotion()
  const st = atRisk(o) ? AT_RISK : ORDER_STATUS[o.status] ?? ORDER_STATUS.open
  const pct = Math.max(0, Math.min(100, o.progress_pct))
  const moving = o.status === 'in_progress' || o.status === 'late'
  const fc = forecast(o)
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: reduce ? 0 : i * 0.05, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={`panel relative overflow-hidden p-4 sm:p-5 ${o.status === 'late' ? 'ring-2 ring-red-500/40' : st === AT_RISK ? 'ring-2 ring-hat/50' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="display break-words text-xl">{o.customer}</div>
          <div className="num mt-0.5 text-sm text-concrete-500">#{o.id} · {o.product_name} · {num(o.qty, 0)} {o.unit}</div>
        </div>
        <div className="flex items-center gap-3 text-right">
          <div>
            <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.pill}`}>{st.label}</span>
            <div className={`num mt-1 text-sm ${o.status === 'late' ? 'font-semibold text-red-700' : 'text-concrete-500'}`}>ვადა {date(o.due_date)}</div>
          </div>
          <div className="gauge w-20 text-4xl" style={{ color: st.bar }}><CountUp value={pct} format={(v) => `${num(v, 0)}%`} /></div>
        </div>
      </div>
      <div className="mt-4 h-4 overflow-hidden rounded-full bg-concrete-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <motion.div
          className="relative h-full overflow-hidden rounded-full"
          style={{ backgroundColor: st.bar }}
          initial={reduce ? false : { width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 1, delay: reduce ? 0 : 0.15 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
        >
          {moving && !reduce && (
            <motion.div
              className="absolute inset-y-0 -left-8 right-0 bg-[repeating-linear-gradient(135deg,rgb(255_255_255/0.18)_0_8px,transparent_8px_16px)]"
              animate={{ x: [0, 22.6] }}
              transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
            />
          )}
        </motion.div>
      </div>
      <div className="num mt-2 text-sm text-concrete-500">
        დამზადდა <b className="text-concrete-900">{num(o.produced_qty, 0)}</b> / {num(o.qty, 0)} {o.unit}
        {o.status !== 'done' && ` · დარჩა ${num(Math.max(0, o.qty - o.produced_qty), 0)} ${o.unit}`}
      </div>
      {fc && (
        <div className={`num mt-1 text-sm ${fc.overdue > 0 ? 'font-semibold text-red-700' : 'text-teal'}`}>
          ამ ტემპით ({num(fc.perDay, 0)} {o.unit}/დღე) დასრულდება {date(fc.iso)}
          {fc.overdue > 0 ? ` — ვადას ${fc.overdue} დღით გადააცილებს` : ' — ვადაში ჯდება'}
        </div>
      )}
    </motion.li>
  )
}

function OrderForm({ cid, products, onDone }) {
  const [f, setF] = useState({ customer: '', product: products[0]?.id ?? '', qty: '', due_date: inDays(7) })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const unit = products.find((p) => p.id === f.product)?.unit ?? ''
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const input = 'w-full rounded-xl border border-concrete-300 bg-white px-2 py-2 text-base'

  const submit = async (e) => {
    e.preventDefault()
    const qty = Number(String(f.qty).replace(/[\s ]/g, '').replace(',', '.'))
    if (!f.customer.trim() || !f.product || !f.due_date) return setErr('შეავსეთ ყველა ველი.')
    if (!Number.isFinite(qty) || qty <= 0) return setErr('რაოდენობა უნდა იყოს დადებითი რიცხვი.')
    setBusy(true)
    setErr(null)
    try {
      await api.createOrder(cid, { customer: f.customer.trim(), product: f.product, qty, due_date: f.due_date })
      onDone(true)
    } catch (e2) {
      setErr(`შენახვა ვერ მოხერხდა: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 panel p-4 sm:p-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label htmlFor="o-customer" className="mb-1 block text-sm font-medium">დამკვეთი</label>
        <input id="o-customer" className={input} value={f.customer} onChange={set('customer')} placeholder="შპს „…“" />
      </div>
      <div>
        <label htmlFor="o-product" className="mb-1 block text-sm font-medium">პროდუქტი</label>
        <select id="o-product" className={input} value={f.product} onChange={set('product')}>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="o-qty" className="mb-1 block text-sm font-medium">რაოდენობა</label>
        <div className="flex">
          <input id="o-qty" inputMode="decimal" className={`${input} num ${unit ? 'rounded-r-none' : ''}`} value={f.qty} onChange={set('qty')} />
          {unit && (
            <span className="flex shrink-0 items-center whitespace-nowrap rounded-r border border-l-0 border-concrete-300 bg-concrete-50 px-2 text-sm text-concrete-500">{unit}</span>
          )}
        </div>
      </div>
      <div>
        <label htmlFor="o-due" className="mb-1 block text-sm font-medium">ვადა</label>
        <DateInput id="o-due" className={input} value={f.due_date} onChange={(v) => setF((s) => ({ ...s, due_date: v }))} />
      </div>
      {err && <p className="rounded bg-red-100 p-3 text-sm text-red-800 sm:col-span-2">{err}</p>}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className="rounded-xl bg-concrete-900 px-5 py-2.5 font-medium text-white disabled:opacity-60">
          {busy ? 'ინახება…' : 'შეკვეთის დამატება'}
        </button>
        <button type="button" onClick={() => onDone(false)} className="rounded-xl border border-concrete-300 px-4 py-2">გაუქმება</button>
      </div>
    </form>
  )
}
