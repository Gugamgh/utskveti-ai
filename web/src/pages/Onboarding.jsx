import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import Mascot from '../components/Mascot.jsx'
import { AI_THINKING } from '../useFactoryPulse.js'
import { api, num } from '../api.js'

// Onboarding: describe the factory → AI drafts a CompanyConfig → „აი რა გავიგე“ review with inline edits → save.
// Raw JSON stays available behind a toggle.

const EXAMPLE = 'კაბელის ქარხანა გვაქვს: ადიდების და შეგრეხვის დანადგარი, ორი ექსტრუდერი. ვამზადებთ ВВГ 3x2.5 და 3x4 კაბელს. ვხარჯავთ სპილენძს და PVC გრანულას. ორი 12-საათიანი ცვლა. ხშირად ვჩერდებით გადაწყობის გამო.'

const TYPE_LABEL = { number: 'რიცხვი', text: 'ტექსტი', enum: 'სიიდან', ref: 'არჩევანი' }
const REF_LABEL = { lines: 'ხაზებიდან', products: 'პროდუქციიდან', shifts: 'ცვლებიდან' }
const ROLE_LABEL = { output: 'გამოშვება', downtime_hours: 'გაჩერების საათები', downtime_reason: 'გაჩერების მიზეზი' }

const base = 'min-w-0 rounded-xl border border-concrete-300 bg-white px-2 py-1.5 text-sm' // no width
const input = `w-full ${base}`
const numInput = `${input} num`

// "12,5" -> 12.5 ; "" -> null
const toNum = (s) => {
  const t = String(s).replace(/[\s ]/g, '').replace(',', '.')
  return t === '' ? null : Number.isFinite(Number(t)) ? Number(t) : null
}

// next free id like line_3
const nextId = (items, prefix) => {
  const used = new Set(items.map((i) => i.id))
  let n = items.length + 1
  while (used.has(`${prefix}_${n}`)) n++
  return `${prefix}_${n}`
}

// While the AI drafts: the parts of a factory config light up one after another.
const PARTS = ['ხაზები', 'პროდუქცია', 'ცვლები', 'ნედლეული', 'ველები', 'ნორმები']
function Assembling() {
  const reduce = useReducedMotion()
  return (
    <div className="relative flex flex-wrap gap-2" aria-live="polite" aria-label="AI აწყობს">
      {PARTS.map((p, i) => (
        <motion.span
          key={p}
          className="rounded-full bg-white/5 px-3 py-1 text-sm text-concrete-300 ring-1 ring-white/10"
          animate={reduce ? undefined : { backgroundColor: ['rgba(255,255,255,0.05)', 'rgba(242,183,5,0.35)', 'rgba(255,255,255,0.05)'], color: ['#d2cac0', '#ffffff', '#d2cac0'] }}
          transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.3 }}
        >
          {p}
        </motion.span>
      ))}
    </div>
  )
}

// cards of „აი რა გავიგე“ appear one after another, like parts being laid out
const STAGGER = { hidden: {}, show: { transition: { staggerChildren: 0.09 } } }
const ITEM = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } } }

function Card({ title, count, children, onAdd, addLabel }) {
  return (
    <motion.section variants={ITEM} className="min-w-0 panel p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="display text-xl">{title}{count != null && <span className="ml-1 font-normal text-concrete-500">({count})</span>}</h3>
        {onAdd && (
          <button type="button" onClick={onAdd} className="rounded-xl px-2 py-1 text-sm text-concrete-500 hover:bg-concrete-100">+ {addLabel}</button>
        )}
      </div>
      {children}
    </motion.section>
  )
}

function RemoveBtn({ onClick, label }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="shrink-0 rounded-xl px-2 text-lg leading-none text-concrete-500 hover:bg-red-50 hover:text-red-700">
      ×
    </button>
  )
}

function Aliases({ aliases }) {
  if (!aliases?.length) return null
  return <div className="mt-1 text-xs text-concrete-500">ასევე: {aliases.join(', ')}</div>
}

// Small number input that keeps what the user types ("0," etc.) until it parses.
function NumField({ value, onChange, label, suffix }) {
  const [text, setText] = useState(value == null ? '' : num(value, 4).replace(/ /g, ''))
  useEffect(() => {
    if (toNum(text) !== (value ?? null)) setText(value == null ? '' : num(value, 4).replace(/ /g, ''))
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="grid gap-0.5 text-xs text-concrete-500">
      {label}
      <span className="flex items-center gap-1">
        <input
          className={numInput}
          inputMode="decimal"
          value={text}
          onChange={(e) => { setText(e.target.value); onChange(toNum(e.target.value)) }}
        />
        {suffix && <span className="shrink-0 text-concrete-500">{suffix}</span>}
      </span>
    </label>
  )
}

function Review({ cfg, setCfg }) {
  // immutable update helpers
  const setTop = (k, v) => setCfg({ ...cfg, [k]: v })
  const setItem = (list, i, patch) => setTop(list, cfg[list].map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const removeItem = (list, i) => setTop(list, cfg[list].filter((_, j) => j !== i))

  const fieldLabel = Object.fromEntries(cfg.report_fields.map((f) => [f.key, f.label]))
  const metricOf = Object.fromEntries(cfg.metrics.map((m) => [m.id, m]))
  const nameOf = (list, id) => cfg[list]?.find((x) => x.id === id)?.name ?? id
  // formula with field keys replaced by their Georgian labels
  const readable = (formula) =>
    formula.replace(/[a-z_][a-z0-9_]*/gi, (k) => (fieldLabel[k] ? `[${fieldLabel[k]}]` : k)).replace(/\*/g, '×').replace(/\//g, '÷')

  const reduce = useReducedMotion()
  return (
    <motion.div className="grid gap-4" variants={STAGGER} initial={reduce ? false : 'hidden'} animate="show">
      <motion.section variants={ITEM} className="grid gap-3 panel p-4 sm:p-5 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          ქარხნის სახელი
          <input className={input} value={cfg.name ?? ''} onChange={(e) => setTop('name', e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">
          დარგი
          <input className={input} value={cfg.industry ?? ''} onChange={(e) => setTop('industry', e.target.value)} />
        </label>
        <p className="text-xs text-concrete-500 sm:col-span-2">id: <span className="font-mono">{cfg.id}</span> · ვალუტა: {cfg.currency ?? 'GEL'}</p>
      </motion.section>

      <motion.div className="grid gap-4 lg:grid-cols-2" variants={STAGGER}>
        <Card title="ხაზები / დანადგარები" count={cfg.lines.length} addLabel="ხაზი"
          onAdd={() => setTop('lines', [...cfg.lines, { id: nextId(cfg.lines, 'line'), name: '', aliases: [] }])}>
          <ul className="grid gap-2">
            {cfg.lines.map((l, i) => (
              <li key={l.id}>
                <div className="flex items-center gap-1">
                  <input className={input} value={l.name} placeholder="სახელი" onChange={(e) => setItem('lines', i, { name: e.target.value })} aria-label={`ხაზი ${i + 1}`} />
                  <RemoveBtn label="წაშლა" onClick={() => removeItem('lines', i)} />
                </div>
                <Aliases aliases={l.aliases} />
              </li>
            ))}
          </ul>
        </Card>

        <Card title="პროდუქცია" count={cfg.products.length} addLabel="პროდუქტი"
          onAdd={() => setTop('products', [...cfg.products, { id: nextId(cfg.products, 'product'), name: '', unit: cfg.products[0]?.unit ?? '', aliases: [] }])}>
          <ul className="grid gap-2">
            {cfg.products.map((p, i) => (
              <li key={p.id}>
                <div className="flex items-center gap-1">
                  <input className={input} value={p.name} placeholder="სახელი" onChange={(e) => setItem('products', i, { name: e.target.value })} aria-label={`პროდუქტი ${i + 1}`} />
                  <input className={`${base} w-16 shrink-0`} value={p.unit} placeholder="ერთ." onChange={(e) => setItem('products', i, { unit: e.target.value })} aria-label="ერთეული" />
                  <RemoveBtn label="წაშლა" onClick={() => removeItem('products', i)} />
                </div>
                <Aliases aliases={p.aliases} />
              </li>
            ))}
          </ul>
        </Card>

        <Card title="ცვლები" count={cfg.shifts.length}>
          <ul className="grid gap-2">
            {cfg.shifts.map((s, i) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <input className={`${base} flex-1 basis-32`} value={s.name} onChange={(e) => setItem('shifts', i, { name: e.target.value })} aria-label={`ცვლა ${i + 1}`} />
                <span className="num flex items-center gap-1 text-sm">
                  <input className={`${base} w-16`} value={s.start ?? ''} onChange={(e) => setItem('shifts', i, { start: e.target.value })} aria-label="დასაწყისი" />
                  –
                  <input className={`${base} w-16`} value={s.end ?? ''} onChange={(e) => setItem('shifts', i, { end: e.target.value })} aria-label="დასასრული" />
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="გაჩერების მიზეზები" count={cfg.downtime_reasons.length}>
          <ReasonChips reasons={cfg.downtime_reasons} onChange={(r) => setTop('downtime_reasons', r)} />
        </Card>
      </motion.div>

      <Card title="მასალები და მარაგი" count={cfg.materials.length}>
        <ul className="grid gap-3">
          {cfg.materials.map((m, i) => (
            <li key={m.id} className="grid gap-2 border-b border-concrete-100 pb-3 last:border-0 last:pb-0 sm:grid-cols-[1.5fr_0.6fr_1fr_1fr_1fr]">
              <label className="grid gap-0.5 text-xs text-concrete-500">
                მასალა
                <input className={input} value={m.name} onChange={(e) => setItem('materials', i, { name: e.target.value })} />
              </label>
              <label className="grid gap-0.5 text-xs text-concrete-500">
                ერთეული
                <input className={input} value={m.unit} onChange={(e) => setItem('materials', i, { unit: e.target.value })} />
              </label>
              <NumField label="ფასი" suffix={`₾/${m.unit}`} value={m.price_gel} onChange={(v) => setItem('materials', i, { price_gel: v })} />
              <NumField label="მინ. ნაშთი" suffix={m.unit} value={m.stock_min} onChange={(v) => setItem('materials', i, { stock_min: v })} />
              <NumField label="შესაკვეთი" suffix={m.unit} value={m.reorder_qty} onChange={(v) => setItem('materials', i, { reorder_qty: v })} />
            </li>
          ))}
        </ul>
      </Card>

      <Card title="ცვლის ანგარიშის ველები" count={cfg.report_fields.length}>
        <p className="mb-3 text-sm text-concrete-500">ოპერატორი ყოველ ცვლაზე ამას აგზავნის (WhatsApp-ში ან ვებ ფორმაში).</p>
        <ul className="grid gap-2">
          {cfg.report_fields.map((f, i) => (
            <li key={f.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-concrete-100 pb-2 last:border-0">
              <input className={`${base} flex-1 basis-40`} value={f.label} onChange={(e) => setItem('report_fields', i, { label: e.target.value })} aria-label={`ველი ${f.key}`} />
              {f.type === 'number' && (
                <input className={`${base} w-20`} value={f.unit ?? ''} placeholder="ერთ." onChange={(e) => setItem('report_fields', i, { unit: e.target.value })} aria-label="ერთეული" />
              )}
              <span className="rounded-xl bg-concrete-100 px-1.5 py-0.5 text-xs">
                {TYPE_LABEL[f.type] ?? f.type}{f.type === 'ref' ? ` ${REF_LABEL[f.ref] ?? f.ref}` : ''}
                {f.type === 'enum' && f.options?.length ? ` (${f.options.length})` : ''}
              </span>
              {f.consumes && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-800">ხარჯავს: {nameOf('materials', f.consumes)}</span>}
              {f.role && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-xs text-violet-800">{ROLE_LABEL[f.role] ?? f.role}</span>}
              <label className="ml-auto flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={f.required !== false} onChange={(e) => setItem('report_fields', i, { required: e.target.checked })} />
                სავალდებულო
              </label>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="მაჩვენებლები და ნორმები" count={cfg.norms.length}>
        <ul className="grid gap-3">
          {cfg.norms.map((n, i) => {
            const m = metricOf[n.metric]
            const scope = [n.line && nameOf('lines', n.line), n.product && nameOf('products', n.product)].filter(Boolean).join(', ')
            const isMin = n.min != null && n.max == null
            return (
              <li key={`${n.metric}-${i}`} className="grid gap-2 border-b border-concrete-100 pb-3 last:border-0 last:pb-0">
                <div className="text-sm">
                  <span className="font-medium">{m?.label ?? n.metric}</span>
                  {m?.unit && !m.label.includes(m.unit) && <span className="text-concrete-500">, {m.unit}</span>}
                  {scope && <span className="ml-1 rounded-xl bg-concrete-100 px-1.5 py-0.5 text-xs">მხოლოდ: {scope}</span>}
                  {m?.formula && <div className="mt-0.5 break-words text-xs text-concrete-500">= {readable(m.formula)}</div>}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {isMin ? (
                    <NumField label="ნორმა: არანაკლებ" suffix={m?.unit} value={n.min} onChange={(v) => setItem('norms', i, { min: v })} />
                  ) : (
                    <NumField label="ნორმა: არაუმეტეს" suffix={m?.unit} value={n.max} onChange={(v) => setItem('norms', i, { max: v })} />
                  )}
                  <NumField label="ზარალი ერთეულზე" suffix="₾" value={n.cost_per_unit_gel} onChange={(v) => setItem('norms', i, { cost_per_unit_gel: v ?? 0 })} />
                  {n.multiplier_field && (
                    <p className="col-span-2 self-end text-xs text-concrete-500 sm:col-span-1">× {fieldLabel[n.multiplier_field] ?? n.multiplier_field}</p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
        {cfg.metrics.some((m) => !cfg.norms.some((n) => n.metric === m.id)) && (
          <p className="mt-3 text-xs text-concrete-500">
            ნორმის გარეშე (მხოლოდ გრაფიკი): {cfg.metrics.filter((m) => !cfg.norms.some((n) => n.metric === m.id)).map((m) => m.label).join(', ')}
          </p>
        )}
      </Card>
    </motion.div>
  )
}

function ReasonChips({ reasons, onChange }) {
  const [text, setText] = useState('')
  const add = () => {
    const t = text.trim()
    if (t && !reasons.includes(t)) onChange([...reasons, t])
    setText('')
  }
  return (
    <div className="grid gap-2">
      <ul className="flex flex-wrap gap-1.5">
        {reasons.map((r) => (
          <li key={r} className="flex items-center rounded bg-amber-100 pl-2 text-sm text-amber-900">
            {r}
            <RemoveBtn label={`${r} — წაშლა`} onClick={() => onChange(reasons.filter((x) => x !== r))} />
          </li>
        ))}
      </ul>
      <div className="flex gap-1">
        <input className={input} value={text} placeholder="ახალი მიზეზი" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} aria-label="ახალი მიზეზი" />
        <button type="button" onClick={add} className="shrink-0 rounded-xl bg-concrete-100 px-3 text-sm hover:bg-concrete-300">დამატება</button>
      </div>
    </div>
  )
}

// The director never types an id: it comes from the description (Georgian → Latin), unique among the factories,
// so saving can never overwrite an existing one.
const LAT = { ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i', კ: 'k', ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'zh', რ: 'r', ს: 's', ტ: 't', უ: 'u', ფ: 'p', ქ: 'k', ღ: 'gh', ყ: 'q', შ: 'sh', ჩ: 'ch', ც: 'ts', ძ: 'dz', წ: 'ts', ჭ: 'ch', ხ: 'kh', ჯ: 'j', ჰ: 'h' }
const STOP = new Set(['da', 'aris', 'gvaqvs', 'gvakvs', 'chven', 'chveni', 'chvens', 'ert', 'erti', 'ori', 'sami', 'romelic', 'mkholod'])
function makeId(description, taken) {
  const words = description.toLowerCase().split('').map((ch) => LAT[ch] ?? ch).join('')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w))
  const base = (words.slice(0, 2).join('-') || 'factory').slice(0, 24).replace(/-+$/, '')
  const ids = new Set(taken.map((c) => c.id))
  let id = base
  for (let n = 2; ids.has(id); n += 1) id = `${base}-${n}`
  return id
}

export default function Onboarding({ onCompanySaved }) {
  const [description, setDescription] = useState(EXAMPLE)
  const [draft, setDraft] = useState(null) // { cfg, valid, errors, source }
  const [showJson, setShowJson] = useState(false)
  const [jsonText, setJsonText] = useState('')
  const [jsonError, setJsonError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [companies, setCompanies] = useState([])
  const [template, setTemplate] = useState('')

  useEffect(() => { api.companies().then(setCompanies, () => {}) }, [])
  const companyId = makeId(description, companies)

  const open = (cfg, valid, errors, source) => {
    setDraft({ cfg, valid, errors, source })
    setShowJson(false)
    setJsonError(null)
  }

  const generate = async () => {
    setBusy(true)
    setError(null)
    try {
      window.dispatchEvent(new CustomEvent(AI_THINKING, { detail: true }))
      const r = await api.onboardingDraft(description, companyId)
      open(r.config, r.valid, r.errors ?? [], 'ai')
    } catch (e) {
      setError(e.status === 503
        ? 'AI ახლა მიუწვდომელია. სცადეთ მოგვიანებით ან დაიწყეთ არსებული ქარხნიდან.'
        : e.message)
    } finally {
      setBusy(false)
      window.dispatchEvent(new CustomEvent(AI_THINKING, { detail: false }))
    }
  }

  // Fallback when AI is down: copy an existing company's config under the new id.
  const fromTemplate = async () => {
    if (!template) return
    setError(null)
    try {
      const cfg = await api.config(template)
      open({ ...cfg, id: makeId(cfg.name, companies), name: `${cfg.name} (ასლი)` }, true, [], 'template')
    } catch (e) {
      setError(e.message)
    }
  }

  const setCfg = (cfg) => setDraft((d) => ({ ...d, cfg }))

  const toggleJson = () => {
    if (!showJson) setJsonText(JSON.stringify(draft.cfg, null, 2))
    setJsonError(null)
    setShowJson((s) => !s)
  }

  const editJson = (text) => {
    setJsonText(text)
    try {
      setCfg(JSON.parse(text))
      setJsonError(null)
    } catch {
      setJsonError('JSON არასწორია — ცვლილება არ აისახა.')
    }
  }

  const save = async () => {
    setError(null)
    if (jsonError) return setError(jsonError)
    setBusy(true)
    try {
      await api.saveConfig(draft.cfg.id, draft.cfg)
      onCompanySaved(draft.cfg.id)
    } catch (e) {
      setError(`შენახვა ვერ მოხერხდა: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-5">
      <div className="max-w-3xl">
        <h1 className="display text-[32px] sm:text-[40px]">ახალი ქარხანა</h1>
        <p className="mt-1.5 text-concrete-500">
          ერთი სისტემა ნებისმიერი ქარხნისთვის: აღწერეთ ქარხანა ჩვეულებრივი ენით, AI ააწყობს ხაზებს, პროდუქციას,
          ცვლის ანგარიშის ველებს და ნორმებს. თქვენ ამოწმებთ და ინახავთ.
        </p>
      </div>

      <section className="relative grid gap-4 overflow-hidden rounded-[28px] bg-concrete-900 p-5 text-white sm:p-7">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgb(255_106_43/0.3),transparent)]" />
        <div className="relative flex items-center gap-3">
          <Mascot mood={busy && !draft ? 'thinking' : 'calm'} size={64} />
          <p className="display text-2xl">მომიყევით თქვენი ქარხნის შესახებ</p>
        </div>
        <label className="relative grid gap-1 text-sm text-concrete-300">
          ქარხნის აღწერა
          <textarea id="description" rows={5} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-base leading-relaxed text-white" value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="relative flex flex-wrap items-center gap-3">
          <button disabled={busy} onClick={generate} className="min-h-11 rounded-xl bg-flame px-5 font-semibold text-concrete-900 disabled:opacity-50">
            {busy && !draft ? 'AI აწყობს…' : 'კონფიგურაციის აწყობა'}
          </button>
          {companies.length > 0 && (
            <span className="flex flex-wrap items-center gap-2 text-sm text-concrete-300">
              ან დაიწყეთ არსებული ქარხნიდან:
              <select className="rounded-xl border border-concrete-300 bg-white px-2 py-1.5 text-concrete-900" value={template} onChange={(e) => setTemplate(e.target.value)} aria-label="ნიმუში">
                <option value="">აირჩიეთ…</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button disabled={!template} onClick={fromTemplate} className="min-h-11 rounded-xl px-4 text-white ring-1 ring-white/20 hover:bg-white/10 disabled:opacity-40">გახსნა</button>
            </span>
          )}
        </div>
        {error && <p className="relative rounded-xl bg-red-100 p-3 text-sm text-red-800">{error}</p>}
        {busy && !draft && <Assembling />}
      </section>

      {draft && (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <Mascot mood="happy" size={56} />
              <div>
              <h2 className="display text-3xl">აი რა გავიგე</h2>
              <p className="text-sm text-concrete-500">
                {draft.source === 'ai' ? 'AI-ს მონახაზი' : 'არსებული ქარხნის ასლი'} — შეასწორეთ, რაც საჭიროა, და შეინახეთ.
              </p>
              </div>
            </div>
            <button type="button" onClick={toggleJson} className="min-h-10 rounded-xl px-3 text-sm ring-1 ring-concrete-300 hover:bg-concrete-100">
              {showJson ? 'ჩვეულებრივი ხედი' : 'JSON (დეველოპერისთვის)'}
            </button>
          </div>

          <div className={`rounded-xl p-3 text-sm ${draft.valid ? 'bg-teal-soft text-teal' : 'bg-[#fff1c2] text-[#7a5600]'}`}>
            {draft.valid ? 'კონფიგურაცია სწორია.' : `შესასწორებელია: ${draft.errors.join('; ')}`}
          </div>

          {showJson ? (
            <div className="grid gap-2">
              <textarea id="draft" rows={24} spellCheck={false} className="rounded-xl border border-concrete-300 bg-white px-3 py-2 font-mono text-xs" value={jsonText} onChange={(e) => editJson(e.target.value)} />
              {jsonError && <p className="text-sm text-red-700">{jsonError}</p>}
            </div>
          ) : (
            <Review cfg={draft.cfg} setCfg={setCfg} />
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button onClick={save} disabled={busy} className="min-h-12 rounded-xl bg-flame px-6 font-semibold text-concrete-900 shadow-lg disabled:opacity-50">
              {busy ? 'ინახება…' : 'დამტკიცება და შენახვა'}
            </button>
            <span className="text-sm text-concrete-500">შეინახება როგორც <span className="font-mono">{draft.cfg.id}</span></span>
          </div>
        </div>
      )}
    </div>
  )
}
