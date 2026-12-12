import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { api, fieldError, num } from '../api.js'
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
  const inputRef = useRef(null)

  useEffect(() => { api.config(cid).then(setConfig, (e) => setError(e.message)) }, [cid])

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
          <span className="text-sm text-concrete-500">{file ? `${num(file.size / 1024, 1)} კბ · სხვის ასარჩევად დააჭირეთ` : '.xlsx ან .csv — ძველი ჟურნალი'}</span>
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
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy || !file} className="min-h-11 rounded-xl bg-flame px-6 font-semibold text-concrete-900 disabled:opacity-45">
            {busy ? 'იტვირთება…' : 'ატვირთვა'}
          </button>
          {result && <button type="button" onClick={reset} className="min-h-11 rounded-xl px-4 ring-1 ring-concrete-300 hover:bg-concrete-100">სხვა ფაილი</button>}
        </div>
      </form>

      {error && <p className="rounded-xl bg-red-100 p-3 text-red-800">{error}</p>}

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
