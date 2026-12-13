import { motion, useReducedMotion } from 'motion/react'

// Shared building blocks so every page speaks the same visual language.

export function PageHead({ title, sub, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="display text-[32px] text-concrete-900 sm:text-[40px]">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-concrete-500">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

// The anti-fraud checks the backend runs on every confirmed record: raw materials in vs product + scrap out
// (tolerance from the factory config) and the report vs a meter reading (alert above 3 %, backend/app/api.py).
export function VerifiedPill({ config, dark = false }) {
  const tol = config?.mass_balance?.tolerance_pct
  const parts = [tol != null && `მასის ბალანსი ±${String(tol).replace('.', ',')}%`, 'მრიცხველთან შედარება'].filter(Boolean)
  return (
    <span
      title="ყოველი დადასტურებული ჩანაწერი მოწმდება: ნედლეული ↔ პროდუქცია + წუნი და ანგარიში ↔ მრიცხველი"
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${dark ? 'bg-[#2fb39a]/15 text-[#7fd6c4] ring-1 ring-[#2fb39a]/30' : 'bg-[#d8f0dc] text-[#1f6b33] ring-1 ring-[#1f6b33]/20'}`}
    >
      <span aria-hidden="true">✓</span> {parts.join(' · ')}
    </span>
  )
}

export function Panel({ title, aside, children, className = '', delay = 0 }) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      className={`panel min-w-0 p-4 sm:p-5 ${className}`}
    >
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          {title && <h3 className="display text-xl text-concrete-900">{title}</h3>}
          {aside}
        </div>
      )}
      {children}
    </motion.section>
  )
}

// Segmented control with a sliding thumb; wraps on narrow screens.
export function Switch({ options, value, onChange, label, id, scroll }) {
  return (
    <div role="group" aria-label={label} className={`flex gap-1 rounded-xl bg-concrete-100 p-1 ${scroll ? 'no-scrollbar w-fit max-w-full overflow-x-auto' : 'flex-wrap'}`}>
      {options.map((o) => {
        const on = value === o.id
        return (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            aria-pressed={on}
            className={`relative min-h-9 shrink-0 whitespace-nowrap rounded-lg ${scroll ? 'px-2.5' : 'px-3'} text-sm transition-colors ${on ? 'text-white' : 'text-concrete-700 hover:text-concrete-900'}`}
          >
            {on && <motion.span layoutId={`sw-${id ?? label}`} className="absolute inset-0 rounded-lg bg-concrete-900" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

// Horizontal bars that grow in; long Georgian labels wrap.
export function Bars({ items, color = 'bg-flame', empty }) {
  const reduce = useReducedMotion()
  if (!items.length) return <p className="text-sm text-concrete-500">{empty}</p>
  const max = Math.max(1e-9, ...items.map((i) => i.value))
  return (
    <ul className="grid gap-3.5">
      {items.map((i, n) => (
        <li key={i.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 break-words text-concrete-700">{i.label}</span>
            <span className="gauge shrink-0 text-lg text-concrete-900">{i.text}</span>
          </div>
          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-concrete-100">
            <motion.div
              className={`h-full rounded-full ${color}`}
              initial={reduce ? false : { width: 0 }}
              animate={{ width: `${(i.value / max) * 100}%` }}
              transition={{ duration: 0.9, delay: reduce ? 0 : 0.08 * n, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          {i.sub && <div className="num mt-1 text-xs text-concrete-500">{i.sub}</div>}
        </li>
      ))}
    </ul>
  )
}

export function Button({ variant = 'dark', className = '', ...p }) {
  const v = {
    dark: 'bg-concrete-900 text-white hover:bg-concrete-700',
    flame: 'bg-flame text-concrete-900 hover:brightness-105',
    ghost: 'bg-transparent text-concrete-900 ring-1 ring-concrete-300 hover:bg-concrete-100',
    teal: 'bg-teal text-white hover:brightness-110',
  }[variant]
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold transition disabled:pointer-events-none disabled:opacity-45 ${v} ${className}`}
      {...p}
    />
  )
}

export function Loading({ label = 'იტვირთება…' }) {
  return (
    <div className="grid gap-3" aria-label={label}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 animate-pulse rounded-2xl bg-concrete-200" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  )
}
