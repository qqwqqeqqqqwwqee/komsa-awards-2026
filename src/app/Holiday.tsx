import { useEffect, useState, type CSSProperties } from 'react'

export function useHolidayPreference(key: 'lights' | 'snow', defaultValue: boolean) {
  const storageKey = `komsa-holiday-${key}`
  const [enabled, setEnabled] = useState(() => {
    try {
      const value = localStorage.getItem(storageKey)
      if (value !== null) return value === 'on'
    } catch { /* display preferences are optional */ }
    return defaultValue
  })
  useEffect(() => {
    try { localStorage.setItem(storageKey, enabled ? 'on' : 'off') } catch { /* private browsing */ }
  }, [enabled, storageKey])
  return [enabled, setEnabled] as const
}

function LightString({ width, height, count, className }: { width: number; height: number; count: number; className: string }) {
  const sag = height * .72
  return <svg className={className} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
    <path d={`M0 7Q${width / 2} ${7 + sag} ${width} 7`} fill="none" stroke="#2b2922" strokeWidth="3" />
    {Array.from({ length: count }, (_, index) => {
      const t = (index + .22) / (count - .54)
      return <g key={index} transform={`translate(${width * t} ${7 + 2 * sag * t * (1 - t)}) rotate(${(t - .5) * 28})`}>
        <path d="M0 0v11" stroke="#2b2922" strokeWidth="3" />
        <rect x="-4" y="9" width="8" height="7" rx="1.5" fill="#8b7b5f" />
        <ellipse className={`light-bulb tone-${index % 3}`} cx="0" cy="22" rx="5.5" ry="8" style={{ animationDelay: `${index * -.39}s` }} />
      </g>
    })}
  </svg>
}

export function Garland({ lit }: { lit: boolean }) {
  return <div className={`garland${lit ? '' : ' lights-off'}`} aria-hidden="true">
    <LightString className="garland-wide" width={1440} height={84} count={17} />
    <LightString className="garland-narrow" width={450} height={67} count={11} />
  </div>
}

export function Snow() {
  return <div className="holiday-snow" aria-hidden="true">
    {Array.from({ length: 28 }, (_, i) => <i key={i} style={{
      '--left': `${(i * 37 + 11) % 100}%`, '--rest': `${(i * 29 + 8) % 98}%`,
      '--duration': `${10 + i % 8}s`, '--delay': `${i * -.71}s`,
      '--size': `${2 + i % 4}px`, '--drift': `${i % 2 ? 37 : -26}px`,
    } as CSSProperties} />)}
  </div>
}

export function HolidayControls({ lights, snow, toggleLights, toggleSnow }: {
  lights: boolean; snow: boolean; toggleLights: () => void; toggleSnow: () => void
}) {
  return <div className="holiday-controls" role="group" aria-label="Новогодние эффекты">
    <button type="button" aria-pressed={lights} onClick={toggleLights}><i aria-hidden="true" />Гирлянда</button>
    <button type="button" aria-pressed={snow} onClick={toggleSnow}><i aria-hidden="true" />Снег</button>
  </div>
}
