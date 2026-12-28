import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowUpRight, Clapperboard, Copy, Download, Heart, Play, SquarePen, Trash2, X } from 'lucide-react'
import { modes, type Mode, type Work } from './data'
import { download } from './media'

export function Modal({children, close, label}: { children: ReactNode, close: () => void, label: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const modal = ref.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  return <dialog ref={ref} aria-label={label} onCancel={close}
    onClick={e => { if (e.target === ref.current) close() }}>
    <div className="relative">
      <button type="button" aria-label="关闭" className="icon close" onClick={close}><X size={19}/></button>
      {children}
    </div>
  </dialog>
}

export function Grid({ works, favorites, onFavorite, preview, history = false }: {
  works: Work[]
  favorites: string[]
  onFavorite: (id: string) => void
  preview: (item: Work) => void
  history?: boolean
}) {
  return <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
    {works.map(item => {
      const liked = favorites.includes(item.id)
      return <article key={item.id} className="min-w-0">
        <div className="tile group">
          <button className="absolute inset-0 w-full text-left" onClick={() => preview(item)} aria-label={'预览' + item.title}>
            <img src={item.cover} alt="" className="size-full object-cover transition-transform duration-500 group-hover:scale-105"/>
            <span className="shade"/>
            {item.clip && <span className="duration"><Play size={11} fill="white"/>00:{String(item.duration).padStart(2,'0')}</span>}
            <span className="tile-title truncate">{item.title}</span>
          </button>
          <button className="like" title={liked ? '取消收藏' : '收藏'} aria-pressed={liked} onClick={() => onFavorite(item.id)}>
            <Heart size={18} fill={liked ? '#ff637d' : 'none'} color={liked ? '#ff637d' : 'white'}/>
          </button>
        </div>
        {history && <div className="flex items-center justify-between text-xs text-zinc-500 mt-2.5 mb-2">
          {modes[item.mode]}<span>{new Date(item.time!).toLocaleString('zh-CN', { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' })}</span>
        </div>}
      </article>
    })}
  </div>
}

export function Detail({ work, close, reuse, remove, notify }: {
  work: Work, close: () => void, reuse: (item: Work, mode?: Mode) => void,
  remove: (id: string) => void, notify: (text: string) => void
}) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(work.prompt); notify('已复制提示词') }
    catch { notify('复制失败，请选中提示词手动复制') }
  }
  return <Modal close={close} label="作品详情">
    <div className="detail">
      <div className="media">
        {work.clip ? <video controls autoPlay muted loop playsInline src={work.clip} poster={work.cover}/> :
          <img src={work.cover} alt={work.title}/>}
      </div>
      <div className="detail-body">
        <h2>{work.time ? modes[work.mode] : work.title}</h2>
        <div className="flex flex-wrap gap-2 text-xs text-zinc-500">
          {[work.model, work.ratio, work.clip ? work.duration + ' 秒' : work.style].map(text =>
            <span className="bg-zinc-100 rounded-md px-2 py-1" key={text}>{text}</span>)}
        </div>
        <div className="my-6">
          <div className="flex justify-between items-center text-sm font-semibold">提示词
            <button className="icon" title="复制提示词" onClick={copy}><Copy size={15}/></button>
          </div>
          <p className="leading-6 text-sm text-zinc-600 mt-1 max-h-36 overflow-auto break-words select-text">{work.prompt}</p>
        </div>
        <div className="mt-auto grid gap-2">
          <button className="primary" onClick={() => reuse(work)}><ArrowUpRight size={18}/>{work.time ? '复用参数' : '使用同款'}</button>
          {!work.clip && <div className="grid grid-cols-2 gap-2">
            <button className="secondary" onClick={() => reuse(work, 'edit')}><SquarePen size={16}/>继续编辑</button>
            <button className="secondary" onClick={() => reuse(work, 'video')}><Clapperboard size={16}/>转为视频</button>
          </div>}
          <div className="flex gap-2">
            <button className="secondary flex-1" onClick={() => download(work)}><Download size={16}/>下载{work.clip ? '视频' : '图片'}</button>
            {work.time && <button className="secondary text-rose-500" title="删除作品" onClick={() => remove(work.id)}><Trash2 size={16}/></button>}
          </div>
        </div>
      </div>
    </div>
  </Modal>
}

export function Notice({message}: {message: string}) {
  return message && <div className="notice" role="status">{message}</div>
}
