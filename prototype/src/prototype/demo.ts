import {examples, matchExample, type Draft} from '../data'
import type {Controller} from './controller'
import {record,generate} from '../media'

export const ideas = [
  ['香水品牌广告','产品海报 · 分镜 · 视频','为 Morning 香水设计一套清新自然的广告，包含一张产品海报、三张分镜图和一段 5 秒宣传视频。','perfume'],
  ['雪山旅行短片','分镜设计 · 视频生成','制作一段 10 秒雪山旅行短片，先设计三张电影感分镜，从雪峰全景慢慢推近。','mountain'],
  ['萌宠 IP 设计','角色设定 · 多风格创作','设计一只戴紫色耳机的毛绒兔子，写出角色设定，并生成三张不同风格的形象图。','bunny'],
  ['时尚杂志封面','视觉策划 · 海报设计','做两张橙色的人像时尚海报，配上一句杂志封面文案。','portrait'],
  ['霓虹城市影像','分镜设计 · 雨夜短片','用东京雨夜霓虹街景做两张分镜和一段 5 秒短片。','rain'],
  ['云端幻想系列','插画设计 · 宣传文案','设计三张山丘上漂浮粉色云朵的梦幻插画，并配上宣传文案。','cloud'],
]
export type Asset = {
  id:string, title:string, image?:string, clip?:string, text?:string, x:number, y:number
}
export type Step = {
  title:string, actor:string, tool:string, reason:string, kind:'plan'|'text'|'image'|'edit'|'video'|'review',
  duration:number, result?:string, variant?:number, retry?:boolean, inputs?:string[]
}
export type Run = {
  options?: Draft
  controller?: Controller
  id:string, goal:string, ref?:Asset, source:string, steps:Step[], cursor:number,
  state:'running'|'paused'|'done'|'stopped'|'approval'|'error', seconds:number, error?:string, retryDemo?:boolean
}
export type Project = {
  id:string, name:string, updated:number, assets:Asset[], runs:Run[]
}
export const uid = () => crypto.randomUUID()
export const blank = ():Project => ({id:uid(),name:'未命名项目', updated:Date.now(), assets:[], runs:[]})
export const status = {running:'执行中',paused:'已暂停',stopped:'已停止',done:'已完成',approval:'等待确认',error:'需要重试'}
export const active = (run?:Run) => !!run && run.state !== 'done' && run.state !== 'stopped'

function quantity(goal:string, target:string, fallback:number) {
  const match = goal.match(new RegExp('([0-9]+|[一二两三四五六])\\s*(?:张|幅|个|组|帧|款)?[^，。和、与0-9一二两三四五六]{0,8}?(?:'+target+')'))
  if (!match) return fallback
  const number = Number(match[1]) || '零一二三四五六'.indexOf(match[1].replace('两','二'))
  return Math.min(6, Math.max(1,number))
}

// Prototype only. The selected nouns determine which steps appear in the timeline.
export function plan(goal:string, ref?:Asset, approval=false, options?:Draft):Run {
  const selected = ideas.find(idea => idea[2] === goal)
  const video = /视频|短片|影片|动画|video/i.test(goal) && !/(不要|去掉|取消|无需).{0,3}(视频|短片)/.test(goal)
  const source = selected?.[3] || (/香水|morning/i.test(goal)?'perfume':matchExample(goal, video?'video':'image').id)
  const seconds = /10\s*[s秒]|十秒/i.test(goal) ? 10 : 5
  const edit = !!ref?.image && /改|编辑|换|调|黑白|复古|提亮|滤镜|修/.test(goal)
  const board = /分镜/.test(goal) && !/不要分镜/.test(goal) && !(edit && /第.张?分镜/.test(goal))
  const poster = /海报|封面/.test(goal)
  const copy = /文案|脚本|策划|设定|方案/.test(goal)
  const still = poster || edit || /图片|插画|形象图|照片|生图|画像/.test(goal.replace(/分镜图片?|这张图片|参考图片/g,'')) || !(video||board||copy)
  const steps:Step[] = []
  function add(kind:Step['kind'],title:string,actor:string,tool:string,reason:string,duration:number,variant=0) {
    steps.push({kind,title,actor,tool,reason,duration,variant})
  }
  if(options) {
    const {mode,ratio,count,duration,style,model}=options
    const target=mode==='video'?duration+' 秒短片':count+' 张图片'
    add('plan','分析需求与规划任务','主控 Agent','plan_tasks',
      (ref?'以参考图为基础，':'')+'使用 '+model+' 制作 '+target+'，按'+(ratio==='原比例'?'原比例': ' '+ratio+' 画幅')+'输出，最后检查结果。',1050)
    if(mode==='video')add('video','合成 '+duration+' 秒短片','视频 Agent','video_generate','将参考画面转成短片，模拟镜头推进。',duration*1000)
    else for(let i=0;i<count;i++)add(mode,(mode==='edit'?'编辑参考图':'生成主题图')+(count>1?' '+(i+1):''),'图片 Agent',mode==='edit'?'image_edit':'image_generate',
        (mode==='edit'?'保留原始素材，创建独立版本。':'根据提示词匹配画面。')+'使用'+style+'，调整构图和色调。',2900,i)
    add('review','检查并交付作品','质检 Agent','review_assets','核对素材数量和画面比例。',900)
    return {id:uid(),goal,ref,source,steps,cursor:0,state:approval?'approval':'running',seconds:duration,options:{...options,reference:undefined}}
  }
  add('plan','分析需求与规划任务','主控 Agent','plan_tasks',
    (ref ? '使用「'+ref.title+'」作为参考。' : '提取主题、风格与交付数量。') +
    (video && (still || board) ? '先制作静态素材，再引用画面生成短片。' : '按需求分配创作任务，最后核对交付物。'),1050)
  if (copy) add('text', /设定/.test(goal)?'编写角色设定':'撰写创意文案','策划 Agent','write_copy','将主题和语气整理成可引用的文字素材。',1250)
  if (still) {
    const count = edit ? 1 : quantity(goal,poster?'海报|封面':'图片|照片|插画|形象图|图|张',1)
    for(let i=0;i<count;i++) add(edit?'edit':'image',(edit?'编辑参考图':poster?'设计产品海报':'生成主题图')+(count>1?' '+(i+1):''),
      '图片 Agent',edit?'image_edit':'image_generate',edit?'保留原始素材，新建一个调色版本。':'确定主体与视觉风格，生成独立的画面素材。',1450,i)
  }
  if (board) {
    const count = quantity(goal,'分镜',3)
    for(let i=0;i<count;i++) add('image','分镜 '+String(i+1).padStart(2,'0')+' · '+['全景','中景','特写','细节','近景','收尾'][i],
      '图片 Agent','image_generate','沿用主视觉，通过景别和构图变化保持镜头连贯。',1350,i+1)
  }
  if(video) add('video','合成 '+seconds+' 秒短片','视频 Agent','video_generate',
    board?'依次引用已生成的分镜，模拟镜头推进。':'以参考画面为首帧，模拟缓慢推进的镜头。',seconds*1000)
  add('review','检查并交付作品','质检 Agent','review_assets','核对画布中本轮新增的素材数量与类型。',950)
  if(edit&&!video){
    steps[0].reason='我会保留原图，用「'+ref!.title+'」创建新的调色版本，方便你对照。'
  }else if(board&&video){
    const n=steps.filter(s=>s.title.startsWith('分镜')).length
    steps[0].reason=(source==='perfume'?'我会用晨光和绿植统一香水广告的色调。':'我会先确定画面风格。')+'接着按景别制作 '+n+' 张分镜，再按顺序合成 '+seconds+' 秒短片。'
  }
  return {id:uid(),goal,ref,source,steps,cursor:0,state:approval?'approval':'running',seconds}
}

export function place(assets:Asset[], data:Partial<Asset> & {title:string}):Asset {
  let slot = 0
  while(assets.some(asset => Math.abs(asset.x-(slot%3)*300)<280 && Math.abs(asset.y-Math.floor(slot/3)*225)<205)) slot++
  return {id:uid(), x:(slot%3)*300, y:Math.floor(slot/3)*225,...data}
}
async function crop(src:string, variant:number, prompt:string) {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = Math.round(900 / Math.min(3,Math.max(.6,image.width/image.height)))
  const ctx = canvas.getContext('2d')!
  ctx.filter = /黑白/.test(prompt) ? 'grayscale(1)' : /复古|暖色/.test(prompt) ? 'sepia(.55)' :
    /提亮|明亮/.test(prompt) ? 'brightness(1.18)' : /冷色/.test(prompt) ? 'hue-rotate(20deg)' :
    ['contrast(1.08) saturate(1.16)','none','contrast(1.12)','brightness(1.06)','sepia(.22)','saturate(.76)','contrast(.87)'][variant]
  const scale = Math.max(canvas.width/image.width,canvas.height/image.height) * (1+Math.max(0,variant-1)*.18)
  const w=image.width*scale, h=image.height*scale
  ctx.drawImage(image,(canvas.width-w)*.5,(canvas.height-h)*.5,w,h)
  return canvas.toDataURL('image/jpeg',.91)
}
export function videoInputs(run:Run,assets:Asset[]) {
  const made=run.steps.map(s=>assets.find(a=>a.id===s.result)).filter((a):a is Asset=>!!a?.image&&!a.clip)
  const shots=made.filter(a=>a.title.includes('分镜'))
  return shots.length?shots:made
}

export async function simulate(run:Run, assets:Asset[], signal:AbortSignal) {
  const step=run.steps[run.cursor]
  const src=run.ref?.image || examples.find(item=>item.id===run.source)!.cover
  const title = step.title.replace(/^(生成|设计|合成|撰写|编写)/,'').trim()
  if(run.options&&step.kind!=='plan'&&step.kind!=='review'){
    const [work]=await generate({...run.options,prompt:run.goal,count:1,reference:run.ref?.image},signal,step.variant)
    return place(assets,{title,image:work.cover,clip:work.clip})
  }
  if(step.kind==='video') {
    const frames=videoInputs(run,assets).map(a=>a.image!)
    const image=frames[0]||src
    const clip=await record(image,run.seconds,run.source==='rain',signal,frames.slice(1))
    return place(assets,{title,image,clip})
  }
  await new Promise<void>(resolve=>{
    const timer=window.setTimeout(resolve,step.duration)
    signal.addEventListener('abort',()=>{clearTimeout(timer);resolve()},{once:true})
  })
  signal.throwIfAborted()
  if(step.kind==='text') {
    const text=run.source==='bunny'?'小兔米拉用耳机收集每一座城市的声音。柔软白绒毛搭配香芋紫，圆润轮廓，性格好奇又慢热。':
      run.source==='perfume'?'Morning · 把森林的第一缕晨光，留在手腕。':run.source==='portrait'?'橙色引力\n让光停留在你的轮廓。':'风吹过的地方，故事刚刚开始。'
    return place(assets,{title,text})
  }
  if(step.kind==='image'||step.kind==='edit') {
    const demo=run.source==='perfume' && !run.ref && (step.title.includes('海报')||step.title.includes('分镜')) && (step.variant||0)<4
    const image=demo?'/art/morning-'+step.variant+'.png':await crop(src,step.variant||0,run.goal)
    return place(assets,{title,image})
  }
}

const database=new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open('mira-prototype',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('projects',{keyPath:'id'})
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
})
export async function projects() {
  const db=await database
  return new Promise<Project[]>((resolve,reject)=>{
    const query=db.transaction('projects').objectStore('projects').getAll()
    query.onsuccess=()=>resolve(query.result.sort((a,b)=>b.updated-a.updated))
    query.onerror=()=>reject(query.error)
  })
}
export async function save(project:Project,remove=false) {
  const db=await database
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('projects','readwrite')
    const store=tx.objectStore('projects')
    if(remove) store.delete(project.id)
    else store.put(project)
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
  })
}
