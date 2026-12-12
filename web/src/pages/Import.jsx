import { useEffect, useRef, useState } from 'react'
import { api, fieldError, num } from '../api.js'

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
        <label htmlFor="imp-file" className="text-sm font-medium">ფაილი (.xlsx ან .csv)</label>
        <input
          ref={inputRef}
          id="imp-file"
          type="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="block w-full cursor-pointer rounded-2xl border-2 border-dashed border-concrete-300 bg-white/60 p-6 text-sm text-concrete-500 transition hover:border-flame file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-xl file:border-0 file:bg-concrete-900 file:px-4 file:font-semibold file:text-white"
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); setError(null) }}
        />
        {config && (
          <p className="text-xs text-concrete-500">
            მოსალოდნელი სვეტები: თარიღი, {config.report_fields.map((f) => f.label).join(', ')}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy || !file} className="rounded-xl bg-concrete-900 px-5 py-2.5 font-medium text-white disabled:opacity-50">
            {busy ? 'იტვირთება…' : 'ატვირთვა'}
          </button>
          {result && <button type="button" onClick={reset} className="rounded-xl border border-concrete-300 px-4 py-2">სხვა ფაილი</button>}
        </div>
      </form>

      {error && <p className="rounded bg-red-100 p-3 text-red-800">{error}</p>}

      {result && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-green-600 bg-green-50 p-4">
              <div className="text-xs uppercase tracking-wide text-green-900">შემოტანილია</div>
              <div className="num text-2xl font-bold text-green-900">{num(result.imported, 0)}</div>
            </div>
            <div className={`rounded-xl border p-4 ${result.skipped ? 'border-amber-500 bg-amber-50' : 'border-concrete-300 bg-white'}`}>
              <div className="text-xs uppercase tracking-wide text-concrete-500">გამოტოვებულია</div>
              <div className="num text-2xl font-bold">{num(result.skipped, 0)}</div>
            </div>
          </div>

          <section className="panel p-4 sm:p-5">
            <h2 className="display text-xl">სვეტების დაკავშირება</h2>
            <p className="mb-3 text-sm text-concrete-500">
              {result.mapping_source === 'ai' ? 'AI-მ დააკავშირა სათაურების მიხედვით.' : 'დაკავშირდა სათაურების ზუსტი დამთხვევით.'}
            </p>
            <ul className="grid gap-1.5 text-sm">
              {Object.entries(result.mapping).map(([header, key]) => (
                <li key={header} className="flex flex-wrap items-center gap-x-2">
                  <span className="rounded-xl bg-concrete-100 px-1.5 py-0.5">{header}</span>
                  <span className="text-concrete-500" aria-hidden="true">→</span>
                  <span className="font-medium">{labelOf(key)}</span>
                </li>
              ))}
            </ul>
          </section>

          {result.errors.length > 0 && (
            <section className="rounded-xl border border-amber-500 bg-white p-4">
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
