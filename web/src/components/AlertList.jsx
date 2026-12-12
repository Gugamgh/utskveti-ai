// Alerts with a severity dot and a badge per kind. "mismatch" = meter reading vs operator's number.
const KIND = {
  norm: { label: 'ნორმა', cls: 'bg-concrete-100 text-concrete-500' },
  stock: { label: 'მარაგი', cls: 'bg-sky-100 text-sky-800' },
  mismatch: { label: 'მრიცხველი ≠ ოპერატორი', cls: 'bg-violet-100 text-violet-800' },
}

export default function AlertList({ alerts, highlight = () => false }) {
  if (!alerts.length) return <p className="text-sm text-concrete-500">გაფრთხილება არ არის.</p>
  return (
    <ul className="grid gap-2 text-sm">
      {alerts.map((a) => {
        const kind = KIND[a.kind] ?? { label: a.kind, cls: 'bg-concrete-100 text-concrete-500' }
        return (
          <li key={a.id} className={`flex gap-2 rounded px-1 py-0.5 ${highlight(a) ? 'alert-new' : ''}`}>
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.severity === 'critical' ? 'bg-red-600' : 'bg-amber-500'}`} />
            <span className="min-w-0">
              <span className={`mr-1.5 inline-block rounded px-1.5 text-xs font-medium ${kind.cls}`}>{kind.label}</span>
              {a.message}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
