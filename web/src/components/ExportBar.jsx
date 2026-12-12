import { useState } from 'react'
import { exportUrl } from '../api.js'
import DateInput from './DateInput.jsx'

// CSV downloads for accounting software. Plain links: the browser saves the file.
export default function ExportBar({ cid }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const input = 'w-full rounded border border-concrete-300 bg-white px-2 py-1.5 text-base'
  const link = 'inline-flex items-center gap-1.5 rounded bg-concrete-900 px-3 py-2 text-sm font-medium text-white hover:bg-concrete-500'

  return (
    <section className="rounded border border-concrete-300 bg-white p-4">
      <h2 className="font-bold">ექსპორტი (FINA / ORIS / 1C)</h2>
      <p className="mb-3 text-sm text-concrete-500">CSV ფაილი: „;“ გამყოფი, ათწილადი მძიმით, ქართული სათაურები.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <label htmlFor="exp-from" className="mb-1 block text-xs text-concrete-500">დან</label>
          <DateInput id="exp-from" className={input} value={from} onChange={setFrom} />
        </div>
        <div className="w-40">
          <label htmlFor="exp-to" className="mb-1 block text-xs text-concrete-500">მდე</label>
          <DateInput id="exp-to" className={input} value={to} onChange={setTo} />
        </div>
        <a className={link} href={exportUrl(cid, 'records', { from, to })} download>
          ↓ ჩანაწერები
        </a>
        <a className={link} href={exportUrl(cid, 'stock')} download>
          ↓ მარაგი
        </a>
      </div>
      <p className="mt-2 text-xs text-concrete-500">თარიღის გარეშე — ყველა დადასტურებული ჩანაწერი. მარაგი — დღევანდელი ნაშთი.</p>
    </section>
  )
}
