import {useEffect,useRef,useState} from 'react'
import {Activity,Plus,History,FolderClosed, CircleHelp, Settings2, PanelLeftOpen, CloudCheck,ChevronDown, Download, Trash2, X, Check, PencilLine, Image as Picture, Clapperboard, Upload, MessageSquarePlus, Layers, GalleryVerticalEnd, ArrowUpRight, Sparkles,ArrowLeft} from 'lucide-react'
import {upload} from '../media'
import {examples,cost,type Draft} from '../data'
import App from '../App'
import Process from './Process'
import {active,blank,ideas,place,plan,projects,save,simulate,uid,videoInputs,type Asset,type Project,type Run} from './demo'
import Board,{exportItem} from './Board'
import {Conversation, Trace} from './Conversation'
import {useController} from './controller'
import './prototype.css'

const panels={history:'历史项目',library:'素材库',layers:'画布图层',export:'导出作品',trace:'执行记录',help:'使用帮助',settings:'创作设置',note:'画布文字',rename:'项目名称',preview:'作品预览',inspire:'灵感模板',replace:'修改创作计划',remove:'删除项目'}
type Panel=keyof typeof panels
const mobile=()=>window.innerWidth<=760
export default function Studio(){
  const [canvas,setCanvas]=useState(false)
  const [charge,setCharge]=useState<{id:string,amount:number}>()
  const [project,setProject]=useState<Project>(blank)
  const [saved,setSaved]=useState('已保存')
  const [history,setHistory]=useState<Project[]>([])
  const [panel,setPanel]=useState<Panel>()
  const [collapsed,setCollapsed]=useState(false)
  const [goal,setGoal]=useState('')
  const [ref,setRef]=useState<Asset>()
  const [approval,setApproval]=useState(false)
  const [retryDemo,setRetryDemo]=useState(false)
  const [pick,setPick]=useState('')
  const [focus,setFocus]=useState(0)
  const [selected,setSelected]=useState<Asset>()
  const [value,setValue]=useState('')
  const [notice,setNotice]=useState('')
  const [toRemove,setRemove]=useState<Project>()
  const [width,setWidth]=useState(0)
  const timer=useRef(0)
  const input=useRef<HTMLInputElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const {assets,runs}=project
  const run=runs.at(-1)
  function notify(text:string) {
    setNotice(text)
    clearTimeout(timer.current)
    timer.current=window.setTimeout(()=>setNotice(''),2400)
  }
  const controller=useController(notify)
  function showBoard() {
    if(goal===run?.goal){setGoal('');setRef(undefined)}
    setCanvas(true);setFocus(v=>v+1);if(mobile())setCollapsed(true);window.scrollTo(0,0)
  }
  function scrollToPlan(){
    requestAnimationFrame(()=>{
      const el=document.querySelector('.process')
      const composer=document.querySelector('.composer')
      if(!el||!composer)return
      const top=el.getBoundingClientRect().top
      const room=Math.max(22,window.innerHeight-el.clientHeight-40)
      const offset=Math.min(room,top-composer.getBoundingClientRect().top+24)
      window.scrollBy({top:top-offset,behavior:'smooth'})
    })
  }
  function close(){setPanel(undefined)}
  useEffect(()=>{
    if(!panel)return
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[panel])
  useEffect(()=>{
    if(!runs.length&&!assets.length&&project.name==='未命名项目'&&!localStorage.getItem('agent-'+project.id))return
    localStorage.setItem('agent-'+project.id,'1')
    let current=true
    setSaved('保存中')
    save({...project,updated:Date.now()}).then(()=>{if(current)setSaved('已保存')}).catch(()=>setSaved('保存失败'))
    return ()=>{current=false}
  },[project])
  useEffect(()=>{
    if(panel==='history'||panel==='library')projects().then(setHistory).catch(()=>notify('暂时无法读取本地项目'))
  },[panel])

  function patchLast(partial:Partial<Run>) {
    setProject(prev=>({...prev,runs:prev.runs.map((r,i)=>i===prev.runs.length-1?{...r,...partial}:r)}))
  }
  useEffect(()=>{
    if(!run||run.state!=='running')return
    const current=run.steps[run.cursor]
    if(run.retryDemo&&run.cursor===1&&!current.retry){
      const timeout=window.setTimeout(()=>patchLast({
        steps:run.steps.map((s,i)=>i===1?{...s,retry:true}:s)
      }),1100)
      return ()=>clearTimeout(timeout)
    }
    const inputs=current.kind==='video'?videoInputs(run,assets).map(a=>a.id):undefined
    const abort=new AbortController()
    const signal=abort.signal
    simulate(run,assets,signal).then(asset=>{
      if(signal.aborted)return
      setProject(prev=>{
        if(prev.runs.at(-1)!==run)return prev
        const steps=run.steps.map((s,i)=>i===run.cursor?{...s,result:asset?.id,inputs}:s)
        const cursor=run.cursor+1
        const finished=cursor===steps.length
        const updated:Run={...run,cursor,steps,state:finished?'done':'running'}
        return {...prev,assets:asset?[...prev.assets,{...asset,...place(prev.assets,{title:asset.title,id:asset.id})}]:prev.assets,
          runs:[...prev.runs.slice(0,-1),updated]}
      })
      if(run.cursor===run.steps.length-1&&run.options)setCharge({id:run.id,amount:cost(run.options)})
    }).catch(()=>{
      if(!signal.aborted)patchLast({state:'error',error:'模拟生成失败，请重试或调整创作计划。'})
    })
    return ()=>abort.abort()
  },[run])

  function start(replace=false,options?:Draft) {
    if(replace)options=run?.options
    const text=(replace?value:options?.prompt??goal).trim()
    if(!text) {notify('请先描述你的创作需求');return}
    if(active(run)&&!replace){
      patchLast({state:'paused'})
      setValue(text)
      setPanel('replace')
      return
    }
    if(!options && !controller.selected){
      notify(controller.warning)
      return
    }
    const position=text.match(/第([一二三四五六1-6])张?分镜/)
    const index=position?Number(position[1])||'零一二三四五六'.indexOf(position[1]):0
    const frame=index?assets.filter(a=>a.title.startsWith('分镜 0'+index)).at(-1):undefined
    const last=assets.filter(a=>a.image&&!a.clip).at(-1)
    const source=options?(replace?run?.ref:options.reference?{id:uid(),image:options.reference,title:'参考图',x:0,y:0}:undefined):
      ref||frame||(replace?run?.ref:undefined)||(/这张|上一张|修改|编辑|调成|黑白|改成|替换|转为视频/.test(text)?last:undefined)
    if(!source&&/编辑|换背景|改成黑白|修改图片/.test(text)) {notify('请先添加参考图，或选择画布中的图片');return}
    const next={...plan(text,source,approval,options),retryDemo}
    // 只在新建 Agent 轮次时保存选择，确认、继续和重试均使用原记录。
    if(!options && controller.selected) next.controller={...controller.selected}
    const name=ideas.find(idea=>idea[2]===text)?.[0]||text.slice(0,16)
    const base=!canvas&&!replace&&!source&&run?blank():project
    setProject({...base,name:base.name==='未命名项目'?name:base.name,
      runs:[...base.runs.map(r=>active(r)?{...r,state:'stopped' as const}:r),next]})
    if(!options){setGoal(canvas?'':text);setRef(canvas?undefined:source)}
    setCollapsed(false);close()
    if(!canvas)scrollToPlan()
  }
  function change(state:Run['state']){
    if(!run)return
    patchLast({state,error:undefined,steps:run.state==='error'?run.steps.map((s,i)=>i===run.cursor?{...s,retry:true}:s):run.steps})
  }
  function edit(){
    if(!run)return
    if(run.state==='running')change('paused')
    setValue(run.goal);setPanel('replace')
  }
  function openProject(p:Project) {
    setProject({...p,runs:p.runs.map(r=>r.state==='running'?{...r,state:'paused'}:r)})
    setRef(canvas?undefined:p.runs.at(-1)?.ref);setPick('');setGoal(canvas?'':p.runs.at(-1)?.goal||'');setCollapsed(false);close()
    if(!canvas&&p.runs.length)scrollToPlan()
    else if(!canvas&&p.assets.length)showBoard()
    else window.scrollTo(0,0)
  }
  function changeAssets(next:Asset[]){setProject(p=>({...p,assets:next}))}
  function add(item:Partial<Asset>&{title:string}){
    const asset=place(assets,item)
    changeAssets([...assets,asset]);setPick(asset.id);showBoard();close()
  }
  async function attach(file:File,asReference=false){
    if(!file)return
    try {
      const image=await upload(file)
      const title=file.name.slice(0,24)
      if(asReference)setRef({id:uid(),image,title,x:0,y:0})
      else {
        const id=uid()
        setProject(p=>({...p,assets:[...p.assets,place(p.assets,{title,image,id})]}))
        setPick(id);showBoard();close()
      }
    }catch(e){notify(e instanceof Error&&e.name==='Error'?e.message:'图片无法读取')}
  }
  function reference(asset:Asset,prompt='') {
    setRef(asset);setGoal(prompt);setCollapsed(false);setPick('');close()
    if(!canvas)window.scrollTo({top:0,behavior:'smooth'})
  }
  function note(asset?:Asset){setSelected(asset);setValue(asset?.text||'');setPanel('note')}
  function preview(asset:Asset){setSelected(asset);setPanel('preview')}
  const library=[...examples.map((e):Asset=>({id:e.id,title:e.title,image:e.cover,clip:e.clip,x:0,y:0})), ...history.flatMap(p=>p.assets)]
  const rail=[['history','历史项目',History],['library','素材库',FolderClosed],['inspire','灵感模板',GalleryVerticalEnd],['settings','创作设置',Settings2],['help','使用帮助',CircleHelp]] as const
  return <>
    <div className="mira-home" hidden={canvas}>
      <App agent={{controller,goal,reference:ref?.image,visible:!canvas,
        update:patch=>{
          if(patch.prompt!==undefined)setGoal(patch.prompt)
          if('reference' in patch)setRef(patch.reference?{image:patch.reference,id:uid(),x:0,y:0,title:'参考图'}:undefined)
        },
        submit:d=>start(false,d),busy:active(run),state:run?.state,approval,setApproval,board:showBoard,charge,
        history:()=>setPanel('history'),settings:()=>setPanel('settings'),help:()=>setPanel('help'),
        progress:run&&<Process key={run.id} run={run} assets={assets} change={change} edit={edit} trace={()=>setPanel('trace')}
          preview={preview} board={showBoard} dismiss={()=>openProject(blank())}/>
      }}/>
    </div>
    <div className={'studio '+(canvas?'':'home-active ')+(collapsed?'collapsed':'')}>
    <header className="topbar" hidden={!canvas}>
      <button className="plain" title="返回创作台" onClick={()=>{setCanvas(false);if(run){setGoal(run.goal);setRef(run.ref);scrollToPlan()}}}><ArrowLeft/></button>
      <div className="brand"><img src="/mira.svg" alt=""/>Mira</div>
      <i/>
      <button className="project" title="重命名项目" onClick={()=>{setValue(project.name);setPanel('rename')}}>
        <span className="truncate">{project.name}</span><ChevronDown/>
      </button>
      <span className="saved"><CloudCheck/>{saved}</span>
      <button className="log ml-auto" onClick={()=>setPanel('trace')} title="执行记录"><Activity/><span>执行记录</span>{run?.state==='running'&&<b/>}</button>
      <button className="purple export" onClick={()=>setPanel('export')} title="导出"><Download/><span>导出</span></button>
      <button className="avatar" title="创作设置" onClick={()=>setPanel('settings')}><img src="/art/portrait.png" alt="创作者"/></button>
    </header>
    <main className="workspace" hidden={!canvas} style={width?{'--chat':width+'px'} as React.CSSProperties:undefined}>
      <nav className="rail">
        <button className="create" title="新建项目" onClick={()=>{openProject(blank());notify('已打开新项目')}}><Plus/></button>
        {rail.map(([name,label,Icon])=><button key={name} title={label} className={name==='settings'?'mt-auto':''} onClick={()=>setPanel(name)}><Icon/></button>)}
      </nav>
      <Conversation controller={controller} runs={runs} refAsset={ref} removeRef={()=>setRef(undefined)} goal={goal} setGoal={setGoal} send={()=>start()}
        edit={edit} attach={file=>attach(file,true)} change={change} close={()=>setCollapsed(true)} details={()=>setPanel('trace')}
        approval={approval} setApproval={setApproval} showBoard={showBoard}/>
      <div className="splitter" onPointerDown={e=>{
        e.currentTarget.setPointerCapture(e.pointerId)
      }} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setWidth(Math.max(340,Math.min(560,e.clientX-64)))}}/>
      <section className="canvas-wrap">
        {collapsed&&<button className="reopen" title="展开对话" onClick={()=>setCollapsed(false)}><PanelLeftOpen/></button>}
        <Board key={project.id} assets={assets} change={changeAssets} select={setPick} pick={pick} focus={focus}
          upload={()=>input.current?.click()} drop={file=>attach(file)} preview={preview} reference={a=>reference(a)}
          note={note} library={()=>setPanel('layers')} visible={collapsed}/>
      </section>
      <button className="mobile-switch" onClick={()=>setCollapsed(!collapsed)}>{collapsed?<Sparkles/>:<Layers/>}{collapsed?'对话':'画布'}{!collapsed&&!!assets.length?' · '+assets.length:''}</button>
      <input hidden type="file" accept="image/jpeg,image/png,image/webp" ref={input} onChange={e=>{if(e.target.files?.[0])attach(e.target.files[0]);e.target.value=''}}/>
    </main>
    {panel&&<dialog ref={dialog} className={'modal '+panel} onCancel={close} onClick={e=>{if(e.target===dialog.current)close()}}>
      <div className="modal-body">
        <div className="modal-header"><h2>{panels[panel]}</h2><button className="plain" title="关闭" onClick={close}><X/></button></div>
        {panel==='history'&&<>
          <button className="soft" onClick={()=>openProject(blank())}><Plus/>新建项目</button>
          {!history.length&&<p className="blank">开始创作后，项目会自动保存在这里。</p>}
          {history.map(p=><div className="list-row" key={p.id}>
            <button onClick={()=>openProject(p)}>{p.assets[0]?.image?<img src={p.assets[0].image} alt=""/>:<FolderClosed/>}
              <span>{p.name}<small>{p.assets.length} 件作品 · {new Date(p.updated).toLocaleString('zh-CN')}</small></span>
            </button>
            <button title="删除项目" className="plain" onClick={()=>{setRemove(p);setPanel('remove')}}><Trash2/></button>
          </div>)}
        </>}
        {panel==='remove'&&toRemove&&<><p>确定删除「{toRemove.name}」及其所有画布作品吗？</p><button className="purple mt-4" onClick={async()=>{
          await save(toRemove,true)
          if(toRemove.id===project.id)openProject(blank())
          setPanel('history')
        }}>确认删除</button></>}
        {panel==='library'&&<>
          <button className="soft" onClick={()=>input.current?.click()}><Upload/>上传到画布</button>
          <div className="thumbs">{library.map(a=><button key={a.id} onClick={()=>add({title:a.title,image:a.image,clip:a.clip,text:a.text})}>
            {a.image?<img src={a.image} alt=""/>:<PencilLine/>}<span>{a.title} <Plus/></span>
          </button>)}</div>
        </>}
        {panel==='inspire'&&<div className="thumbs">{ideas.map(([name,,prompt,key])=><button key={name} onClick={()=>{setGoal(prompt);setCollapsed(false);close()}}>
          <img src={'/art/'+key+'.png'} alt=""/><span>{name}<ArrowUpRight/></span>
        </button>)}</div>}
        {panel==='trace'&&<Trace runs={runs}/>}
        {(panel==='layers'||panel==='export')&&<>
          {!assets.length&&<div className="blank">画布中还没有作品。<button className="link" onClick={()=>setPanel('library')}>打开素材库</button></div>}
          {assets.map(a=><div className="list-row" key={a.id}>
            <button onClick={()=>{if(panel==='export')exportItem(a);else {setPick(a.id);showBoard();close()}}}>
              {a.image?<img src={a.image} alt=""/>:<PencilLine/>}{a.title}
            </button>
            {panel==='export'?<button className="plain" title="下载" onClick={()=>exportItem(a)}><Download/></button>:<button className="plain" title="查看" onClick={()=>preview(a)}><Picture/></button>}
          </div>)}
        </>}
        {panel==='preview'&&selected&&<>
          {selected.clip?<video controls autoPlay playsInline muted loop src={selected.clip}/>:selected.image?<img src={selected.image} alt={selected.title}/>:<p>{selected.text}</p>}
          <div className="flex flex-wrap gap-2 mt-5">
            {selected.image&&!selected.clip&&<>
              <button className="soft" onClick={()=>reference(selected,'把这张图片调整为复古暖色调')}><MessageSquarePlus/>继续编辑</button>
              <button className="soft" onClick={()=>reference(selected,'用这张参考图生成 5 秒视频')}><Clapperboard/>生成视频</button>
            </>}
            <button className="purple" onClick={()=>exportItem(selected)}><Download/>下载</button>
          </div>
        </>}
        {(panel==='note'||panel==='rename'||panel==='replace')&&<form onSubmit={e=>{
          e.preventDefault()
          if(!value.trim())return
          if(panel==='replace'){start(true);return}
          if(panel==='rename')setProject({...project,name:value.trim()})
          else if(selected)changeAssets(assets.map(a=>a.id===selected.id?{...a,text:value}:a))
          else add({title:'文字便签',text:value})
          close()
        }}>
          {panel==='replace'&&!run?.options&&!controller.selected&&<p role="alert">{controller.warning}</p>}
          {panel==='replace'&&<p>当前计划已暂停。确认后保留已有作品，按新需求重新规划。</p>}
          {panel==='rename'?<input autoFocus maxLength={40} aria-label="项目名称" value={value} onChange={e=>setValue(e.target.value)}/>:
          <textarea autoFocus maxLength={1600} aria-label={panels[panel]} value={value} placeholder="输入文字…" onChange={e=>setValue(e.target.value)}/>}
          <button className="purple" disabled={!value.trim()}><Check/>{panel==='replace'?'重新规划':'保存'}</button>
        </form>}
        {panel==='help'&&<div className="help-copy">
          <h3>从一个需求开始</h3><p>点击「香水品牌广告」填入示例，改写需求后点「开始创作」。将「自动执行」切换为「先确认计划」可以在执行前检查每个任务。</p>
          <h3>对话和画布</h3><p>拖动画布或素材，用滚轮缩放。选中图片后点「引用到对话」继续创作，点右下角的适应画布按钮查看所有作品。</p>
          <h3>原型演示</h3><p>任务由本地关键词匹配。图片来自预设素材和滤镜，视频模拟镜头运动。执行记录为演示数据，没有调用真实模型。项目仅保存在当前浏览器。</p>
        </div>}
        {panel==='settings'&&<div className="help-copy">
          <h3>执行模式</h3>
          {['自动执行任务','先确认计划'].map((s,i)=><button key={s} className="setting" onClick={()=>setApproval(!!i)}>{s}{!!i===approval&&<Check/>}</button>)}
          <h3>演示选项</h3>
          <button className="setting" aria-pressed={retryDemo} onClick={()=>setRetryDemo(!retryDemo)}>模拟工具超时并自动重试<span>{retryDemo?'已开启':'已关闭'}</span></button>
          <p>开启后，下一轮的首个创作任务将模拟一次超时，随后自动重试。</p>
          <h3>模型与数据</h3><p>本地原型 · Mock 模型<br/>作品与项目记录保存在当前浏览器。</p>
          <button className="link" onClick={()=>setPanel('help')}>查看使用帮助 →</button>
        </div>}
      </div>
    </dialog>}
    {notice&&<div className="toast" role="status">{notice}</div>}
    </div></>
}
