import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { api, date, fieldError, num } from '../api.js'
import Icon from '../components/Icon.jsx'
import CountUp from '../components/CountUp.jsx'
import Mascot from '../components/Mascot.jsx'

// Upload an Excel / CSV shift log. The backend (AI, or exact-name fallback) maps columns to report fields.

export default function Import({ cid }) {
  const [config, setConfig] = useState(null)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [sample, setSample] = useState(null) // demo preview only: nothing is written to the database
  const inputRef = useRef(null)

  useEffect(() => { api.config(cid).then(setConfig, (e) => setError(e.message)); setSample(null) }, [cid])

  // „სატესტო ჟურნალი“: an Excel-like sheet built from the last 4 shifts, shown with its column mapping. Read-only.
  const loadSample = async () => {
    setError(null)
    setResult(null)
    try {
      const rows = (await api.records(cid, 4)).slice(0, 4)
      const fields = config.report_fields.filter((f) => f.key !== 'note')
      const names = Object.fromEntries(['lines', 'products', 'shifts'].map((r) => [r, Object.fromEntries((config[r] ?? []).map((e) => [e.id, e.name]))]))
      const header = (f) => (f.unit ? `${f.label} (${f.unit})` : f.label).toUpperCase()
      const cell = (f, v) => (v == null || v === '' ? '' : f.type === 'ref' ? names[f.ref]?.[v] ?? v : f.type === 'number' ? num(v) : String(v))
      setSample({
        columns: ['თარიღი', ...fields.map(header)],
        mapping: [['თარიღი', 'shift_date'], ...fields.map((f) => [header(f), f.key])],
        rows: rows.map((r) => [date(r.shift_date), ...fields.map((f) => cell(f, r.values[f.key]))]),
      })
    } catch (e2) {
      setError(`მაგალითი ვერ ჩაიტვირთა: ${e2.message}`)
    }
  }

  const labelOf = (key) => {
    if (key === 'shift_date') return 'თარიღი'
    return config?.report_fields.find((f) => f.key === key)?.label ?? key
  }

  const upload = async (e) => {
    e.preventDefault()
    if (!file) return setError('აირჩიეთ ფაილი.')
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      setResult(await api.importFile(cid, file))
    } catch (e2) {
      setError(`იმპორტი ვერ მოხერხდა: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setFile(null)
    setResult(null)
    setError(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <div>
        <h1 className="display text-[32px] sm:text-[40px]">იმპორტი</h1>
        <p className="mt-1.5 text-concrete-500">
          ძველი ჟურნალი Excel-იდან ან CSV-დან. სვეტებს ავტომატურად დავუკავშირებთ ანგარიშის ველებს; მარაგი არ შეიცვლება.
        </p>
      </div>

      <form onSubmit={upload} className="grid gap-3 panel p-4 sm:p-5">
        <label
          htmlFor="imp-file"
          className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-concrete-300 bg-white/60 px-4 py-8 text-center transition hover:border-flame hover:bg-white focus-within:border-flame"
        >
          <span className="grid h-12 w-12 place-items-center rounded-full bg-concrete-900 text-flame"><Icon name="import" size={24} /></span>
          <span className="font-semibold text-concrete-900">{file ? file.name : 'აირჩიეთ ფაილი'}</span>
          <span className="text-sm text-concrete-500">{file ? `${num(file.size / 1024, 1)} კბ · სხვა ფაილის ასარჩევად დააჭირეთ` : '.xlsx ან .csv — ძველი ჟურნალი'}</span>
          <input
            ref={inputRef}
            id="imp-file"
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="sr-only"
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); setError(null) }}
          />
        </label>
        {config && (
          <p className="text-xs text-concrete-500">
            მოსალოდნელი სვეტები: თარიღი, {config.report_fields.map((f) => f.label).join(', ')}
          </p>
        )}
        {config && !result && (
          <button type="button" onClick={loadSample} className="justify-self-start text-sm font-medium text-teal underline decoration-teal/40 underline-offset-4 hover:decoration-teal">
            ან სცადეთ სატესტო Excel-ჟურნალი — ერთი დაჭერით
          </button>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy || !file} className="min-h-11 rounded-xl bg-flame px-6 font-semibold text-concrete-900 disabled:opacity-45">
            {busy ? 'იტვირთება…' : 'ატვირთვა'}
          </button>
          {result && <button type="button" onClick={reset} className="min-h-11 rounded-xl px-4 ring-1 ring-concrete-300 hover:bg-concrete-100">სხვა ფაილი</button>}
        </div>
      </form>

      {error && <p className="rounded-xl bg-red-100 p-3 text-red-800">{error}</p>}

      {sample && !result && <SamplePreview sample={sample} labelOf={labelOf} onClose={() => setSample(null)} />}

      {result && (
        <>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap items-center gap-x-8 gap-y-4 overflow-hidden rounded-[24px] bg-concrete-900 p-5 text-white sm:p-6"
          >
            <Mascot mood={result.imported ? 'happy' : 'alert'} size={80} />
            <div>
              <div className="text-sm text-concrete-300">შემოტანილია</div>
              <div className="gauge text-6xl text-[#7fd6c4]"><CountUp value={result.imported} format={(v) => num(Math.round(v), 0)} /></div>
            </div>
            <div>
              <div className="text-sm text-concrete-300">გამოტოვებულია</div>
              <div className={`gauge text-6xl ${result.skipped ? 'text-hat' : 'text-concrete-500'}`}>{num(result.skipped, 0)}</div>
            </div>
          </motion.div>

          <section className="panel p-4 sm:p-5">
            <h2 className="display text-xl">სვეტების დაკავშირება</h2>
            <p className="mb-3 text-sm text-concrete-500">
              {result.mapping_source === 'ai' ? 'AI-მ დააკავშირა სათაურების მიხედვით.' : 'დაკავშირდა სათაურების ზუსტი დამთხვევით.'}
            </p>
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {Object.entries(result.mapping).map(([header, key], i) => (
                <motion.li
                  key={header}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.2 + i * 0.05 }}
                  className="flex flex-wrap items-center gap-2 rounded-xl bg-white/70 px-3 py-2 ring-1 ring-concrete-200"
                >
                  <span className="rounded-lg bg-concrete-100 px-2 py-0.5 font-mono text-xs">{header}</span>
                  <span className="text-flame" aria-hidden="true">→</span>
                  <span className="font-semibold">{labelOf(key)}</span>
                </motion.li>
              ))}
            </ul>
          </section>

          {result.errors.length > 0 && (
            <section className="panel p-4 ring-2 ring-hat/50 sm:p-5">
              <h2 className="display mb-3 text-xl">გამოტოვებული სტრიქონები</h2>
              <ul className="grid gap-1 text-sm">
                {result.errors.map((r) => (
                  <li key={r.row}>
                    <span className="num font-medium">სტრიქონი {r.row}:</span>{' '}
                    {r.errors.map((fe) => `${labelOf(fe.key)} — ${fieldError(fe.error)}`).join('; ')}
                  </li>
                ))}
              </ul>
              {result.skipped > result.errors.length && (
                <p className="mt-2 text-xs text-concrete-500">ნაჩვენებია პირველი {result.errors.length}.</p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

function SamplePreview({ sample, labelOf, onClose }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="grid gap-4 panel p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="rounded-full bg-hat/25 px-2.5 py-0.5 text-xs font-semibold text-[#8a5a00]">მაგალითი · ბაზაში არაფერი ჩაიწერება</span>
          <h2 className="display mt-2 text-xl">ჟურნალი.xlsx — {sample.rows.length} სტრიქონი</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="დახურვა" className="grid h-10 w-10 place-items-center rounded-lg text-concrete-500 hover:bg-concrete-100">
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl ring-1 ring-concrete-200">
        <table className="w-full whitespace-nowrap bg-white text-xs">
          <thead className="bg-[#e8f3ec] text-left text-[#1f6b33]">
            <tr>{sample.columns.map((c) => <th key={c} className="px-2.5 py-2 font-mono font-semibold">{c}</th>)}</tr>
          </thead>
          <tbody>
            {sample.rows.map((r, i) => (
              <motion.tr key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 + i * 0.06 }} className="border-t border-concrete-100">
                {r.map((v, j) => <td key={j} className="num px-2.5 py-2">{v || '—'}</td>)}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <h3 className="font-semibold">სვეტების დაკავშირება</h3>
        <p className="mb-3 text-sm text-concrete-500">ასე დაუკავშირდება თითოეული სვეტი ანგარიშის ველს.</p>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {sample.mapping.map(([header, key], i) => (
            <motion.li
              key={header}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 + i * 0.04 }}
              className="flex flex-wrap items-center gap-2 rounded-xl bg-white/70 px-3 py-2 ring-1 ring-concrete-200"
            >
              <span className="rounded-lg bg-concrete-100 px-2 py-0.5 font-mono text-xs">{header}</span>
              <span className="text-flame" aria-hidden="true">→</span>
              <span className="font-semibold">{labelOf(key)}</span>
            </motion.li>
          ))}
        </ul>
      </div>
    </motion.section>
  )
}
