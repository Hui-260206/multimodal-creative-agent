import {useEffect,useRef,useState} from 'react'
import {ArrowUp, Plus, ArrowUpRight, ChevronDown, Circle, Check, LoaderCircle, Pause, Play, X, Sparkles, PanelLeftClose, RotateCw, ListChecks, Square, PencilLine, WandSparkles, ChevronRight} from 'lucide-react'
import {active, ideas, status, type Asset, type Run} from './demo'

export function RunInfo({run,change,edit,details,showBoard}:{run:Run,change:(state:Run['state'])=>void,edit:()=>void,details:()=>void,showBoard:()=>void}) {
  const {cursor,state,steps}=run
  const [fold,setFold]=useState(false)
  const [opened,setOpened]=useState(-1)
  const count=steps.filter(s=>!!s.result).length
  return <div className="turn">
    <div className="user-bubble">{run.ref&&<span>引用 · {run.ref.title}</span>}{run.goal}</div>
    <div className="who"><Sparkles fill="currentColor"/>Mira</div>
    <p>{steps[0].reason}</p>
    <div className="plan">
      <button className="plan-top" onClick={()=>setFold(!fold)}><ListChecks/>创作计划<span>{cursor} / {steps.length}</span>{fold?<ChevronRight/>:<ChevronDown/>}</button>
      {!fold&&steps.map((s,i)=><div key={i}>
        <button className={'step '+(i===cursor&&active(run)?'current':'')} onClick={()=>setOpened(i===opened?-1:i)}>
          {i<cursor?<Check className="pass"/>:i===cursor&&state==='running'?<LoaderCircle className="animate-spin"/>:<Circle/>}
          {s.title}{s.retry&&<small className="text-amber-600">{i===cursor?'超时重试中':'已重试'}</small>}
          <ChevronDown className={opened===i?'rotate-180':''}/>
        </button>
        {opened===i&&<div className="why"><strong>{s.actor}</strong> · {s.tool}<p>{s.reason}</p>
          {i<cursor&&<span>{s.result?'已生成素材 '+s.result.slice(0,6):'已完成'} · {s.duration/1000}s</span>}
        </div>}
      </div>)}
      <div className="plan-bottom"><span>{status[state]}</span><button onClick={details}>执行详情<ChevronRight/></button></div>
    </div>
    {run.error&&<p className="text-red-500">{run.error}</p>}
    {active(run)&&<div className="run-buttons">
      {state==='running'?<button className="soft" onClick={()=>change('paused')}><Pause/>暂停</button>:
      <button className="purple" onClick={()=>change('running')}><Play/>{state==='approval'?'确认执行':state==='error'?'重试':'继续'}</button>}
      <button className="soft" onClick={edit}><PencilLine/>修改计划</button>
      <button className="soft" onClick={()=>change('stopped')}><Square/>停止</button>
    </div>}
    {state==='done'&&<p>已完成 {count} 件作品。<button className="link" onClick={showBoard}>在画布查看 →</button></p>}
    {state==='stopped'&&<p>本轮已停止，已完成的素材仍在画布中。</p>}
  </div>
}

export function Trace({runs}:{runs:Run[]}) {
  return <div className="trace">
    <p>原型演示 · 调用记录、Token 与费用均为模拟值</p>
    {!runs.length&&<p className="blank">发送创作需求后，可以在这里查看每一步。</p>}
    {runs.slice().reverse().map(r=><section key={r.id}>
      <h3>{r.goal}</h3>
      <p>{status[r.state]} · {(r.steps.slice(0,r.cursor).reduce((sum,s)=>sum+s.duration,0)/1000).toFixed(1)} 秒 · {r.cursor*128} Tokens · ¥{(r.cursor*.03).toFixed(2)}</p>
      {r.steps.map((s,i)=><details key={i} open={i===r.cursor}>
        <summary>{s.title}<span>{i<r.cursor?'完成':i===r.cursor?status[r.state]:'未执行'}</span></summary>
        <div>{s.actor} · {s.duration/1000} 秒 · {s.retry?'重试 1 次':'首次调用'}</div>
        <p>{s.reason}</p>
        {s.retry&&r.retryDemo&&<p>模拟首次调用超时，保留已完成步骤并重试当前工具。</p>}
        <pre>{JSON.stringify({tool:s.tool,input:{goal:r.goal,reference:r.ref?.id,assets:s.inputs},output:i<r.cursor?s.result||'ok':null},null,2)}</pre>
      </details>)}
    </section>)}
  </div>
}

type Props={
  runs:Run[],refAsset?:Asset,removeRef:()=>void,send:()=>void,change:(state:Run['state'])=>void,
  goal:string,setGoal:(goal:string)=>void,attach:(file:File)=>void,close:()=>void,details:()=>void,
  approval:boolean,setApproval:(value:boolean)=>void,showBoard:()=>void,edit:()=>void
}
export function Conversation(p:Props) {
  const [page,setPage]=useState(0)
  const [menu,setMenu]=useState(false)
  const file=useRef<HTMLInputElement>(null)
  const input=useRef<HTMLTextAreaElement>(null)
  const thread=useRef<HTMLDivElement>(null)
  const run=p.runs.at(-1)
  useEffect(()=>{
    const el=thread.current!
    el.scrollTop=el.scrollHeight
  },[p.runs.length,run?.state])
  useEffect(()=>{if(p.refAsset) input.current?.focus()},[p.refAsset])
  const busy=active(run)
  return <aside className="conversation">
    <div className="agent-heading">
      <div className="star"><Sparkles fill="currentColor"/></div>
      Mira Agent
      <button className="plain ml-auto" title="收起对话" onClick={p.close}><PanelLeftClose/></button>
    </div>
    <div ref={thread} className="thread">
      {p.runs.length===0?<div className="welcome">
        <h2>今天想创作什么？</h2>
        <p>告诉我你的想法，我会帮你规划步骤、生成素材，并把作品整理到画布上。</p>
        <div className="ideas-heading">灵感示例<button onClick={()=>setPage(1-page)}><RotateCw/>换一批</button></div>
        <div className="ideas">
          {ideas.slice(page*3,page*3+3).map(([title,subtitle,prompt,key],i)=>
            <button className={'idea idea-'+(page*3+i)} key={title} onClick={()=>{p.setGoal(prompt);input.current?.focus()}}>
              {page===1&&<img src={'/art/'+key+'.png'} alt=""/>}
              <b>{title}<ArrowUpRight/></b>
              <span>{subtitle}</span>
            </button>)}
        </div>
      </div>:
        p.runs.map(r=><RunInfo key={r.id} run={r} change={p.change} details={p.details} edit={p.edit} showBoard={p.showBoard}/>)}
    </div>
    <div className="input-wrap">
      <div className="input-box">
        {p.refAsset&&<div className="attachment"><img src={p.refAsset.image} alt=""/>{p.refAsset.title}<button onClick={p.removeRef} aria-label="移除引用"><X/></button></div>}
        <textarea aria-label="创作需求" ref={input} maxLength={1600}
          placeholder={busy?'输入新需求以调整当前计划…':'描述你的创作需求，或上传参考图…'}
          value={p.goal} onChange={e=>p.setGoal(e.target.value)}
          onKeyDown={e=>{if(!e.nativeEvent.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();p.send()}}}
          onPaste={e=>{if(e.clipboardData.files.length){e.preventDefault();p.attach(e.clipboardData.files[0])}}}/>
        <div className="input-row">
          <input hidden type="file" ref={file} accept="image/png,image/jpeg,image/webp" onChange={e=>{if(e.target.files?.[0])p.attach(e.target.files[0]);e.target.value=''}}/>
          <button className="add" title="添加参考图" onClick={()=>file.current?.click()}><Plus/></button>
          <div className="mode" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu(false)}}>
            <button onClick={()=>setMenu(!menu)}><WandSparkles/>{p.approval?'先确认计划':'自动模式'}<ChevronDown/></button>
            {menu&&<div className="mode-menu">
              {['自动模式','先确认计划'].map((s,i)=><button key={s} onClick={()=>{p.setApproval(!!i);setMenu(false)}}>{s}{!!i===p.approval&&<Check/>}</button>)}
            </div>}
          </div>
          <button title="发送" className="send" onClick={p.send}><ArrowUp/></button>
        </div>
      </div>
    </div>
  </aside>
}
