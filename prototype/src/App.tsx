import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, CircleHelp, Compass, History, LayoutGrid, LoaderCircle, RefreshCw, Search, Sparkles, X, Zap, PanelsTopLeft, Settings2 } from 'lucide-react'
import { createPortal } from 'react-dom'
import Composer from './Composer'
import { Detail, Grid, Modal, Notice } from './Works'
import { initial, cost, examples, type Work, type Mode, type Draft } from './data'
import { changeHistory, historyList } from './storage'
import { generate } from './media'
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
  goal:string,reference?:string,update:(patch:Partial<Draft>)=>void,
  submit:(draft?:Draft)=>void,busy:boolean,approval:boolean,setApproval:(v:boolean)=>void,
  progress:ReactNode,board:()=>void,history:()=>void,settings:()=>void,help:()=>void,
  charge?: {id:string,amount:number}, visible:boolean,state?:Run['state']
}
export default function App({agent}:{agent?:AgentHome}) {
  const [history, setHistory] = useState(location.hash === '#history')
  const [drafts, setDrafts] = useState({image: initial('image'), edit: initial('edit'), video: initial('video')})
  const [mode, setMode] = useState<Mode|'agent'>(agent?'agent':'image')
  const [works, setWorks] = useState<Work[]>([])
  const [results, setResults] = useState<Work[]>([])
  const [detail, setDetail] = useState<Work>()
  const [deleting, setDeleting] = useState('')
  const [help, setHelp] = useState(false)
  const [message, setMessage] = useState('')
  const noticeTimer = useRef(0)
  const [filter, setFilter] = useState('全部')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [likes, setLikes] = useState<string[]>(() => JSON.parse(localStorage.getItem('likes') || '[]'))
  const [balance, setBalance] = useState(() => Number(localStorage.getItem('balance') ?? 1280))
  const [progress, setProgress] = useState(0)
  const task = useRef<AbortController | null>(null)
  const draft = mode==='agent' ? {...initial('image'),prompt:agent?.goal??'',reference:agent?.reference} : drafts[mode]
  useEffect(()=>{
    if(agent?.visible) setMode('agent')
  },[agent?.visible,agent?.reference])
  useEffect(()=>{
    if(agent?.charge)credits(Math.max(0,balance-agent.charge.amount))
  },[agent?.charge?.id])

  function notify(text: string) {
    setMessage(text)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setMessage(''), 2300)
  }
  useEffect(() => {
    function navigate() {
      setHistory(location.hash === '#history')
      setFilter('全部')
      setSearch('')
      setDetail(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    historyList().then(setWorks).catch(() => notify('浏览器存储不可用，本次作品仅在当前页面保留'))
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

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
    if (history) location.hash = 'studio'
    window.scrollTo({top:0, behavior:'smooth'})
    requestAnimationFrame(() => document.querySelector('textarea')?.focus({preventScroll:true}))
  }

  async function submit() {
    if (task.current) return
    if (mode!=='agent'&&balance < cost(draft)) { setHelp(true); return }
    if(agent){agent.submit(mode==='agent'?undefined:draft);return}
    const controller = new AbortController()
    task.current = controller
    setResults([])
    setProgress(1)
    const start = performance.now()
    const length = draft.mode === 'video' ? draft.duration * 1000 : 3000
    const timer = window.setInterval(() => setProgress(Math.min(98, Math.ceil((performance.now() - start) / length * 100))), 80)
    controller.signal.addEventListener('abort', () => clearInterval(timer), {once:true})
    try {
      const batch = await generate({...draft, prompt:draft.prompt.trim()}, controller.signal)
      if (controller.signal.aborted) return
      setResults(batch)
      setWorks(prev => [...batch, ...prev])
      credits(balance - cost(draft))
      void changeHistory(batch).catch(() => notify('保存失败，请及时下载作品'))
      notify('生成完成')
    } catch (e) {
      if (!controller.signal.aborted) notify(e instanceof Error ? e.message : '生成失败，请重试')
    } finally {
      clearInterval(timer)
      if (task.current === controller) { task.current = null; setProgress(0) }
    }
  }
  function cancel() {
    task.current?.abort()
    task.current = null
    setProgress(0)
    notify('已取消生成，未扣除积分')
  }
  async function remove() {
    try { await changeHistory([], deleting) }
    catch { notify('删除失败，请重试'); return }
    setWorks(all => all.filter(item => item.id !== deleting))
    setResults(all => all.filter(item => item.id !== deleting))
    if (likes.includes(deleting)) favorite(deleting)
    setDeleting('')
    setDetail(undefined)
    notify('已删除作品')
  }

  const list = (history ? works : examples).filter(item =>
    (!history || item.prompt.toLowerCase().includes(search.trim().toLowerCase())) &&
    (filter === '全部' || (filter === '图片' && !item.clip) || (filter === '视频' && !!item.clip)
      || (filter === '收藏' && likes.includes(item.id))))
  const visible = history ? list : list.slice(offset % (list.length || 1)).concat(list.slice(0, offset % (list.length || 1)))
  const actions = { preview:setDetail, favorites:likes, onFavorite:favorite }
  const toast = <Notice message={message}/>
  const modal = document.querySelector('dialog[open]')

  return <>
    <header>
      <div className="header-inner flex h-full items-center">
        <a className="brand flex items-center" href="#studio"><img src="/mira.svg" alt=""/>Mira</a>
        <nav className="flex gap-1">
          <a href="#studio" className={!history ? 'active' : ''}><LayoutGrid/>创作台</a>
          <a href="#history" onClick={e=>{if(agent){e.preventDefault();agent.history()}}} className={history ? 'active' : ''}><History/>历史记录</a>
          {agent&&<button className="canvas-link" onClick={agent.board}><PanelsTopLeft size={17}/>画布</button>}
        </nav>
        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          {agent&&<button className="icon home-settings" title="创作设置" onClick={agent.settings}><Settings2 size={19}/></button>}
          <button className="icon help" title="使用帮助" aria-label="使用帮助" onClick={agent?.help||(()=>setHelp(true))}><CircleHelp size={20}/></button>
          <div className="h-5 w-px bg-zinc-200 hidden sm:block"/>
          <button className="balance" title="模拟积分" onClick={() => setHelp(true)}>
            <Zap size={15} fill="currentColor"/>{balance.toLocaleString('en-US')}
          </button>
          <img className="avatar" src="/art/portrait.png" alt="创作者头像"/>
        </div>
      </div>
    </header>
    <main>
      {!history && <div className="hero">
        <Sky/>
        <h1 className="flex items-center justify-center"><Star/>今天，想创作什么？</h1>
        <Composer draft={draft} onPatch={patch => mode==='agent'?agent?.update(patch):setDrafts(all => ({...all, [mode]:{...all[mode], ...patch}}))} switchMode={setMode}
          agent={agent&&{selected:mode==='agent',select:()=>setMode('agent'),approval:agent.approval,setApproval:agent.setApproval,state:agent.state}}
          onSubmit={submit} busy={!!agent?.busy||progress > 0} notify={notify}/>
      </div>}
      <div className="wrap">
        {!history&&agent?.progress}
        {!!progress && <div className="progress-box">
          <div className="flex items-center gap-2 text-sm">
            <LoaderCircle size={17} className="animate-spin text-violet-500"/>
            {progress < 25 ? '正在解析创意' : progress < 80 ? '正在生成作品' : '正在处理细节'} · {progress}%
            <button className="subtle ml-auto" onClick={cancel}>取消生成</button>
          </div>
          <div className="mt-3 h-1.5 bg-violet-50 rounded-full"><div className="bar" style={{width:progress+'%'}}/></div>
        </div>}
        {!history && !!results.length && <section className="mb-10">
          <div className="flex items-center mb-5 gap-2"><h2>生成结果</h2>
            <a className="subtle ml-auto" href="#history">查看历史<ArrowRight size={15}/></a>
            <button className="icon" title="收起结果" onClick={() => setResults([])}><X size={18}/></button>
          </div>
          <Grid works={results} {...actions}/>
        </section>}
        <section className={history ? 'history' : ''}>
          <div className="heading flex items-center">
            <h2 className="flex items-center gap-2">{history ? <><History/>历史记录</> : <><Compass/>灵感广场</>}</h2>
            <div className="filters flex items-center gap-1">
              {filters.map(key => <button key={key} aria-pressed={key === filter}
                onClick={() => {setFilter(key); setOffset(0)}}>{key}</button>)}
            </div>
            {history ? <label className="search">
              <Search size={16}/><input placeholder="搜索提示词" value={search} onChange={e => setSearch(e.target.value)}/>
            </label> : list.length > 1 && <button className="subtle ml-auto" onClick={() => setOffset(old => old + (list.length > 5 ? 4 : 1))}>
              <RefreshCw size={15}/>换一批</button>}
          </div>
          {!!visible.length ? <Grid works={visible} history={history} {...actions}/> :
            <div className="empty">
              <Sparkles size={32}/>
              {search ? '没有找到匹配的作品' : filter === '收藏' ? '点击作品上的爱心，收藏喜欢的作品' : '这里还没有作品'}
              {history && !search && <a href="#studio" className="primary">去创作<ArrowRight size={16}/></a>}
            </div>}
        </section>
      </div>
    </main>
    {detail && !deleting && <Detail work={detail} close={() => setDetail(undefined)} remove={setDeleting} reuse={reuse} notify={notify}/>}
    {deleting && <Modal label="删除作品" close={() => setDeleting('')}>
      <div className="small-dialog"><h2>删除这件作品？</h2><p>作品和对应的历史记录将永久删除。</p>
        <div className="mt-6 flex justify-end gap-2"><button className="secondary" onClick={() => setDeleting('')}>取消</button>
          <button className="primary bg-rose-500!" onClick={remove}>确认删除</button></div>
      </div>
    </Modal>}
    {help && <Modal label="使用帮助" close={() => setHelp(false)}>
      <div className="small-dialog">
        <h2>欢迎使用 Mira</h2>
        <p>输入提示词，或从灵感广场选择「使用同款」。按 Ctrl / ⌘ + Enter 即可开始生成。{agent&&'Agent 创作演示不扣积分。'}</p>
        <p>这是纯前端演示。图片从本地素材匹配，编辑模拟裁切和调色，视频模拟镜头运动。模型名称仅用于展示。</p>
        <p>支持拖入或粘贴 JPG、PNG、WebP 图片，单张不超过 15 MB。作品仅保存在当前浏览器。</p>
        <p>剩余 {balance} 模拟积分。每张图片 5 积分，视频每秒 4 积分。</p>
        <button className="secondary mt-5" disabled={!!progress} onClick={() => {credits(1280); setHelp(false); notify('积分已重置')}}>重置模拟积分</button>
      </div>
    </Modal>}
    {message && (modal ? createPortal(toast, modal) : toast)}
  </>
}
