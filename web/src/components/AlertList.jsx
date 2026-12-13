import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

// Alerts with a severity marker and a badge per kind. "mismatch" = meter reading vs operator's number.
const KIND = {
  norm: { label: 'ნორმა', cls: 'bg-concrete-100 text-concrete-700' },
  stock: { label: 'მარაგი', cls: 'bg-teal-soft text-teal' },
  mismatch: { label: 'შემოწმება ≠ ოპერატორი', cls: 'bg-violet-100 text-violet-800' },
  incident: { label: 'ავარია', cls: 'bg-red-100 text-red-800' },
}

const SEV = {
  critical: { bar: 'bg-red-600', text: 'კრიტიკული' },
  warning: { bar: 'bg-hat', text: 'გაფრთხილება' },
}

// „ახლახან“ / „4 წთ წინ“ / „2 სთ წინ“, older ones by clock time or date
function ago(iso, now) {
  if (!iso) return null
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return null
  const min = Math.floor((now - t) / 60_000)
  if (min < 1) return 'ახლახან'
  if (min < 60) return `${min} წთ წინ`
  if (min < 6 * 60) return `${Math.floor(min / 60)} სთ წინ`
  const d = iso.slice(0, 10).split('-').reverse().join('.')
  return new Date(now).toISOString().slice(0, 10) === iso.slice(0, 10) ? iso.slice(11, 16) : d
}

export default function AlertList({ alerts, highlight = () => false }) {
  const reduce = useReducedMotion()
  const now = Date.now()
  if (!alerts.length) return <p className="text-sm text-concrete-500">გაფრთხილება არ არის.</p>
  return (
    <ul className="grid gap-2 text-sm">
      <AnimatePresence initial={false}>
        {alerts.map((a) => {
          const kind = KIND[a.kind] ?? { label: a.kind, cls: 'bg-concrete-100 text-concrete-700' }
          const sev = SEV[a.severity] ?? SEV.warning
          return (
            <motion.li
              key={a.id}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, y: -18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              exit={{ opacity: 0 }}
              className={`relative flex gap-3 overflow-hidden rounded-xl bg-white/70 py-2.5 pl-4 pr-3 ring-1 ring-concrete-200 ${highlight(a) ? 'alert-new' : ''}`}
            >
              <span className={`absolute inset-y-0 left-0 w-1.5 ${sev.bar}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="mb-1 flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${kind.cls}`}>{kind.label}</span>
                  <span className="text-xs text-concrete-500">{sev.text}</span>
                  {ago(a.created_at, now) && (
                    <span className={`num ml-auto whitespace-nowrap text-xs ${highlight(a) ? 'font-semibold text-signal' : 'text-concrete-500'}`}>{ago(a.created_at, now)}</span>
                  )}
                </span>
                <span className="block text-concrete-900">{a.message}</span>
              </span>
            </motion.li>
          )
        })}
      </AnimatePresence>
    </ul>
  )
}
