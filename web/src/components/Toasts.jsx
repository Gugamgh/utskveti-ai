import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import Icon from './Icon.jsx'
import Mascot from './Mascot.jsx'

// Live notices: something arrived from WhatsApp while the director has the panel open.
const TONE = {
  critical: { ring: 'ring-red-500/60', bar: 'bg-red-600', mood: 'critical', label: 'კრიტიკული' },
  warning: { ring: 'ring-hat/60', bar: 'bg-hat', mood: 'alert', label: 'გაფრთხილება' },
  info: { ring: 'ring-teal/50', bar: 'bg-teal', mood: 'happy', label: 'ახალი მონაცემი' },
}

export default function Toasts({ items, onDismiss }) {
  const reduce = useReducedMotion()
  return (
    <div className="pointer-events-none fixed inset-x-3 top-16 z-[60] grid justify-items-end gap-2 sm:left-auto sm:right-5 sm:top-5 sm:w-[380px]" aria-live="polite">
      <AnimatePresence initial={false}>
        {items.map((t) => {
          const tone = TONE[t.severity] ?? TONE.warning
          return (
            <motion.div
              key={t.id}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, x: 60, scale: 0.92 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 60, transition: { duration: 0.2 } }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className={`pointer-events-auto relative flex w-full items-center gap-3 overflow-hidden rounded-2xl bg-concrete-900 py-3 pl-4 pr-2 text-white shadow-2xl ring-2 ${tone.ring}`}
              role="status"
            >
              <span className={`absolute inset-y-0 left-0 w-1.5 ${tone.bar}`} aria-hidden="true" />
              <Mascot mood={tone.mood} size={44} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs text-concrete-300">
                  <span className="relative flex h-2 w-2"><span className="live-ping absolute h-full w-full rounded-full bg-flame" /><span className="relative h-2 w-2 rounded-full bg-flame" /></span>
                  ახლახან · {tone.label}
                </div>
                <p className="mt-0.5 text-sm leading-snug">{t.text}</p>
              </div>
              <button onClick={() => onDismiss(t.id)} aria-label="დახურვა" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-concrete-500 hover:bg-white/10 hover:text-white">
                <Icon name="close" size={18} />
              </button>
              {!reduce && (
                <motion.span
                  className={`absolute bottom-0 left-0 h-0.5 ${tone.bar}`}
                  initial={{ width: '100%' }} animate={{ width: '0%' }} transition={{ duration: 9, ease: 'linear' }}
                />
              )}
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
