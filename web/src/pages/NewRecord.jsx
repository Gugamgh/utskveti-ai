import { useEffect, useState } from 'react'
import { api, date, fieldError, num } from '../api.js'
import Mascot from '../components/Mascot.jsx'
import { RECORD_SAVED } from '../useFactoryPulse.js'
import AlertList from '../components/AlertList.jsx'
import DateInput from '../components/DateInput.jsx'

// Manual shift report, generated from config.report_fields — works for any company.
// Flow: edit → (check warnings → "სწორია?") → save → show alerts + purchase requests.

const today = () => new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD in local time

const ERRORS = { required: fieldError('required'), not_a_number: fieldError('not a number') }

// "14 200,5" / "14200.5" -> 14200.5 ; "" -> null ; junk -> NaN
const parseNum = (s) => {
  const t = String(s ?? '').replace(/[\s  ]/g, '').replace(',', '.')
  return t === '' ? null : Number(t)
}

const isRequired = (f) => f.required !== false

function Field({ f, config, value, onChange, error, warning }) {
  const id = `f-${f.key}`
  const border = error ? 'border-red-600' : warning ? 'border-amber-500 bg-amber-50' : 'border-concrete-300'
  const base = `w-full rounded-xl border ${border} bg-white px-2 py-2 text-base`
  let input
  if (f.type === 'ref' || f.type === 'enum') {
    const options = f.type === 'ref'
      ? (config[f.ref] ?? []).map((e) => ({ value: e.id, label: e.name }))
      : (f.options ?? []).map((o) => ({ value: o, label: o }))
    input = (
      <select id={id} className={base} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">{isRequired(f) ? 'აირჩიეთ…' : '—'}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )
  } else if (f.type === 'number') {
    input = (
      <div className="flex items-stretch">
        <input
          id={id}
          className={`${base} num ${f.unit ? 'rounded-r-none' : ''}`}
          inputMode="decimal"
          autoComplete="off"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
        {f.unit && (
          <span className="flex shrink-0 items-center whitespace-nowrap rounded-r border border-l-0 border-concrete-300 bg-concrete-50 px-2 text-sm text-concrete-500">
            {f.unit}
          </span>
        )}
      </div>
    )
  } else {
    input = <textarea id={id} rows={2} className={base} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
  }

  return (
    <div className={f.type === 'text' ? 'sm:col-span-2' : ''}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {f.label}
        {isRequired(f) && <span className="text-signal"> *</span>}
      </label>
      {input}
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
      {!error && warning && <p className="mt-1 text-sm text-amber-800">{warning}</p>}
      {!error && !warning && f.hint && <p className="mt-1 text-xs text-concrete-500">{f.hint}</p>}
    </div>
  )
}

export default function NewRecord({ cid }) {
  const [config, setConfig] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [form, setForm] = useState({})
  const [meta, setMeta] = useState({ shift_date: today(), author: '' })
  const [errors, setErrors] = useState({}) // key -> Georgian message
  const [warnings, setWarnings] = useState(null) // null = not checked yet; [] = checked, fine
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [result, setResult] = useState(null)

  useEffect(() => {
    api.config(cid).then(setConfig, (e) => setLoadError(e.message))
  }, [cid])

  if (loadError) return <p className="text-red-700">{loadError}</p>
  if (!config) return <p className="text-concrete-500">იტვირთება…</p>

  const fields = config.report_fields
  const labelOf = Object.fromEntries(fields.map((f) => [f.key, f.label]))

  const set = (key, v) => {
    setForm((s) => ({ ...s, [key]: v }))
    setErrors((s) => ({ ...s, [key]: undefined }))
    setWarnings(null) // values changed → check again before saving
  }

  // Client-side validation; returns {values} or null after setting errors.
  const collect = () => {
    const values = {}
    const errs = {}
    for (const f of fields) {
      const raw = form[f.key]
      if (f.type === 'number') {
        const n = parseNum(raw)
        if (n == null) { if (isRequired(f)) errs[f.key] = ERRORS.required }
        else if (!Number.isFinite(n)) errs[f.key] = ERRORS.not_a_number
        else values[f.key] = n
      } else {
        const v = typeof raw === 'string' ? raw.trim() : raw
        if (!v) { if (isRequired(f)) errs[f.key] = ERRORS.required }
        else values[f.key] = v
      }
    }
    setErrors(errs)
    return Object.keys(errs).length ? null : values
  }

  const save = async (values) => {
    setBusy(true)
    setSaveError(null)
    try {
      const extra = { shift_date: meta.shift_date || undefined, author: meta.author.trim() || undefined }
      setResult(await api.createRecord(cid, values, extra))
      window.dispatchEvent(new Event(RECORD_SAVED))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      if (e.fieldErrors) {
        setErrors(Object.fromEntries(e.fieldErrors.map((fe) => [fe.key, fieldError(fe.error)])))
        setSaveError('შეასწორეთ მონიშნული ველები.')
      } else {
        setSaveError(`შენახვა ვერ მოხერხდა: ${e.message}`)
      }
      setWarnings(null)
    } finally {
      setBusy(false)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    const values = collect()
    if (!values) return
    if (!meta.shift_date) return setSaveError('მიუთითეთ სწორი თარიღი (დდ.თთ.წწწწ).')
    setSaveError(null)
    if (warnings?.length) return save(values) // user confirmed "სწორია"
    setBusy(true)
    let found = []
    try {
      found = (await api.checkRecord(cid, values)).warnings ?? []
    } catch {
      found = [] // check unavailable → save without it rather than block the operator
    }
    setBusy(false)
    if (found.length) {
      setWarnings(found)
      return
    }
    save(values)
  }

  const reset = () => {
    // keep date, author, line and shift: the next report is usually from the same place
    const keep = Object.fromEntries(
      fields.filter((f) => f.type === 'ref' && f.ref !== 'products').map((f) => [f.key, form[f.key]]),
    )
    setForm(keep)
    setErrors({})
    setWarnings(null)
    setSaveError(null)
    setResult(null)
  }

  if (result) return <Saved result={result} config={config} labelOf={labelOf} onNew={reset} />

  const warnOf = Object.fromEntries((warnings ?? []).map((w) => [w.key, w.message]))

  return (
    <form onSubmit={submit} className="mx-auto grid max-w-3xl gap-5" noValidate>
      <div>
        <h1 className="display text-[32px] sm:text-[40px]">ახალი ჩანაწერი</h1>
        <p className="mt-1.5 text-concrete-500">ცვლის ანგარიში ხელით — როცა WhatsApp ბოტი მიუწვდომელია.</p>
      </div>

      <section className="grid gap-4 panel p-4 sm:p-5 sm:grid-cols-2">
        <div>
          <label htmlFor="f-shift-date" className="mb-1 block text-sm font-medium">თარიღი</label>
          <DateInput
            id="f-shift-date"
            className="w-full rounded-xl border border-concrete-300 bg-white px-2 py-2 text-base"
            value={meta.shift_date}
            max={today()}
            onChange={(v) => setMeta((m) => ({ ...m, shift_date: v }))}
          />
        </div>
        <div>
          <label htmlFor="f-author" className="mb-1 block text-sm font-medium">ოპერატორი</label>
          <input
            id="f-author"
            className="w-full rounded-xl border border-concrete-300 bg-white px-2 py-2 text-base"
            autoComplete="name"
            value={meta.author}
            onChange={(e) => setMeta((m) => ({ ...m, author: e.target.value }))}
          />
        </div>
      </section>

      <section className="grid gap-4 panel p-4 sm:p-5 sm:grid-cols-2">
        {fields.map((f) => (
          <Field
            key={f.key}
            f={f}
            config={config}
            value={form[f.key]}
            onChange={(v) => set(f.key, v)}
            error={errors[f.key]}
            warning={warnOf[f.key]}
          />
        ))}
        <p className="text-xs text-concrete-500 sm:col-span-2"><span className="text-signal">*</span> სავალდებულო ველი</p>
      </section>

      {warnings?.length > 0 && (
        <section className="rounded-xl border border-amber-500 bg-amber-50 p-4" role="alert">
          <h2 className="font-bold text-amber-900">სწორია?</h2>
          <p className="mb-2 text-sm text-amber-900">ეს რიცხვები ჩვეულებრივზე ძალიან განსხვავდება:</p>
          <ul className="mb-1 list-disc pl-5 text-sm text-amber-900">
            {warnings.map((w) => (
              <li key={w.key}>
                {w.message ?? `${labelOf[w.key] ?? w.key}: ${num(w.value)} (ჩვეულებრივ ${num(w.expected_min)}–${num(w.expected_max)})`}
              </li>
            ))}
          </ul>
          <p className="text-sm text-amber-900">შეასწორეთ ველი ან დაადასტურეთ, რომ სწორია.</p>
        </section>
      )}

      {saveError && <p className="rounded bg-red-100 p-3 text-red-800">{saveError}</p>}

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={busy}
          className={`rounded-xl px-4 py-2.5 font-medium text-white disabled:opacity-60 ${warnings?.length ? 'bg-amber-700' : 'bg-concrete-900'}`}
        >
          {busy ? 'მოწმდება…' : warnings?.length ? 'დიახ, სწორია — შენახვა' : 'შენახვა'}
        </button>
      </div>
    </form>
  )
}

function Saved({ result, config, labelOf, onNew }) {
  const { record, alerts, purchase_requests: prs } = result
  const names = Object.fromEntries(
    ['lines', 'products', 'shifts'].map((r) => [r, Object.fromEntries((config[r] ?? []).map((e) => [e.id, e.name]))]),
  )
  const show = (f, v) => (f.type === 'ref' ? names[f.ref]?.[v] ?? v : f.type === 'number' ? `${num(v, 2)}${f.unit ? ` ${f.unit}` : ''}` : v)
  const metricUnit = Object.fromEntries(config.metrics.map((m) => [m.id, m]))

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <div className="flex items-center gap-4 overflow-hidden rounded-[28px] bg-teal p-5 text-white sm:p-6">
        <Mascot mood="happy" size={88} />
        <div className="min-w-0">
          <h1 className="display text-[28px] sm:text-[36px]">ჩანაწერი შენახულია</h1>
          <p className="num mt-1 text-sm text-teal-soft">#{record.id} · {date(record.shift_date)}{record.author ? ` · ${record.author}` : ''}</p>
        </div>
      </div>

      <section className="panel p-4 sm:p-5">
        <h2 className="display mb-3 text-xl">გაფრთხილებები</h2>
        <AlertList alerts={alerts} />
      </section>

      {prs.length > 0 && (
        <section className="panel p-4 sm:p-5">
          <h2 className="display mb-3 text-xl">ახალი შესყიდვის მოთხოვნა</h2>
          <ul className="grid gap-1 text-sm">
            {prs.map((p) => (
              <li key={p.id} className="num">#{p.id} · {p.material_name} — {num(p.qty, 0)} {p.unit} · დასამტკიცებელია</li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel p-4 sm:p-5">
        <h2 className="display mb-3 text-xl">შენახული მონაცემები</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {config.report_fields.filter((f) => record.values[f.key] != null).map((f) => (
            <div key={f.key} className="contents">
              <dt className="text-concrete-500">{labelOf[f.key]}</dt>
              <dd className="num break-words">{show(f, record.values[f.key])}</dd>
            </div>
          ))}
          {Object.entries(record.metrics ?? {}).filter(([, v]) => v != null).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-concrete-500">{metricUnit[k]?.label ?? k}</dt>
              <dd className="num font-medium">{num(v, 2)} {metricUnit[k]?.unit}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div>
        <button onClick={onNew} className="rounded-xl bg-concrete-900 px-5 py-2.5 font-medium text-white">
          კიდევ ერთი ჩანაწერი
        </button>
      </div>
    </div>
  )
}
