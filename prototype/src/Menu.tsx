import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { ControllerChoice } from './prototype/controller'

type MenuProps = {
  title: string
  icon: ReactNode
  value: string
  options: string[]
  onSelect: (value: string) => void
  chat?: boolean
  emptyMessage?: string
}

export function Menu({ title, icon, value, options, onSelect, chat = false, emptyMessage }: MenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      root.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return <div className={chat ? 'mode' : 'relative'} ref={root}>
    <button type="button" title={title} aria-label={title + ' · ' + value} aria-expanded={open}
      className={chat ? undefined : 'tool'} onClick={() => setOpen(!open)}>
      {icon}<span>{value}</span><ChevronDown size={14}/>
    </button>
    {open && <div className={chat ? 'mode-menu' : 'options'}>
      {(!chat || !options.length) && <p className="px-3 pt-1.5 pb-2 text-xs text-zinc-400">
        {options.length ? title : emptyMessage}
      </p>}
      {options.map(opt => <button type="button" key={opt} aria-pressed={value === opt} className={value === opt ? 'chosen' : ''}
        onClick={() => { onSelect(opt); setOpen(false) }}>
        {opt}{value === opt && <Check size={15}/>}
      </button>)}
    </div>}
  </div>
}

export function ControllerMenu({ choice, chat = false }: { choice: ControllerChoice, chat?: boolean }) {
  return <Menu chat={chat} title="主控模型" icon={<img src="/mira.svg" width="16" alt=""/>}
    value={choice.selected?.label ?? '请重选'} options={choice.labels} emptyMessage={choice.warning}
    onSelect={choice.select}/>
}
