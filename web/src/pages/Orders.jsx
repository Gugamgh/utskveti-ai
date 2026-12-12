import { useState } from 'react'
import { api, date, num } from '../api.js'
import usePoll from '../usePoll.js'
import DateInput from '../components/DateInput.jsx'

// Customer orders with live progress (produced_qty is computed by the backend from confirmed output).

export const ORDER_STATUS = {
  open: { label: 'ღია', pill: 'bg-concrete-100 text-concrete-500', bar: 'bg-concrete-500' },
  in_progress: { label: 'მიმდინარე', pill: 'bg-sky-100 text-sky-800', bar: 'bg-sky-700' },
  done: { label: 'შესრულებული', pill: 'bg-green-100 text-green-800', bar: 'bg-green-600' },
  late: { label: 'აგვიანებს', pill: 'bg-red-100 text-red-800', bar: 'bg-red-600' },
}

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
  if (!data) return <p className="text-concrete-500">იტვირთება…</p>
  const { config, orders } = data
  const sorted = [...orders].sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id)
  const late = orders.filter((o) => o.status === 'late').length

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">შეკვეთები</h1>
          <p className="text-sm text-concrete-500">
            {orders.length} შეკვეთა
            {late > 0 && <span className="font-medium text-red-700"> · {late} აგვიანებს</span>}
          </p>
        </div>
        {!showForm && (
          <button onClick={() => setShowForm(true)} className="rounded bg-concrete-900 px-4 py-2 font-medium text-white">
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
          {sorted.map((o) => <OrderRow key={o.id} o={o} />)}
        </ul>
      )}
    </div>
  )
}

function OrderRow({ o }) {
  const st = ORDER_STATUS[o.status] ?? ORDER_STATUS.open
  const pct = Math.max(0, Math.min(100, o.progress_pct))
  return (
    <li className={`rounded border bg-white p-4 ${o.status === 'late' ? 'border-red-300' : 'border-concrete-300'}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <div className="font-bold break-words">{o.customer}</div>
          <div className="num text-sm text-concrete-500">#{o.id} · {o.product_name} · {num(o.qty, 0)} {o.unit}</div>
        </div>
        <div className="text-right">
          <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${st.pill}`}>{st.label}</span>
          <div className={`num mt-1 text-sm ${o.status === 'late' ? 'font-medium text-red-700' : 'text-concrete-500'}`}>
            ვადა {date(o.due_date)}
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-3 flex-1 overflow-hidden rounded bg-concrete-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-3 rounded ${st.bar}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="num w-14 text-right text-sm font-bold">{num(pct, 0)}%</span>
      </div>
      <div className="num mt-1 text-xs text-concrete-500">
        დამზადდა {num(o.produced_qty, 0)} / {num(o.qty, 0)} {o.unit}
        {o.status !== 'done' && ` · დარჩა ${num(Math.max(0, o.qty - o.produced_qty), 0)} ${o.unit}`}
      </div>
    </li>
  )
}

function OrderForm({ cid, products, onDone }) {
  const [f, setF] = useState({ customer: '', product: products[0]?.id ?? '', qty: '', due_date: inDays(7) })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const unit = products.find((p) => p.id === f.product)?.unit ?? ''
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const input = 'w-full rounded border border-concrete-300 bg-white px-2 py-2 text-base'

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
    <form onSubmit={submit} noValidate className="grid gap-4 rounded border border-concrete-300 bg-white p-4 sm:grid-cols-2">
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
        <button type="submit" disabled={busy} className="rounded bg-concrete-900 px-4 py-2 font-medium text-white disabled:opacity-60">
          {busy ? 'ინახება…' : 'შეკვეთის დამატება'}
        </button>
        <button type="button" onClick={() => onDone(false)} className="rounded border border-concrete-300 px-4 py-2">გაუქმება</button>
      </div>
    </form>
  )
}
