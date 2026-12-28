import {useState} from 'react'
import {Activity,Check,ChevronDown,ChevronRight,Circle,Clapperboard,FileText,ImageIcon,Layers,LoaderCircle,Pause,PencilLine,Play,Sparkles,Square,X} from 'lucide-react'
import {active,status,type Asset,type Run} from './demo'

type Props = {
  run: Run
  assets: Asset[]
  change: (state:Run['state'])=>void
  edit: ()=>void
  trace: ()=>void
  preview:(asset:Asset)=>void
  board:()=>void
  dismiss:()=>void
}

export default function Process({run,assets,change,edit,trace,preview,board,dismiss}:Props){
  const [open,setOpen]=useState(-1)
  const {steps,cursor,state}=run
  const busy=active(run)
  const outputs=steps.filter(s=>s.kind!=='plan'&&s.kind!=='review')
  const ready=outputs.filter(s=>s.result&&assets.some(a=>a.id===s.result)).length
  const running=state==='running'
  return <section className="process" aria-label="Agent 创作过程">
    <div className="proc-heading">
      <span className="proc-logo"><Sparkles size={18} fill="currentColor"/></span>
      <h2>Mira Agent</h2>
      <span className={'proc-state '+state} aria-live="polite">{status[state]} · {cursor}/{steps.length}</span>
      <button className="subtle ml-auto" onClick={trace}><Activity size={16}/>执行记录</button>
      {!busy&&<button className="icon" title="收起本轮结果" onClick={dismiss}><X size={17}/></button>}
    </div>
    <p className="summary">{state==='done'?'已完成本轮创作，点击作品可以预览、下载或继续编辑。':steps[0].reason}</p>
    <div className="proc-body">
      <div>
        <h3>创作计划</h3>
        <div className="task-tree">
          {steps.map((s,i)=><div key={i} className={i<cursor?'passed':i===cursor&&busy?'selected-step':''}>
            <button aria-expanded={open===i} onClick={()=>setOpen(i===open?-1:i)}>
              <span>{i<cursor?<Check size={12} strokeWidth={3}/>:i===cursor&&running?<LoaderCircle size={17} className="animate-spin"/>:<Circle size={12}/>}</span>
              {s.title}
              {s.retry&&<small className="text-amber-600">{i===cursor?'超时重试中':'已重试'}</small>}
              <ChevronDown size={14} className={open===i?'rotate-180':''}/>
            </button>
            {open===i&&<div className="proc-step-info">
              <b>{s.actor}</b><p>{s.reason}</p><code>{s.tool}{i<cursor?' · '+s.duration/1000+'s':''}</code>
            </div>}
          </div>)}
        </div>
        {run.error&&<p className="text-red-500">{run.error}</p>}
        {busy&&<div className="controls">
          <button className={running?'secondary':'primary'} onClick={()=>change(running?'paused':'running')}>
            {running?<Pause size={14}/>:<Play size={14}/>}
            {running?'暂停':state==='approval'?'确认执行':state==='error'?'重试':'继续'}
          </button>
          <button className="secondary" onClick={edit}><PencilLine size={14}/>修改计划</button>
          <button className="subtle" onClick={()=>change('stopped')}><Square size={13}/>停止</button>
        </div>}
      </div>
      <div>
        <div className="proc-outputs"><h3>创作成果 <small>{ready} / {outputs.length}</small></h3>
          <button className="subtle" onClick={board}><Layers size={15}/>打开画布<ChevronRight size={14}/></button>
        </div>
        <div className={'outputs '+(outputs.length<3?'few':'')}>
          {outputs.map((s,i)=>{
            const item=assets.find(a=>a.id===s.result)
            const current=running&&steps[cursor]===s
            const Icon=s.kind==='video'?Clapperboard:s.kind==='text'?FileText:ImageIcon
            return <button className={current?'working':''} key={i} disabled={!item} onClick={()=>item&&preview(item)}>
              <span>
                {item?.image?<img src={item.image} alt=""/>:item?.text?<em>{item.text}</em>:current?<LoaderCircle size={20} className="animate-spin"/>:<Icon size={22}/>}
                {item?.clip&&<i><Play size={16} fill="white"/></i>}
              </span>
              <b>{s.title.replace(/^(生成|编辑|设计|合成|撰写|编写)/,'').trim()}{current?' · 生成中':s.result&&!item?' · 已移除':''}</b>
            </button>
          })}
        </div>
      </div>
    </div>
  </section>
}
