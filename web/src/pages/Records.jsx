import { useEffect, useRef, useState } from 'react'
import { api, date, num } from '../api.js'
import Icon from '../components/Icon.jsx'
import ExportBar from '../components/ExportBar.jsx'
import { Loading, PageHead, VerifiedPill } from '../components/ui.jsx'
import usePoll from '../usePoll.js'

const SOURCE = {
  whatsapp: { label: 'WhatsApp', cls: 'bg-[#d8f0dc] text-[#1f6b33]' },
  web: { label: 'ხელით', cls: 'bg-teal-soft text-teal' },
  import: { label: 'იმპორტი', cls: 'bg-concrete-100 text-concrete-700' },
}

export default function Records({ cid }) {
  const { data, error } = usePoll(async () => {
    const [config, records] = await Promise.all([api.config(cid), api.records(cid, 60)])
    return { config, records }
  }, [cid])
  if (error) return <p className="rounded-xl bg-red-100 p-3 text-red-800">{error}</p>
  if (!data) return <Loading />
  const { config, records } = data
  const names = Object.fromEntries(['lines', 'products', 'shifts'].map((r) => [r, Object.fromEntries(config[r].map((e) => [e.id, e.name]))]))
  // traceability: batch and other short text fields stay visible, only the free-form note is left out
  const fields = config.report_fields.filter((f) => f.type !== 'text' || f.key !== 'note')
  const show = (f, v) => (v == null ? '—' : f.type === 'ref' ? names[f.ref][v] ?? v : f.type === 'number' ? num(v) : v)
  const today = new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD, local
  const bySource = records.reduce((m, r) => ({ ...m, [r.source]: (m[r.source] ?? 0) + 1 }), {})

  return (
    <div className="grid gap-5">
      <PageHead
        title="ჩანაწერები"
        sub={`ბოლო ${records.length} ცვლა${Object.keys(bySource).length ? ' · ' + Object.entries(bySource).map(([k, n]) => `${SOURCE[k]?.label ?? k} ${n}`).join(' · ') : ''}`}
      >
        <VerifiedPill config={config} />
      </PageHead>
      <ExportBar cid={cid} />
      <ScrollHint>
        <table className="w-full whitespace-nowrap text-xs">
          <thead className="text-left text-xs text-concrete-500">
            <tr className="border-b border-concrete-200">
              <th className="px-2.5 py-2 font-semibold">წყარო</th>
              <th className="px-2.5 py-2 font-semibold">თარიღი</th>
              <th className="px-2.5 py-2 font-semibold">ოპერატორი</th>
              {fields.map((f) => <th key={f.key} className="px-2.5 py-2 font-semibold">{f.label}</th>)}
              {config.metrics.map((m) => <th key={m.id} className="bg-concrete-100/60 px-2.5 py-2 font-semibold text-concrete-700">{m.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id} className={`border-t border-concrete-100 transition-colors hover:bg-[#fff3ea] ${r.shift_date === today && r.source === 'whatsapp' ? 'bg-[#eef8f0] shadow-[inset_4px_0_0_#1f6b33]' : ''}`}>
                <td className="px-2.5 py-2">
                  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${SOURCE[r.source]?.cls ?? 'bg-concrete-100'}`}>
                    {r.source === 'whatsapp' && <Icon name="ask" size={13} />}{SOURCE[r.source]?.label ?? r.source}
                  </span>
                </td>
                <td className="num px-2.5 py-2 font-medium">{r.shift_date === today ? 'დღეს' : date(r.shift_date)}</td>
                <td className="px-2.5 py-2">{r.author || '—'}</td>
                {fields.map((f) => <td key={f.key} className="num px-2.5 py-2">{show(f, r.values[f.key])}</td>)}
                {config.metrics.map((m) => <td key={m.id} className="num bg-concrete-100/60 px-2.5 py-2">{num(r.metrics[m.id], 2)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollHint>
    </div>
  )
}

// wide tables scroll sideways; a soft shadow on the right says "more columns this way" until the end is reached
function ScrollHint({ children }) {
  const ref = useRef(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const check = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', check); ro.disconnect() }
  }, [])
  return (
    <div className="panel relative overflow-hidden">
      <div ref={ref} className="overflow-x-auto scroll-smooth">{children}</div>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-concrete-900/15 to-transparent transition-opacity duration-300 ${more ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  )
}
