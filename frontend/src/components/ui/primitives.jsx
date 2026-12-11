import { forwardRef } from 'react'
import clsx from 'clsx'

export const Button = forwardRef(function Button({ as = 'button', variant = 'primary', size = 'md', className, ...props }, ref) {
  const Comp = as
  return <Comp ref={ref} className={clsx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className)} {...props} />
})

export const Input = forwardRef(function Input({ label, error, hint, className, id, ...props }, ref) {
  const inputId = id || props.name
  return (
    <div className={clsx('field', className)}>
      {label && <label className="label" htmlFor={inputId}>{label}</label>}
      <input ref={ref} id={inputId} className="input" {...props} />
      {error ? <p className="field-error" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  )
})

export const Textarea = forwardRef(function Textarea({ label, error, hint, className, id, ...props }, ref) {
  const inputId = id || props.name
  return (
    <div className={clsx('field', className)}>
      {label && <label className="label" htmlFor={inputId}>{label}</label>}
      <textarea ref={ref} id={inputId} className="input" rows={4} {...props} />
      {error ? <p className="field-error" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  )
})

export const Select = forwardRef(function Select({ label, error, options = [], className, id, ...props }, ref) {
  const inputId = id || props.name
  return (
    <div className={clsx('field', className)}>
      {label && <label className="label" htmlFor={inputId}>{label}</label>}
      <select ref={ref} id={inputId} className="input" {...props}>
        {options.map((opt) => (
          <option key={opt.value ?? opt} value={opt.value ?? opt}>{opt.label ?? opt}</option>
        ))}
      </select>
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  )
})

export function Card({ className, ...props }) {
  return <div className={clsx('card', className)} {...props} />
}

export function Badge({ tone = 'coral', children, className, style }) {
  const tones = {
    coral: { bg: 'var(--color-primary-soft)', fg: 'var(--color-primary)' },
    teal: { bg: 'var(--color-secondary-soft)', fg: 'var(--color-secondary)' },
    warn: { bg: '#FFF7ED', fg: '#9A3412' },
  }
  const t = tones[tone] || tones.coral
  return <span className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '.35rem .7rem', borderRadius: 999, fontSize: '.78rem', fontWeight: 700, background: t.bg, color: t.fg, ...style }}>{children}</span>
}

export function Skeleton({ className, style }) {
  return <div className={clsx('skeleton', className)} style={style} />
}
