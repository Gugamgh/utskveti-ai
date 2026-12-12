import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'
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
      entry = { q, error: e.status === 503 ? 'AI ახლა მიუწვდომელია (დღიური ლიმიტი ან გასაღები). ციფრები მიმოხილვაზე მაინც ჩანს.' : `შეცდომა: ${e.message}` }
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
            <p className="mt-1 text-concrete-500">მკითხეთ დანაკარგზე, გაჩერებებზე, საწყობზე ან შეკვეთებზე. აი რამდენიმე მაგალითი:</p>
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
                    <p className="whitespace-pre-wrap leading-relaxed">{m.a ?? m.error}</p>
                    {m.tools?.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {m.tools.map((t, k) => (
                          <span key={k} className="inline-flex items-center gap-1 rounded-full bg-teal-soft px-2.5 py-0.5 text-xs text-teal">
                            <Icon name="dashboard" size={13} /> {TOOL[t.name] ?? t.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <Mascot mood="thinking" size={40} />
                  <div className="panel flex gap-1.5 rounded-2xl rounded-bl-md px-4 py-4" aria-label="ვფიქრობ…">
                    {[0, 1, 2].map((d) => (
                      <motion.span key={d} className="h-2 w-2 rounded-full bg-concrete-500"
                        animate={reduce ? undefined : { y: [0, -5, 0] }} transition={{ duration: 0.8, repeat: Infinity, delay: d * 0.15 }} />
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
