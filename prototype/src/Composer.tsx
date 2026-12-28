import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Clapperboard, Copy, Dices, Image, ImagePlus, ImageUpscale, LoaderCircle, Palette, Proportions, Sparkles, SquarePen, Timer, X, Zap, WandSparkles, ArrowUpRight, Bot } from 'lucide-react'
import {ideas,status,type Run} from './prototype/demo'
import { cost, editPrompts, examples, models, modes, ratios, styles, type Draft, type Mode } from './data'
import { upload } from './media'

function Menu({ title, icon, value, options, onSelect }: {
  title: string, icon: ReactNode, value: string, options: string[], onSelect: (key: string) => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return <div className="relative" ref={root}>
    <button type="button" title={title} aria-expanded={open} className="tool" onClick={() => setOpen(!open)}>
      {icon}<span>{value}</span><ChevronDown size={14}/>
    </button>
    {open && <div className="options">
      <p className="px-3 pt-1.5 pb-2 text-xs text-zinc-400">{title}</p>
      {options.map(opt => <button type="button" key={opt} className={value === opt ? 'chosen' : ''}
        onClick={() => { onSelect(opt); setOpen(false) }}>
        {opt}{value === opt && <Check size={15}/>}
      </button>)}
    </div>}
  </div>
}

const tabs = { image: Image, edit: SquarePen, video: Clapperboard }
const hint = {
  image: '描述你想生成的画面，试试「一朵悬浮在山丘上的粉色云朵」',
  edit: '上传原图，描述你想调整的地方，例如「变成复古胶片风格」',
  video: '描述画面与镜头运动，例如「雨夜的东京街头，镜头缓缓推进」',
}

interface Props {
  agent?: {
    selected:boolean, select:()=>void, approval:boolean, setApproval:(v:boolean)=>void,state?:Run['state']
  }
  draft: Draft
  onPatch: (patch: Partial<Draft>) => void
  switchMode: (mode: Mode) => void
  onSubmit: () => void
  busy: boolean
  notify: (message: string) => void
}

export default function Composer({ draft, onPatch, switchMode, onSubmit, busy, notify, agent }: Props) {
  const { mode, reference, prompt, model, ratio, count, duration, style } = draft
  const file = useRef<HTMLInputElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const [loading, setLoading] = useState(false)
  const [drag, setDrag] = useState(false)
  const video = mode === 'video'
  const smart = agent?.selected
  async function attach(image?: File) {
    if (!image || loading) return
    setLoading(true)
    try { onPatch({reference: await upload(image)}) }
    catch (e) { notify(e instanceof Error && e.name === 'Error' ? e.message : '图片无法读取，请换一张图片') }
    finally { setLoading(false) }
  }
  function shuffle() {
    const pool = smart ? ideas.map(i=>i[2]) : mode === 'edit' ? editPrompts : examples.filter(item => !!item.clip === video).map(item => item.prompt)
    const choices = pool.filter(value => value !== prompt)
    onPatch({ prompt: choices[Math.floor(Math.random() * choices.length)] })
    text.current?.focus()
  }
  function submit() {
    if (loading || busy) return
    if (mode === 'edit' && !reference) { notify('请先上传需要编辑的图片'); file.current?.focus(); return }
    if (!prompt.trim()) { notify('先描述一下你的创意吧'); text.current?.focus(); return }
    onSubmit()
  }
  return <div className={'composer ' + (agent?'with-agent ':'') + (drag ? 'dragging' : '')}
    onDragOver={e => {e.preventDefault(); setDrag(true)}}
    onDragLeave={e => {if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false)}}
    onDrop={e => {e.preventDefault(); setDrag(false); void attach(e.dataTransfer.files[0])}}>
    <div className="flex items-center justify-between gap-1">
      <div className="tabs flex">
        {agent&&<button type="button" aria-pressed={smart} disabled={loading} onClick={agent.select}><Bot size={19}/>Agent 创作</button>}
        {(Object.keys(modes) as Mode[]).map(key => {
          const Icon = tabs[key]
          return <button type="button" key={key} aria-pressed={!smart && key === mode} disabled={loading}
            onClick={() => switchMode(key)}><Icon size={18}/>{modes[key]}</button>
        })}
      </div>
      <button type="button" className="subtle shuffle" onClick={shuffle} aria-label="随机灵感" title="随机灵感">
        <Dices size={17}/><span className="hidden sm:inline">随机灵感</span>
      </button>
    </div>
    <div className="prompt flex items-start gap-4">
      <input className="hidden" type="file" accept="image/png,image/jpeg,image/webp" ref={file}
        onChange={e => {void attach(e.target.files?.[0]); e.target.value = ''}}/>
      <div className="relative shrink-0">
        <button type="button" className={'uploader ' + (reference ? 'filled' : '')} aria-label="上传图片"
          title="点击或拖入 JPG、PNG、WebP，不超过 15 MB" onClick={() => file.current?.click()}>
          {loading ? <LoaderCircle className="animate-spin"/> : reference ? <img src={reference} alt="参考图"/> :
            <><ImagePlus size={22} strokeWidth={1.7}/>{mode === 'edit' ? '上传原图' : video ? '首帧图' : '参考图'}</>}
        </button>
        {reference && <button type="button" className="remove-image" aria-label="移除图片" onClick={() => onPatch({reference:undefined})}><X size={13}/></button>}
      </div>
      <textarea ref={text} value={prompt} maxLength={1200} aria-label="提示词" placeholder={smart?'描述你的创作目标，试试「为一款香水设计海报、三张分镜和一段宣传视频」':hint[mode]}
        onChange={e => onPatch({prompt:e.target.value})}
        onKeyDown={e => {if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()}}
        onPaste={e => {if (e.clipboardData.files.length) { e.preventDefault(); void attach(e.clipboardData.files[0]) }}}/>
    </div>
    <div className="toolbar flex items-center justify-between gap-3">
      {smart?<div className="tools smart-tools flex items-center gap-2">
        <Menu title="执行模式" icon={<WandSparkles size={17} color="#7650ef"/>} value={agent.approval?'先确认计划':'自动执行'}
          options={['自动执行','先确认计划']} onSelect={v=>agent.setApproval(v==='先确认计划')}/>
        <div className="starters">
          {ideas.slice(0,3).map(([name,,value])=><button type="button" key={name} onClick={()=>{onPatch({prompt:value});text.current?.focus()}}>
            {name}<ArrowUpRight size={13}/>
          </button>)}
        </div>
      </div>:<div className="tools flex flex-wrap items-center gap-2" key={mode}>
        <Menu title="选择模型" icon={<img src="/mira.svg" width="18" alt=""/>} value={model}
          options={models[mode]} onSelect={model => onPatch({model})}/>
        <Menu title="画面比例" icon={<Proportions size={17}/>} value={ratio}
          options={mode === 'edit' ? ['原比例', ...ratios] : ratios} onSelect={ratio => onPatch({ratio})}/>
        {video ? <Menu title="视频时长" icon={<Timer size={16}/>} value={duration + ' 秒'} options={['5 秒','10 秒']}
          onSelect={v => onPatch({duration:parseInt(v)})}/> :
          <Menu title="生成数量" icon={<Copy size={16}/>} value={count + ' 张'} options={['1 张','2 张','4 张']}
            onSelect={v => onPatch({count:parseInt(v)})}/>}
        <Menu title="画面风格" icon={mode === 'edit' ? <ImageUpscale size={16}/> : <Palette size={17}/>} value={style}
          options={styles} onSelect={style => onPatch({style})}/>
      </div>}
      <button type="button" className="primary generate" onClick={submit} disabled={busy || loading} title="Ctrl / ⌘ + Enter">
        {busy ? agent?.state&&agent.state!=='running'?status[agent.state]:<><LoaderCircle size={18} className="animate-spin"/>任务进行中</> :smart?<><Sparkles size={18} fill="currentColor"/>{agent.approval?'生成计划':'开始创作'}</> :
          <><Sparkles size={18} fill="currentColor"/>开始生成<span className="price"><Zap size={14} fill="currentColor"/>{cost(draft)}</span></>}
      </button>
    </div>
  </div>
}
