import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

// Rolls a number from its previous value to the new one, like a meter. `format` turns it into text.
export default function CountUp({ value, format = (v) => String(Math.round(v)), duration = 1.1, className = '' }) {
  const reduce = useReducedMotion()
  const prev = useRef(0)
  const [shown, setShown] = useState(reduce ? value : 0)

  useEffect(() => {
    if (reduce) { setShown(value); prev.current = value; return }
    const ctl = animate(prev.current, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: setShown,
    })
    prev.current = value
    return () => ctl.stop()
  }, [value, reduce, duration])

  return <span className={`num ${className}`}>{format(shown)}</span>
}
