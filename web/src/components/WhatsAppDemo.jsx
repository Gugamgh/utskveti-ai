import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

/*
  A phone that plays the core story on a loop: the operator writes the shift in plain Georgian,
  the bot understands it, asks what is missing, the operator confirms, the director gets the alert.
  Text follows the snack-bar example in the project documentation (chapter 3): a breakdown mid-shift
  („ავარია“ / „ჩაირთო“), then the end-of-shift report. Illustrative, not live data.
*/

const SCRIPT = [
  { from: 'op', text: 'ავარია: ხაზი 2 გაჩერდა, შეფუთვის კვანძი გაიჭედა' },
  { from: 'alert', text: '🔴 ავარია · ხაზი 2 გაჩერდა · ყოველი წუთი ≈ 18 ₾' },
  { from: 'op', text: 'ჩაირთო' },
  { from: 'bot', text: '✅ ჩაირთო · ხაზი 2 · გაჩერება 23 წთ · ზარალი 422 ₾' },
  { from: 'op', text: 'ხაზი 2, დღის ცვლა — 18 400 ცალი სნეკბარი, 38 კგ ბრაკი' },
  { from: 'bot', text: 'შვრია, ჩირი, შოკოლადი რამდენი დაიხარჯა?' },
  { from: 'op', text: 'შვრია 536, ჩირი 345, შოკოლადი 77' },
  {
    from: 'bot',
    card: [
      ['ხაზი', 'ხაზი 2'],
      ['ცვლა', 'დღის'],
      ['გამოშვება', '18 400 ცალი'],
      ['ბრაკი', '38 კგ'],
      ['გაჩერება', '23 წთ (ავარიიდან)'],
    ],
    buttons: ['✅ დადასტურება', '✏️ შესწორება'],
  },
  { from: 'op', text: '✅ დადასტურება' },
  { from: 'alert', text: 'ხაზი 2: ბრაკი 3,97 %, ნორმა ≤ 1,5 → +408 ₾' },
]

function Bubble({ m }) {
  if (m.from === 'alert') {
    return (
      <div className="mx-auto w-[92%] rounded-xl bg-[#3a1d12] px-3 py-2 text-[12px] leading-snug text-[#ffd2bd] ring-1 ring-flame/40">
        <div className="mb-0.5 text-[10px] font-semibold text-flame">დირექტორს მიუვიდა</div>
        {m.text}
      </div>
    )
  }
  const op = m.from === 'op'
  return (
    <div className={`flex ${op ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[84%] rounded-xl px-2.5 py-1.5 text-[12px] leading-snug shadow-sm ${op ? 'rounded-tr-sm bg-[#d9fdd3] text-[#111b21]' : 'rounded-tl-sm bg-white text-[#111b21]'}`}>
        {m.text}
        {m.card && (
          <>
            <div className="mb-1 font-semibold">სწორია?</div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-2 text-[11px]">
              {m.card.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-[#667781]">{k}</dt>
                  <dd className="num font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {m.buttons && (
          <div className="mt-1.5 grid gap-1 border-t border-[#e9edef] pt-1.5">
            {m.buttons.map((b) => <div key={b} className="text-center text-[11px] font-medium text-[#027eb5]">{b}</div>)}
          </div>
        )}
      </div>
    </div>
  )
}

export default function WhatsAppDemo({ className = '' }) {
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(reduce ? SCRIPT.length : 0)
  const [typing, setTyping] = useState(false)

  useEffect(() => {
    if (reduce) return
    let t
    const step = (n) => {
      if (n > SCRIPT.length) {
        t = setTimeout(() => { setShown(0); step(1) }, 3500) // pause on the alert, then replay
        return
      }
      const next = SCRIPT[n - 1]
      const think = next.from === 'bot' ? 900 : 0
      if (think) setTyping(true)
      t = setTimeout(() => {
        setTyping(false)
        setShown(n)
        t = setTimeout(() => step(n + 1), next.from === 'op' ? 1100 : 1500)
      }, think + 500)
    }
    step(1)
    return () => clearTimeout(t)
  }, [reduce])

  return (
    <div className={`relative w-[260px] shrink-0 ${className}`} aria-label="მაგალითი: მუშა WhatsApp-ში წერს ცვლის შედეგს">
      {/* phone body */}
      <div className="rounded-[38px] bg-[#0d0a08] p-2.5 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.6)] ring-1 ring-white/10">
        <div className="overflow-hidden rounded-[30px] bg-[#efeae2]">
          {/* chat header */}
          <div className="flex items-center gap-2 bg-[#075e54] px-3 pb-2 pt-5 text-white">
            <div className="grid h-7 w-7 place-items-center rounded-full bg-hat text-[11px] font-bold text-concrete-900">U</div>
            <div className="min-w-0 leading-tight">
              <div className="text-[13px] font-semibold">უწყვეტი AI ბოტი</div>
              <div className="text-[10px] text-white/70">{typing ? 'წერს…' : 'ონლაინ'}</div>
            </div>
          </div>
          {/* messages */}
          <div className="flex h-[360px] flex-col justify-end gap-1.5 overflow-hidden px-2 py-3">
            <AnimatePresence initial={false}>
              {SCRIPT.slice(0, shown).map((m, i) => (
                <motion.div
                  key={`${i}-${shown > i}`}
                  layout={!reduce}
                  initial={reduce ? false : { opacity: 0, y: 14, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                >
                  <Bubble m={m} />
                </motion.div>
              ))}
            </AnimatePresence>
            {typing && (
              <div className="flex w-12 gap-1 rounded-xl rounded-tl-sm bg-white px-2.5 py-2">
                {[0, 1, 2].map((d) => (
                  <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-[#8696a0]"
                    animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.15 }} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      {/* notch */}
      <div className="absolute left-1/2 top-4 h-4 w-16 -translate-x-1/2 rounded-full bg-[#0d0a08]" />
      <p className="mt-2 text-center text-xs text-concrete-500">მაგალითი · სადემონსტრაციო ციფრები</p>
    </div>
  )
}
