import {useEffect,useRef,useState, type PointerEvent} from 'react'
import {MousePointer2,Hand,Type,ImagePlus,Minus, Plus,Scan,Undo2,Redo2, Play, Download,Trash2,Expand, MessageSquarePlus, Layers, Upload, Pencil,Check} from 'lucide-react'
import type {Asset} from './demo'

export function exportItem(asset:Asset) {
  const a=document.createElement('a')
  a.href=asset.clip||asset.image||'data:text/plain;charset=utf-8,'+encodeURIComponent(asset.text||'')
  a.download=asset.title+'.'+(asset.clip?asset.clip.startsWith('data:video/mp4')?'mp4':'webm':asset.image?asset.image.startsWith('data:image/jpeg')?'jpg':asset.image.startsWith('data:image/webp')?'webp':'png':'txt')
  a.click()
}

interface Props {
  assets:Asset[]
  change:(next:Asset[])=>void
  upload:()=>void
  drop:(file:File)=>void
  preview:(asset:Asset)=>void
  reference:(asset:Asset)=>void
  note:(asset?:Asset)=>void
  pick:string
  select:(id:string)=>void
  focus:number
  library:()=>void
  visible:boolean
}

export default function Board({assets,change,upload,drop,preview,reference,note,pick,select,focus,library,visible}:Props) {
  const [hand,setHand]=useState(false)
  const [view,setView]=useState({x:0,y:0,z:1})
  const [back,setBack]=useState<Asset[][]>([])
  const [next,setNext]=useState<Asset[][]>([])
  const [dragOver,setDragOver]=useState(false)
  const root=useRef<HTMLDivElement>(null)
  const previous=useRef(assets)
  const drag=useRef<{id:string,x:number,y:number,x0:number,y0:number}> (null)
  const item=assets.find(a=>a.id===pick)
  const {x,y,z}=view
  function fit() {
    const el=root.current
    if(!el?.clientWidth) return
    if(!assets.length) {setView({x:0,y:0,z:1});return}
    const left=Math.min(...assets.map(a=>a.x)), top=Math.min(...assets.map(a=>a.y))
    const w=Math.max(...assets.map(a=>a.x))-left+270
    const h=Math.max(...assets.map(a=>a.y))-top+192
    const zoom=Math.max(.1,Math.min(1,(el.clientWidth-56)/w,(el.clientHeight-195)/h))
    setView({x:(el.clientWidth-w*zoom)/2-left*zoom,y:(el.clientHeight-h*zoom)/2-top*zoom,z:zoom})
  }
  useEffect(()=>{fit()},[focus,visible,assets.length])
  useEffect(()=>{
    if(previous.current!==assets){
      const old=previous.current
      setBack(b=>[...b.slice(-14),old])
      setNext([])
      previous.current=assets
    }
  },[assets])
  function history(undo:boolean) {
    const to=(undo?back:next).at(-1)
    if(!to) return
    if(undo){setBack(back.slice(0,-1));setNext([...next,assets])}
    else {setNext(next.slice(0,-1));setBack([...back,assets])}
    previous.current=to
    change(to)
    select('')
  }
  function zoom(n:number,cx=root.current!.clientWidth/2,cy=root.current!.clientHeight/2) {
    const scale=Math.max(.1,Math.min(3,n))
    setView({x:cx-(cx-x)*scale/z,y:cy-(cy-y)*scale/z,z:scale})
  }
  function start(e:PointerEvent<HTMLDivElement>) {
    if((e.target as HTMLElement).closest('button,.floating')) return
    const id=hand?'':(e.target as HTMLElement).closest<HTMLElement>('[data-asset]')?.dataset.asset||''
    const a=assets.find(a=>a.id===id)
    select(id)
    drag.current={id,x:e.clientX,y:e.clientY,x0:a?.x??x,y0:a?.y??y}
    root.current!.setPointerCapture(e.pointerId)
  }
  function move(e:PointerEvent<HTMLDivElement>,end=false){
    const d=drag.current
    if(!d)return
    const left=d.x0+(e.clientX-d.x)/(d.id?z:1),top=d.y0+(e.clientY-d.y)/(d.id?z:1)
    if(!d.id)setView({x:left,y:top,z})
    else {
      const el=root.current?.querySelector<HTMLElement>('[data-asset="'+d.id+'"]')
      if(el) {el.style.left=left+'px'; el.style.top=top+'px'}
      if(end && (d.x0!==left||d.y0!==top))change(assets.map(a=>a.id===d.id?{...a,x:left,y:top}:a))
    }
    if(end)drag.current=null
  }
  return <div ref={root} className={'board '+(hand?'hand ':'')+(dragOver?'dropping':'')}
    style={{backgroundPosition:x+'px '+y+'px',backgroundSize:Math.max(10,22*z)+'px '+Math.max(10,22*z)+'px'}}
    onPointerDown={start} onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)} onPointerCancel={e=>move(e,true)}
    onDragOver={e=>{e.preventDefault();setDragOver(true)}} onDragLeave={()=>setDragOver(false)}
    onDrop={e=>{e.preventDefault();setDragOver(false);drop(e.dataTransfer.files[0])}}
    onWheel={e=>{const r=e.currentTarget.getBoundingClientRect();zoom(z*(e.deltaY>0?.9:1.1),e.clientX-r.left,e.clientY-r.top)}}>
    <div className="floating tools">
      <button title="选择" aria-pressed={!hand} onClick={()=>setHand(false)}><MousePointer2 fill="currentColor"/></button>
      <button title="平移" aria-pressed={hand} onClick={()=>{setHand(true);select('')}}><Hand/></button>
      <i/>
      <button title="添加文本" onClick={()=>note()}><Type/></button>
      <button title="上传图片" onClick={upload}><ImagePlus/></button>
      <i/>
      <button title="撤销" disabled={!back.length} onClick={()=>history(true)}><Undo2/></button>
      <button title="重做" disabled={!next.length} onClick={()=>history(false)}><Redo2/></button>
    </div>
    {!assets.length && <div className="empty-board">
      <img draggable="false" src="/art/empty.png" alt=""/>
      <h2>从这里开始创作</h2>
      <p>与 Mira 对话生成作品，或将素材拖到画布</p>
      <button className="soft" onClick={upload}><Upload/>上传素材</button>
    </div>}
    <div className="world" style={{transform:'translate('+x+'px,'+y+'px) scale('+z+')'}}>
      {assets.map(a=><div data-asset={a.id} key={a.id} className={'art '+(a.id===pick?'selected':'')} style={{left:a.x,top:a.y}}>
        {a.image?<img src={a.image} alt={a.title} draggable="false"/>:<p>{a.text}</p>}
        {a.clip&&<button title="播放视频" onClick={()=>preview(a)} className="play"><Play fill="currentColor"/></button>}
        <div>{a.title}<button title="预览" onClick={()=>preview(a)}><Expand/></button></div>
      </div>)}
    </div>
    {item&&<div className="floating actions">
      {item.image?<button onClick={()=>reference(item)}><MessageSquarePlus/>引用到对话</button>:<button onClick={()=>note(item)}><Pencil/>编辑文字</button>}
      <button title="查看作品" onClick={()=>preview(item)}><Expand/></button>
      <button title="下载" onClick={()=>exportItem(item)}><Download/></button>
      <button title="移出画布" onClick={()=>{change(assets.filter(a=>a.id!==pick));select('')}}><Trash2/></button>
      <button title="取消选择" onClick={()=>select('')}><Check/></button>
    </div>}
    <div className="floating layers"><button title="画布图层" onClick={library}><Layers/></button></div>
    <div className="floating zoom">
      <button title="缩小" onClick={()=>zoom(z-.1)}><Minus/></button>
      <button title="重置缩放" onClick={()=>zoom(1)}>{Math.round(z*100)}%</button>
      <button title="放大" onClick={()=>zoom(z+.1)}><Plus/></button>
      <i/><button title="适应画布" onClick={fit}><Scan/></button>
    </div>
  </div>
}
