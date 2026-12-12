import { useEffect, useRef, useState } from 'react'
import { date } from '../api.js'

// Date field shown as DD.MM.YYYY whatever the browser's locale; value in/out is ISO "YYYY-MM-DD".
// Type the date, or open the native calendar with the button.

const toIso = (text) => {
  const m = text.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)
  if (!m) return null
  const [, d, mo, y] = m.map(Number)
  const dt = new Date(y, mo - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null // e.g. 31.02
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export default function DateInput({ id, value, onChange, max, className = '' }) {
  const [text, setText] = useState(value ? date(value) : '')
  const [bad, setBad] = useState(false)
  const picker = useRef(null)

  // ISO value the typed text stands for, or '' while it is incomplete / invalid / after max
  const accepted = (t) => {
    const iso = toIso(t)
    return iso && !(max && iso > max) ? iso : ''
  }

  useEffect(() => { // external change (picker, reset)
    if ((value || '') !== accepted(text)) { setText(value ? date(value) : ''); setBad(false) }
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  const type = (t) => {
    setText(t)
    const iso = accepted(t)
    if (iso) setBad(false) // errors appear on blur, not mid-typing
    onChange(iso)
  }

  const open = () => {
    const p = picker.current
    if (!p) return
    try { p.showPicker() } catch { p.focus(); p.click() }
  }

  return (
    <div>
      <div className="relative flex">
        <input
          id={id}
          className={`${className} num rounded-r-none ${bad ? 'border-red-600' : ''}`}
          inputMode="numeric"
          placeholder="დდ.თთ.წწწწ"
          autoComplete="off"
          value={text}
          onChange={(e) => type(e.target.value)}
          onBlur={() => setBad(text.trim() !== '' && !accepted(text))}
          aria-invalid={bad || undefined}
        />
        <button
          type="button"
          onClick={open}
          aria-label="კალენდარი"
          className="flex shrink-0 items-center rounded-r border border-l-0 border-concrete-300 bg-concrete-50 px-2.5 text-concrete-500 hover:bg-concrete-100"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
        </button>
        {/* native picker, invisible; only used for its calendar popup */}
        <input
          ref={picker}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0"
          value={value || ''}
          max={max}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      {bad && <p className="mt-1 text-sm text-red-700">თარიღი ასე ჩაწერეთ: 12.12.2026{max ? ` (არაუგვიანეს ${date(max)})` : ''}</p>}
    </div>
  )
}
