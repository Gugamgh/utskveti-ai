import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { api, date, gel, num } from '../api.js'
import Icon from '../components/Icon.jsx'
import Mascot from '../components/Mascot.jsx'
import { PageHead } from '../components/ui.jsx'
import { AI_THINKING } from '../useFactoryPulse.js'

const EXAMPLES = [
  'რომელ ხაზზე ვკარგავთ ყველაზე მეტს ბოლო 2 კვირაში?',
  'რა გვაჩერებს ყველაზე ხშირად?',
  'რომელ ცვლაზე ვკარგავთ ყველაზე მეტს?',
  'რომელი შეკვეთა აგვიანებს?',
  'რომელი ნედლეული გვეწურება?',
]

// Names of the analytics the AI chose, in Georgian (it only picks them; numbers come from the database).
const TOOL = {
  losses_by: 'დანაკარგი',
  metric_trend: 'მაჩვენებლის ტენდენცია',
  downtime_reasons: 'გაჩერების მიზეზები',
  stock_status: 'საწყობი',
  daily_summary: 'დღის შეჯამება',
  orders_status: 'შეკვეთები',
}

// The answer appears sentence by sentence, as if read out.
function Sentences({ text }) {
  const reduce = useReducedMotion()
  const parts = text.split(/(?<=[.!?…])\s+/)
  return (
    <p className="whitespace-pre-wrap leading-relaxed">
      {parts.map((t, i) => (
        <motion.span key={i} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35, delay: reduce ? 0 : i * 0.28 }}>
          {t}{i < parts.length - 1 ? ' ' : ''}
        </motion.span>
      ))}
    </p>
  )
}

// Rows for the small table behind a chip: the same analysis, called again with the AI's arguments.
function rowsFor(name, data) {
  const list = Array.isArray(data) ? data : []
  switch (name) {
    case 'losses_by': return list.map((r) => [r.label, gel(r.impact_gel), `${r.count}`])
    case 'downtime_reasons': return list.map((r) => [r.reason, `${num(r.hours)} სთ`, `${r.count}-ჯერ`])
    case 'stock_status': return list.map((r) => [r.name, `${num(r.qty, 0)} ${r.unit}`, `ზღვარი ${num(r.stock_min, 0)}`])
    case 'orders_status': return list.map((r) => [r.customer, `${num(r.progress_pct, 0)}%`, date(r.due_date)])
    case 'metric_trend': return (data?.points ?? []).slice(-7).map((p) => [date(p.date), num(p.value, 2), data.unit ?? ''])
    case 'daily_summary': return data ? [
      ...data.output.map((o) => [o.product, `${num(o.qty, 0)} ${o.unit}`, '']),
      ['დანაკარგი', gel(data.impact_gel_total), ''],
      ['გაჩერება', `${num(data.downtime_hours, 2)} სთ`, ''],
    ] : []
    default: return []
  }
}

function ToolChip({ cid, t }) {
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const toggle = async () => {
    setOpen((o) => !o)
    if (data || err) return
    const args = Object.fromEntries(Object.entries(t.args ?? {}).filter(([, v]) => v !== '' && v != null))
    try { setData(await api.analytics(cid, t.name, args)) } catch (e) { setErr(e.message) }
  }
  const rows = data ? rowsFor(t.name, data) : []
  return (
    <div className="basis-full">
      <button type="button" onClick={toggle} aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-full bg-teal-soft px-2.5 py-0.5 text-xs text-teal hover:brightness-95">
        <Icon name="dashboard" size={13} /> {TOOL[t.name] ?? t.name}
        <Icon name="arrowDown" size={12} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }} className="overflow-hidden">
            <div className="mt-2 rounded-xl bg-concrete-100 p-3 text-sm">
              {err ? <p className="text-red-700">{err}</p> : !data ? <p className="text-concrete-500">იტვირთება…</p> : rows.length === 0 ? (
                <p className="text-concrete-500">მონაცემი არ არის.</p>
              ) : (
                <table className="w-full">
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className="border-t border-concrete-200 first:border-0">
                        <td className="py-1 pr-3">{r[0]}</td>
                        <td className="gauge num py-1 text-right text-base">{r[1]}</td>
                        <td className="num py-1 pl-3 text-right text-xs text-concrete-500">{r[2]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-2 text-xs text-concrete-500">ციფრები მონაცემთა ბაზიდან — AI-მ მხოლოდ ეს ანალიზი აირჩია.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function Ask({ cid }) {
  const reduce = useReducedMotion()
  const [question, setQuestion] = useState('')
  const [chat, setChat] = useState([]) // {q, a?, tools?, error?}
  const [busy, setBusy] = useState(false)
  const end = useRef(null)

  useEffect(() => { end.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }) }, [chat, busy, reduce])
  useEffect(() => () => window.dispatchEvent(new CustomEvent(AI_THINKING, { detail: false })), [])

  const submit = async (q) => {
    q = q.trim()
    if (!q || busy) return
    setBusy(true)
    setQuestion('')
    setChat((c) => [...c, { q }])
    window.dispatchEvent(new CustomEvent(AI_THINKING, { detail: true }))
    let entry
    try {
      const r = await api.ask(cid, q)
      entry = { q, a: r.answer, tools: r.tool_calls ?? [] }
    } catch (e) {
      entry = { q, error: e.status === 503 ? 'AI ახლა მიუწვდომელია (ამოიწურა დღიური ლიმიტი ან არ არის API გასაღები). ციფრები მიმოხილვის გვერდზე მაინც ჩანს.' : `შეცდომა: ${e.message}` }
    } finally {
      setChat((c) => [...c.slice(0, -1), entry])
      setBusy(false)
      window.dispatchEvent(new CustomEvent(AI_THINKING, { detail: false }))
    }
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <PageHead title="ჰკითხეთ ქარხანას" sub="ქართულად, როგორც WhatsApp-ში. AI მხოლოდ ირჩევს ანალიზს — ციფრები პირდაპირ მონაცემთა ბაზიდან მოდის." />

      {chat.length === 0 && (
        <div className="panel flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:text-left">
          <Mascot mood="calm" size={96} />
          <div className="min-w-0">
            <p className="display text-2xl">გამარჯობა! მე ბეტონა ვარ.</p>
            <p className="mt-1 text-concrete-500">მკითხეთ დანაკარგის, გაჩერებების, საწყობის ან შეკვეთების შესახებ. აი რამდენიმე მაგალითი:</p>
          </div>
        </div>
      )}

      <ul className="grid gap-4">
        <AnimatePresence initial={false}>
          {chat.map((m, i) => (
            <motion.li key={i} className="grid gap-3" initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <div className="max-w-[85%] justify-self-end rounded-2xl rounded-br-md bg-concrete-900 px-4 py-2.5 text-white">{m.q}</div>
              {(m.a || m.error) ? (
                <div className="flex max-w-[92%] items-end gap-2">
                  <Mascot mood={m.error ? 'alert' : 'calm'} size={40} />
                  <div className={`min-w-0 rounded-2xl rounded-bl-md px-4 py-3 ${m.error ? 'bg-[#ffe2d3] text-concrete-900' : 'panel'}`}>
                    {m.a ? <Sentences text={m.a} /> : <p className="whitespace-pre-wrap leading-relaxed">{m.error}</p>}
                    {m.tools?.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {m.tools.map((t, k) => <ToolChip key={k} cid={cid} t={t} />)}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <Mascot mood="thinking" size={40} />
                  <div className="panel flex items-center gap-1.5 rounded-2xl rounded-bl-md px-4 py-3" role="status">
                    <span className="mr-1.5 text-sm text-concrete-500">ბეტონა ამოწმებს ბაზას</span>
                    {[0, 1, 2].map((d) => (
                      <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-concrete-500"
                        animate={reduce ? undefined : { y: [0, -4, 0] }} transition={{ duration: 0.8, repeat: Infinity, delay: d * 0.15 }} />
                    ))}
                  </div>
                </div>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <div ref={end} />

      <div className="sticky bottom-20 z-10 grid gap-3 lg:bottom-4">
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
          {EXAMPLES.map((q) => (
            <button key={q} disabled={busy} onClick={() => submit(q)}
              className="min-h-10 shrink-0 rounded-full bg-concrete-50 px-4 text-sm text-concrete-700 ring-1 ring-concrete-300 hover:bg-white hover:text-concrete-900 disabled:opacity-50">
              {q}
            </button>
          ))}
        </div>
        <form className="flex gap-2 rounded-2xl bg-concrete-900 p-2 shadow-xl" onSubmit={(e) => { e.preventDefault(); submit(question) }}>
          <input
            id="question"
            className="min-w-0 flex-1 rounded-xl bg-transparent px-3 text-base text-white placeholder:text-concrete-500 focus:outline-none"
            placeholder="მაგ. სად ვკარგავთ ყველაზე მეტს?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <motion.button whileTap={{ scale: 0.95 }} disabled={busy || !question.trim()} aria-label="კითხვა"
            className="grid h-11 w-11 place-items-center rounded-xl bg-flame text-concrete-900 disabled:opacity-40">
            <Icon name="arrowUp" />
          </motion.button>
        </form>
      </div>
    </div>
  )
}
