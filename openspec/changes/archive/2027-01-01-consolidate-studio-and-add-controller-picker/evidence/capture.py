"""在相同站点复现基线。仅在隔离的 Playwright 上下文中操作虚构数据。"""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
# 从 OpenSpec 项目配置定位仓库，兼容活动变更和归档的目录深度。
REPO = next(parent for parent in ROOT.parents if (parent / 'openspec/config.yaml').is_file())
ART = REPO / 'prototype/public/art'
URL = 'http://127.0.0.1:4192/'
VIEWS = [(1440,900),(1366,768),(768,1024),(761,900),(760,900),(390,844),(360,800)]
STATE = ROOT / 'before/sample.json'
SETUP = """async () => {
  const put = (name,store,data) => new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1)
    req.onupgradeneeded=()=>req.result.createObjectStore(store,{keyPath:'id'})
    req.onsuccess=()=>{
      const tx=req.result.transaction(store,'readwrite')
      tx.objectStore(store).put(data)
      tx.oncomplete=()=>{req.result.close();resolve()}
      tx.onabort=()=>reject(tx.error)
    }
  })
  await put('mira','history',{id:'old',title:'旧样本',cover:'/art/cloud.png',mode:'image',model:'Mira Image 3.0',
    ratio:'3:2',style:'默认风格',count:1,duration:5,time:Date.now(),prompt:'测试云朵'})
  const steps=[
    {kind:'plan',actor:'主控 Agent',reason:'生成一张海报和配套文案。',title:'分析需求与规划任务',duration:500,tool:'plan_tasks'},
    {kind:'image',actor:'设计',reason:'展示云朵',title:'生成海报',duration:500,tool:'image',result:'cloud-art'},
    {kind:'text',actor:'文案',reason:'搭配文案',title:'撰写文案',duration:2500,tool:'copy'}]
  const run={id:'r0',goal:'云朵海报和文案',source:'cloud',state:'paused',cursor:2,seconds:5,steps}
  await put('mira-prototype','projects',{id:'p0',name:'云朵试样',updated:Date.now(),runs:[run],
    assets:[{id:'cloud-art',title:'海报',image:'/art/cloud.png',x:80,y:60}]})
  localStorage.setItem('likes','["cloud"]')
  localStorage.setItem('balance','1230')
}"""
READ = """async () => {
 const read=(name,store)=>new Promise((resolve,reject)=>{
   const req=indexedDB.open(name)
   req.onsuccess=()=>{
     const q=req.result.transaction(store).objectStore(store).getAll()
     q.onsuccess=()=>{req.result.close();resolve(q.result)}
     q.onerror=()=>reject(q.error)
   }
 })
 return {old:await read('mira','history'),projects:await read('mira-prototype','projects'),
    likes:localStorage.likes,balance:localStorage.balance}
}"""

def new_page(browser,url=URL,sample=False):
    ctx=browser.new_context(locale='zh-CN',timezone_id='Asia/Shanghai',device_scale_factor=1,
        viewport={'width':1440,'height':900},storage_state=STATE if sample else None)
    page=ctx.new_page()
    page.set_default_timeout(5500)
    page.clock.set_fixed_time('2027-01-01T08:00:00Z')
    page.goto(url)
    page.locator('.composer').wait_for()
    return page

def reopen(page):
    page.locator('.mira-home nav').get_by_text('历史记录').click()
    page.locator('dialog .list-row button').first.click()
    page.locator('.proc-state.paused').wait_for()

def align(page):
    # 先等待原型的平滑滚动结束，固定输入框在基线中的位置。
    page.wait_for_timeout(600)
    page.locator('.composer').evaluate('e=>scrollBy({top:e.getBoundingClientRect().top-24,behavior:"instant"})')

def save(page,path):
    page.mouse.move(0,0)
    page.evaluate('async()=>{await document.fonts.ready; await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))}')
    page.wait_for_timeout(750 if '-05-' in path.name else 300)
    page.screenshot(path=path,animations='disabled',caret='hide')
    print(path.name,flush=True)

def capture(browser,phase):
    before=phase=='before'
    out=ROOT/phase
    if before and not STATE.exists():
        p=new_page(browser)
        p.evaluate(SETUP)
        p.context.storage_state(path=STATE,indexed_db=True)
        p.context.close()
    p=new_page(browser,sample=True)
    loc=p.locator
    def click(s): loc(s).first.click()
    for w,h in ([] if 'states' in sys.argv else VIEWS):
        def shot(name): save(p,out/f'{w}x{h}-{name}.png')
        p.set_viewport_size(dict(width=w,height=h))
        p.reload()
        loc('.composer').wait_for()
        shot('03-home')
        if w in [1440,390,360] and not before:
            click('.mira-home [title="主控模型"]')
            shot('09-menu')
            p.keyboard.press('Escape')
        if w>=1366:
            for i,name in enumerate(['image','edit','video'],1):
                loc('.tabs button').nth(i).click()
                if i==2:
                    loc('.composer input[type=file]').set_input_files(ART/'cloud.png')
                    loc('.uploader img').wait_for()
                shot('05-'+name)
            click('.tabs button')
            for selector,name in [('.help','help'),('.home-settings','settings'),('nav :nth-child(2):is(a,button)','history')]:
                click('.mira-home '+selector)
                loc('dialog[open]').wait_for()
                shot('03-'+name)
                p.keyboard.press('Escape')
        if w in [1440,1366,390,360]:
            click('[aria-label="预览云端漫游"]')
            shot('04-detail')
            p.keyboard.press('Escape')
            p.evaluate('scrollTo({top:0,behavior:"instant"})')
        click('.canvas-link')
        shot('08-board')
        if w<=760:
            click('.mobile-switch')
            shot('08-chat')
        if not before and w in [1440,390,360]:
            click('.conversation [title="主控模型"]')
            shot('09-chat-menu')
            p.keyboard.press('Escape')
    p.context.close()
    for w,h in VIEWS[:2]:
        p=new_page(browser,sample=True)
        p.set_viewport_size(dict(width=w,height=h))
        def shot(name): save(p,out/f'{w}x{h}-{name}.png')
        reopen(p)
        align(p)
        shot('15-paused')
        p.locator('.proc-heading .subtle').click()
        shot('15-trace')
        p.keyboard.press('Escape')
        snap=p.evaluate(READ)
        assert snap['old'][0]['id']=='old' and snap['projects'][0]['assets'][0]['x']==80
        assert snap['likes']=='["cloud"]' and snap['balance']=='1230'
        (out/'storage.json').write_text(json.dumps(snap,ensure_ascii=False,indent=2),encoding='utf8')
        p.locator('.controls button').first.click()
        shot('12-running')
        p.locator('.proc-state.done').wait_for()
        shot('12-done')
        p.reload()
        p.locator('.composer [title="执行模式"]').click()
        p.locator('.options button').last.click()
        p.locator('.composer textarea').fill('咖啡海报和文案')
        p.locator('.generate').click()
        p.locator('.proc-state.approval').wait_for()
        shot('11-approval')
        p.context.close()
        state=json.loads(STATE.read_text(encoding='utf8'))
        db=next(d for d in state['origins'][0]['indexedDB'] if d['name']=='mira-prototype')
        db['stores'][0]['records'][0]['value']['runs'][0].update(state='error',error='模拟生成失败，请重试或调整创作计划。')
        ctx=browser.new_context(storage_state=state,viewport=dict(width=w,height=h),locale='zh-CN')
        p=ctx.new_page()
        loc=p.locator
        p.clock.set_fixed_time('2027-01-01T08:00:00Z')
        p.set_default_timeout(6000)
        p.goto(URL)
        loc('.mira-home nav').get_by_text('历史记录').click()
        click('dialog .list-row button')
        loc('.proc-state.error').wait_for()
        align(p)
        shot('12-error')
        ctx.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        capture(browser,sys.argv[1])
        browser.close()
