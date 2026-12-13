import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'

/*
  ბეტონა — the factory's mascot: a little lump in a work hat with a signal lamp.
  Its mood mirrors the factory: calm (teal lamp), alert (orange), critical (red), happy (after a save),
  thinking (AI at work), sleep (no data). Eyes follow the pointer; it blinks; poke it and it wiggles.
  One character for every factory: its outfit follows the selected factory's industry
  (cement: concrete + hard hat, food: oat bar + chef's hat and apron, anything else: plain helmet).
  Light comes from the top-left; no SVG filters (they stall phones when animated).
*/

// body colours and headwear per outfit
const OUTFITS = {
  cement: { body: ['#d3ccc2', '#a39a8f'], shade: '#7d746a', speck: '#6c6259', light: '#f4efe8', feet: '#5e544b', hat: 'hard' },
  food: { body: ['#f3d6a0', '#cf9550'], shade: '#9c6327', speck: '#5a2f17', light: '#fff4dc', feet: '#6e4423', hat: 'chef' },
  helmet: { body: ['#d3ccc2', '#a39a8f'], shade: '#7d746a', speck: '#6c6259', light: '#f4efe8', feet: '#5e544b', hat: 'white' },
}

// "კვება (სნეკბარი, 50 გ)" -> food, "ცემენტი" -> cement, anything else -> helmet
export function outfitFor(industry = '') {
  const s = industry.toLowerCase()
  if (/კვებ|საკვებ|food|სნეკ|ჩაი|ხორც|ჩიფს|კონდიტ/.test(s)) return 'food'
  if (/ცემენტ|cement|ბეტონ|concrete/.test(s)) return 'cement'
  return 'helmet'
}

// set once by the app shell from the selected factory; a Mascot can still override it with the outfit prop
export const MascotOutfit = createContext('cement')

export const MOODS = {
  calm: { lamp: '#2fb39a', label: 'ყველაფერი ნორმაშია' },
  happy: { lamp: '#4cc76a', label: 'შენახულია!' },
  alert: { lamp: '#ff6a2b', label: 'ყურადღება: ნორმიდან გადახრაა' },
  critical: { lamp: '#e0312a', label: 'კრიტიკული გადახრა' },
  thinking: { lamp: '#f2b705', label: 'ვფიქრობ…' },
  sleep: { lamp: '#9c948a', label: 'მონაცემი ჯერ არ არის' },
}

const MOUTH = {
  calm: <path d="M51 89 Q60 96 69 89" fill="none" stroke="#2a211c" strokeWidth="3" strokeLinecap="round" />,
  happy: (
    <g>
      <path d="M48 86 Q60 104 72 86 Z" fill="#2a211c" />
      <path d="M53 94 Q60 101 67 94 Q60 97 53 94 Z" fill="#ff8a6b" />
    </g>
  ),
  alert: <path d="M51 92 Q55.5 88 60 92 T69 92" fill="none" stroke="#2a211c" strokeWidth="3" strokeLinecap="round" />,
  critical: <ellipse cx="60" cy="93" rx="5.5" ry="6.5" fill="#2a211c" />,
  thinking: <path d="M55 92 L67 90" fill="none" stroke="#2a211c" strokeWidth="3" strokeLinecap="round" />,
  sleep: <path d="M54 92 Q60 95 66 92" fill="none" stroke="#2a211c" strokeWidth="2.5" strokeLinecap="round" />,
}

const BROWS = {
  alert: ['M38 56 L52 53', 'M68 53 L82 56'],
  critical: ['M38 54 L52 59', 'M68 59 L82 54'],
  thinking: ['M38 57 L52 57', 'M68 53 L82 55'],
}

export default function Mascot({ mood = 'calm', size = 72, className = '', onClick, title, nudge = 0, outfit }) {
  const reduce = useReducedMotion()
  const fromShell = useContext(MascotOutfit)
  const o = OUTFITS[outfit ?? fromShell] ?? OUTFITS.cement
  const uid = useId().replace(/:/g, '')
  const ref = useRef(null)
  const [blink, setBlink] = useState(false)
  const [gaze, setGaze] = useState({ x: 0, y: 0 })
  const [poke, setPoke] = useState(0)
  const m = MOODS[mood] ?? MOODS.calm
  const asleep = mood === 'sleep'
  const happy = mood === 'happy'

  // an outside event (new alert) makes it jolt
  useEffect(() => { if (nudge) setPoke((n) => n + 1) }, [nudge])

  // blink every few seconds, at a slightly random rhythm
  useEffect(() => {
    if (reduce || asleep) return
    let t
    const loop = () => {
      t = setTimeout(() => {
        setBlink(true)
        setTimeout(() => setBlink(false), 140)
        loop()
      }, 2600 + Math.random() * 2800)
    }
    loop()
    return () => clearTimeout(t)
  }, [reduce, asleep])

  // pupils follow the pointer (within the eye)
  useEffect(() => {
    if (reduce || asleep) return
    let raf = 0
    const onMove = (e) => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const r = ref.current?.getBoundingClientRect()
        if (!r) return
        const dx = e.clientX - (r.left + r.width / 2)
        const dy = e.clientY - (r.top + r.height * 0.55)
        const d = Math.hypot(dx, dy) || 1
        const k = Math.min(1, d / 300)
        setGaze({ x: (dx / d) * 3.2 * k, y: (dy / d) * 3 * k })
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf) }
  }, [reduce, asleep])

  const look = mood === 'thinking' ? { x: 2.5, y: -3 } : gaze
  const lampPulse = mood === 'alert' || mood === 'critical'
  const g = (n) => `${uid}-${n}`

  const handleClick = (e) => {
    setPoke((n) => n + 1)
    onClick?.(e)
  }

  return (
    <motion.svg
      ref={ref}
      viewBox="0 0 120 132"
      width={size}
      height={size * 1.1}
      className={`shrink-0 select-none overflow-visible ${onClick ? 'cursor-pointer' : ''} ${className}`}
      role="img"
      aria-label={title ?? `ბეტონა — ${m.label}`}
      onClick={handleClick}
      whileHover={reduce ? undefined : { scale: 1.04 }}
    >
      <title>{title ?? `ბეტონა — ${m.label}`}</title>
      <defs>
        <linearGradient id={g('body')} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={o.body[0]} />
          <stop offset="1" stopColor={o.body[1]} />
        </linearGradient>
        <linearGradient id={g('hat')} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor={o.hat === 'white' ? '#ffffff' : '#ffd84a'} />
          <stop offset="1" stopColor={o.hat === 'white' ? '#cfd6da' : '#e3a300'} />
        </linearGradient>
        <linearGradient id={g('toque')} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dcd6cc" />
        </linearGradient>
        <clipPath id={g('clip')}>
          <path d="M20 72 C20 44 38 34 60 34 C82 34 100 44 100 72 L100 92 C100 110 84 119 60 119 C36 119 20 110 20 92 Z" />
        </clipPath>
      </defs>

      {/* ground shadow: shrinks as the body rises */}
      <motion.ellipse
        cx="60" cy="126" rx="34" ry="5" fill="#1a1411" opacity="0.16"
        animate={reduce || asleep ? undefined : { rx: [34, 30, 34], opacity: [0.16, 0.11, 0.16] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      />

      <motion.g
        key={`poke-${poke}`}
        style={{ originX: '60px', originY: '120px' }}
        animate={
          reduce ? undefined
            : poke ? { rotate: [0, -8, 7, -4, 2, 0] }
            : undefined
        }
        transition={{ duration: 0.6 }}
      >
        <motion.g
          animate={
            reduce ? undefined
              : happy ? { y: [0, -14, 0, -6, 0] }
              : asleep ? { y: [0, 1.5, 0] }
              : { y: [0, -3, 0] }
          }
          transition={happy ? { duration: 0.9, ease: 'easeOut' } : { duration: asleep ? 4.5 : 3.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          {/* feet */}
          <rect x="36" y="112" width="16" height="10" rx="5" fill={o.feet} />
          <rect x="68" y="112" width="16" height="10" rx="5" fill={o.feet} />

          {/* body */}
          <path d="M20 72 C20 44 38 34 60 34 C82 34 100 44 100 72 L100 92 C100 110 84 119 60 119 C36 119 20 110 20 92 Z" fill={`url(#${g('body')})`} />
          {/* shadow plane (right) clipped to the body */}
          <g clipPath={`url(#${g('clip')})`}>
            <path d="M86 30 C104 50 108 92 90 124 L120 124 L120 30 Z" fill={o.shade} opacity="0.35" />
            {/* speckles: concrete aggregate, or raisins and chocolate bits in an oat bar */}
            {[[32, 84, 1.6], [44, 106, 1.2], [78, 102, 1.8], [88, 80, 1.3], [30, 98, 1], [70, 112, 1.2], [92, 96, 1]].map(([x, y, r]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r={o.hat === 'chef' ? r * 1.5 : r} fill={o.speck} opacity={o.hat === 'chef' ? 0.6 : 0.45} />
            ))}
            {[[38, 92, 1.4], [84, 90, 1.1], [56, 110, 1.3]].map(([x, y, r]) => (
              <circle key={`l${x}`} cx={x} cy={y} r={r} fill={o.light} opacity="0.7" />
            ))}
            {/* apron */}
            {o.hat === 'chef' && (
              <g>
                <path d="M34 99 Q60 94 86 99 L84 124 L36 124 Z" fill="#fffdf9" />
                <path d="M34 99 Q60 94 86 99" fill="none" stroke="#e6ded2" strokeWidth="1.5" />
                <rect x="52" y="106" width="16" height="9" rx="2.5" fill="none" stroke="#e0d6c8" strokeWidth="1.5" />
                <path d="M34 99 L26 92 M86 99 L94 92" stroke="#fffdf9" strokeWidth="2.5" strokeLinecap="round" />
              </g>
            )}
          </g>
          {/* light edge (top-left) */}
          <path d="M25 70 C26 52 38 42 52 39" fill="none" stroke={o.light} strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />

          {/* cheeks */}
          <ellipse cx="38" cy="86" rx="6" ry="3.6" fill="#ff8a5c" opacity={mood === 'critical' ? 0.15 : 0.32} />
          <ellipse cx="82" cy="86" rx="6" ry="3.6" fill="#ff8a5c" opacity={mood === 'critical' ? 0.15 : 0.32} />

          {/* eyes */}
          {asleep ? (
            <g fill="none" stroke="#2a211c" strokeWidth="3" strokeLinecap="round">
              <path d="M40 72 Q46 76 52 72" />
              <path d="M68 72 Q74 76 80 72" />
            </g>
          ) : happy ? (
            <g fill="none" stroke="#2a211c" strokeWidth="3.2" strokeLinecap="round">
              <path d="M39 73 Q46 64 53 73" />
              <path d="M67 73 Q74 64 81 73" />
            </g>
          ) : (
            <motion.g
              style={{ originY: '70px' }}
              animate={{ scaleY: blink ? 0.1 : 1 }}
              transition={{ duration: 0.07 }}
            >
              {[46, 74].map((cx) => (
                <g key={cx}>
                  <ellipse cx={cx} cy="70" rx="9" ry={mood === 'critical' ? 11 : 10} fill="#fffdf9" />
                  <motion.g animate={{ x: look.x, y: look.y }} transition={{ type: 'spring', stiffness: 220, damping: 18 }}>
                    <circle cx={cx} cy="71" r={mood === 'critical' ? 3.6 : 4.6} fill="#2a211c" />
                    <circle cx={cx + 1.6} cy="69" r="1.4" fill="#fffdf9" />
                  </motion.g>
                </g>
              ))}
            </motion.g>
          )}

          {/* brows */}
          {BROWS[mood] && (
            <g fill="none" stroke="#2a211c" strokeWidth="3" strokeLinecap="round">
              {BROWS[mood].map((d) => <path key={d} d={d} />)}
            </g>
          )}

          {/* mouth (crossfades between moods) */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.g key={mood} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} style={{ originX: '60px', originY: '91px' }} transition={{ duration: 0.18 }}>
              {MOUTH[mood] ?? MOUTH.calm}
            </motion.g>
          </AnimatePresence>

          {/* sweat drop when critical */}
          {mood === 'critical' && !reduce && (
            <motion.path
              d="M95 52 Q99 60 95 63 Q91 60 95 52 Z" fill="#8fd3f4"
              animate={{ y: [0, 10], opacity: [0, 1, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeIn' }}
            />
          )}

          {o.hat === 'chef' ? (
            /* chef's toque: a pleated band and three puffs */
            <g>
              <circle cx="40" cy="24" r="15" fill={`url(#${g('toque')})`} />
              <circle cx="80" cy="24" r="15" fill={`url(#${g('toque')})`} />
              <circle cx="60" cy="14" r="18" fill={`url(#${g('toque')})`} />
              <path d="M44 15 C48 7 56 3 63 3" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
              <rect x="27" y="28" width="66" height="19" rx="6" fill="#fbf8f3" />
              <rect x="27" y="28" width="66" height="19" rx="6" fill="none" stroke="#e2dbd0" strokeWidth="1.2" />
              {[40, 50, 60, 70, 80].map((x) => <path key={x} d={`M${x} 31 L${x} 44`} stroke="#e6dfd4" strokeWidth="1.4" />)}
            </g>
          ) : (
            /* hard hat (yellow) or plain helmet (white) */
            <g>
              <path d="M26 44 C26 22 42 10 60 10 C78 10 94 22 94 44 Z" fill={`url(#${g('hat')})`} />
              <path d="M54 11 L66 11 L67 44 L53 44 Z" fill={o.hat === 'white' ? '#d9e0e4' : '#e8ae00'} opacity="0.65" />
              <path d="M33 38 C33 26 42 17 52 14" fill="none" stroke={o.hat === 'white' ? '#ffffff' : '#fff3b8'} strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
              <rect x="16" y="40" width="88" height="9" rx="4.5" fill={o.hat === 'white' ? '#c3ccd1' : '#e0a000'} />
              <rect x="16" y="40" width="88" height="3.5" rx="1.75" fill={o.hat === 'white' ? '#f2f5f7' : '#ffd84a'} />
            </g>
          )}

          {/* signal lamp: on top of the hat, or pinned to the toque's band like a badge */}
          {(() => {
            const [lx, ly] = o.hat === 'chef' ? [84, 37.5] : [60, 0]
            return (
              <g>
                {o.hat !== 'chef' && <rect x="53" y="2" width="14" height="10" rx="3" fill="#3b332d" />}
                <motion.circle
                  cx={lx} cy={ly} r="9" fill={m.lamp}
                  animate={reduce ? { opacity: 0.25 } : lampPulse ? { opacity: [0.15, 0.55, 0.15], r: [8, 13, 8] } : { opacity: [0.12, 0.3, 0.12], r: [8, 10, 8] }}
                  transition={{ duration: lampPulse ? (mood === 'critical' ? 0.7 : 1.2) : 2.8, repeat: Infinity, ease: 'easeInOut' }}
                />
                {o.hat === 'chef' && <circle cx={lx} cy={ly} r="6.5" fill="#3b332d" />}
                <motion.circle cx={lx} cy={ly} r={o.hat === 'chef' ? 4.6 : 5.5} animate={{ fill: m.lamp }} transition={{ duration: 0.4 }} />
                <circle cx={lx - 1.6} cy={ly - 1.6} r="1.4" fill="#ffffff" opacity="0.75" />
              </g>
            )
          })()}
        </motion.g>
      </motion.g>

      {/* thinking dots / sleep Z's */}
      {mood === 'thinking' && !reduce && (
        <g fill="#6c6259">
          {[0, 1, 2].map((i) => (
            <motion.circle key={i} cx={102 + i * 7} cy={30 - i * 6} r={2.2 + i * 0.6}
              animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }} />
          ))}
        </g>
      )}
      {asleep && !reduce && (
        <g fill="#6c6259" fontFamily="var(--font-gauge)" fontWeight="700">
          {[0, 1].map((i) => (
            <motion.text key={i} x={98 + i * 8} y={40 - i * 10} fontSize={10 + i * 4}
              animate={{ opacity: [0, 1, 0], y: [0, -8] }} transition={{ duration: 2.6, repeat: Infinity, delay: i * 1.1 }}>
              z
            </motion.text>
          ))}
        </g>
      )}
    </motion.svg>
  )
}
