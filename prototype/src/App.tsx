import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleHelp, Compass, History, LayoutGrid, RefreshCw, Sparkles, Zap, PanelsTopLeft, Settings2 } from 'lucide-react'
import { createPortal } from 'react-dom'
import Composer from './Composer'
import { Detail, Grid, Modal, Notice } from './Works'
import { initial, cost, examples, type Work, type Mode, type Draft } from './data'
import type { ControllerChoice } from './prototype/controller'
import type {Run} from './prototype/demo'

const filters = ['全部', '图片', '视频', '收藏']

function Sky() {
  return <div className="sky" aria-hidden="true">
    <svg viewBox="0 0 1440 490" preserveAspectRatio="none">
      <defs>
        <linearGradient id="silk">
          <stop stopColor="#b68bff" stopOpacity=".5"/>
          <stop offset=".32" stopColor="#daabff" stopOpacity=".04"/>
          <stop offset=".65" stopColor="#aaa4ff" stopOpacity=".04"/>
          <stop offset="1" stopColor="#82baff" stopOpacity=".58"/>
        </linearGradient>
      </defs>
      {Array.from({length: 40}, (_, i) =>
        <path key={i} stroke="url(#silk)" fill="none" strokeWidth=".8"
          d={`M-50 ${108+i*5.1} C200 ${100+i*2.5},260 ${470-i*6.8},645 287 S1060 ${370-i*5.6},1260 ${214+i*2.4} S1450 ${138+i*5},1540 110`}/>)}
    </svg>
  </div>
}

function Star() {
  return <svg width="50" height="48" viewBox="0 0 52 50" fill="none" aria-hidden="true">
    <defs><linearGradient id="shine" x1="0" y1="1" x2=".95" y2=".1">
      <stop stopColor="#429aff"/><stop offset=".42" stopColor="#6950ff"/><stop offset="1" stopColor="#ce87ff"/>
    </linearGradient></defs>
    <path fill="url(#shine)" d="M21 6Q23 4 24 8C26 20 31 24 42 26Q46 27 42 29C31 31 26 35 24 46Q22 51 20 46C18 35 14 31 3 29Q-2 27 3 26C14 24 18 20 21 6Z"/>
    <path fill="#a372ff" d="M42 0Q43 8 51 9Q43 10 42 18Q41 10 33 9Q41 8 42 0"/>
  </svg>
}

export type AgentHome = {
  controller: ControllerChoice
  goal:string,reference?:string,update:(patch:Partial<Draft>)=>void,
  submit:(draft?:Draft)=>void,busy:boolean,approval:boolean,setApproval:(v:boolean)=>void,
  progress:ReactNode,board:()=>void,history:()=>void,settings:()=>void,help:()=>void,
  charge?: {id:string,amount:number}, visible:boolean,state?:Run['state']
}
export default function App({agent}:{agent:AgentHome}) {
  const [drafts, setDrafts] = useState({image: initial('image'), edit: initial('edit'), video: initial('video')})
  const [mode, setMode] = useState<Mode|'agent'>('agent')
  const [detail, setDetail] = useState<Work>()
  const [help, setHelp] = useState(false)
  const [message, setMessage] = useState('')
  const noticeTimer = useRef(0)
  const [filter, setFilter] = useState('全部')
  const [offset, setOffset] = useState(0)
  const [likes, setLikes] = useState<string[]>(() => JSON.parse(localStorage.getItem('likes') || '[]'))
  const [balance, setBalance] = useState(() => Number(localStorage.getItem('balance') ?? 1280))
  const draft = mode==='agent' ? {...initial('image'),prompt:agent.goal,reference:agent.reference} : drafts[mode]
  useEffect(()=>{
    if(agent.visible) setMode('agent')
  },[agent.visible,agent.reference])
  useEffect(()=>{
    if(agent.charge)credits(Math.max(0,balance-agent.charge.amount))
  },[agent.charge?.id])

  function notify(text: string) {
    setMessage(text)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setMessage(''), 2300)
  }
  function favorite(id: string) {
    const next = likes.includes(id) ? likes.filter(value => value !== id) : [...likes, id]
    setLikes(next)
    localStorage.setItem('likes', JSON.stringify(next))
  }
  function credits(amount: number) {
    setBalance(amount)
    localStorage.setItem('balance', String(amount))
  }
  function update(next: Draft) {
    setDrafts(all => ({...all, [next.mode]:next}))
  }
  function reuse(item: Work, target?: Mode) {
    const next = initial(target || item.mode)
    if (target) {
      next.reference = item.cover
      if (target === 'video' && item.ratio !== '原比例') next.ratio = item.ratio
    } else {
      const {reference, model, ratio, style, prompt, count, duration} = item
      Object.assign(next, {reference, model, ratio, style, prompt, count, duration})
    }
    update(next)
    setMode(next.mode)
    setDetail(undefined)
    window.scrollTo({top:0, behavior:'smooth'})
    requestAnimationFrame(() => document.querySelector('textarea')?.focus({preventScroll:true}))
  }

  function submit() {
    if (mode !== 'agent' && balance < cost(draft)) { setHelp(true); return }
    agent.submit(mode === 'agent' ? undefined : draft)
  }

  const list = examples.filter(item =>
    (filter === '全部' || (filter === '图片' && !item.clip) || (filter === '视频' && !!item.clip)
      || (filter === '收藏' && likes.includes(item.id))))
  const visible = list.slice(offset % (list.length || 1)).concat(list.slice(0, offset % (list.length || 1)))
  const actions = { preview:setDetail, favorites:likes, onFavorite:favorite }
  const toast = <Notice message={message}/>
  const modal = document.querySelector('dialog[open]')

  return <>
    <header>
      <div className="header-inner flex h-full items-center">
        <a className="brand flex items-center" href="#studio"><img src="/mira.svg" alt=""/>Mira</a>
        <nav className="flex gap-1">
          <a href="#studio" className="active"><LayoutGrid/>创作台</a>
          <button className="history-link" onClick={agent.history}><History/>历史记录</button>
          <button className="canvas-link" onClick={agent.board}><PanelsTopLeft size={17}/>画布</button>
        </nav>
        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          <button className="icon home-settings" title="创作设置" onClick={agent.settings}><Settings2 size={19}/></button>
          <button className="icon help" title="使用帮助" aria-label="使用帮助" onClick={agent.help}><CircleHelp size={20}/></button>
          <div className="h-5 w-px bg-zinc-200 hidden sm:block"/>
          <button className="balance" title="模拟积分" onClick={() => setHelp(true)}>
            <Zap size={15} fill="currentColor"/>{balance.toLocaleString('en-US')}
          </button>
          <img className="avatar" src="/art/portrait.png" alt="创作者头像"/>
        </div>
      </div>
    </header>
    <main>
      <div className="hero">
        <Sky/>
        <h1 className="flex items-center justify-center"><Star/>今天，想创作什么？</h1>
        <Composer draft={draft} onPatch={patch => mode==='agent'?agent.update(patch):setDrafts(all => ({...all, [mode]:{...all[mode], ...patch}}))} switchMode={setMode}
          agent={{controller:agent.controller,selected:mode==='agent',select:()=>setMode('agent'),approval:agent.approval,setApproval:agent.setApproval,state:agent.state}}
          onSubmit={submit} busy={agent.busy} notify={notify}/>
      </div>
      <div className="wrap">
        {agent.progress}
        <section>
          <div className="heading flex items-center">
            <h2 className="flex items-center gap-2"><Compass/>灵感广场</h2>
            <div className="filters flex items-center gap-1">
              {filters.map(key => <button key={key} aria-pressed={key === filter}
                onClick={() => {setFilter(key); setOffset(0)}}>{key}</button>)}
            </div>
            {list.length > 1 && <button className="subtle ml-auto" onClick={() => setOffset(old => old + (list.length > 5 ? 4 : 1))}>
              <RefreshCw size={15}/>换一批</button>}
          </div>
          {!!visible.length ? <Grid works={visible} {...actions}/> :
            <div className="empty">
              <Sparkles size={32}/>
              {filter === '收藏' ? '点击作品上的爱心，收藏喜欢的作品' : '这里还没有作品'}
            </div>}
        </section>
      </div>
    </main>
    {detail && <Detail work={detail} close={() => setDetail(undefined)} reuse={reuse} notify={notify}/>}
    {help && <Modal label="使用帮助" close={() => setHelp(false)}>
      <div className="small-dialog">
        <h2>欢迎使用 Mira</h2>
        <p>输入提示词，或从灵感广场选择「使用同款」。按 Ctrl / ⌘ + Enter 即可开始生成。Agent 创作演示不扣积分。</p>
        <p>这是纯前端演示。图片从本地素材匹配，编辑模拟裁切和调色，视频模拟镜头运动。模型名称仅用于展示。</p>
        <p>支持拖入或粘贴 JPG、PNG、WebP 图片，单张不超过 15 MB。作品仅保存在当前浏览器。</p>
        <p>剩余 {balance} 模拟积分。每张图片 5 积分，视频每秒 4 积分。</p>
        <button className="secondary mt-5" onClick={() => {credits(1280); setHelp(false); notify('积分已重置')}}>重置模拟积分</button>
      </div>
    </Modal>}
    {message && (modal ? createPortal(toast, modal) : toast)}
  </>
}
