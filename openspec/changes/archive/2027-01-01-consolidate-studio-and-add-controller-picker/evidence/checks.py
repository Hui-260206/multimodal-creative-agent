"""从 evidence/ 启动。使用临时浏览器上下文，禁止非本机 HTTP 请求。"""
from capture import ART, ROOT, URL, READ, STATE, VIEWS, reopen, save
from playwright.sync_api import sync_playwright, expect
import sys
import json
import re
from urllib.parse import urlsplit

SITE = 'http://127.0.0.1:5192/' if 'dev' in sys.argv else URL
MODEL = '[title="主控模型"]'
HOME = '.composer '
CHAT = '.conversation '
KEY = 'mira.controller.demo'
failures = []
external = []

def page(sample=False, init=None, empty=False):
    data=json.loads(STATE.read_text()) if sample else None
    if data:
        data['origins'][0]['origin']=SITE.rstrip('/')
    ctx=browser.new_context(locale='zh-CN',viewport=dict(width=1440,height=900),storage_state=data)
    def route(r):
        if urlsplit(r.request.url).hostname!='127.0.0.1':
            external.append(r.request.url.split('?')[0])
            r.abort()
        else:
            r.continue_()
    ctx.route(re.compile('^https?://'),route)
    if init:
        ctx.add_init_script(init)
    if empty:
        # 仅在开发服务的测试响应中置空演示目录，其余代码和浏览器存储保持真实。
        def empty_catalog(r):
            original=r.fetch()
            data,n=re.subn(r'const controllers = \[.*?\];', 'const controllers = [];',original.text(),count=1,flags=re.S)
            assert n==1
            r.fulfill(response=original,body=data)
        ctx.route('**/src/prototype/controller.ts*',empty_catalog)
    p=ctx.new_page()
    p.set_default_timeout(4000)
    p.on('pageerror', lambda error: failures.append(str(error)))
    p.goto(SITE)
    p.locator('.composer').wait_for()
    return p

def tab(p,i):
    p.locator('.tabs button').nth(i).click()

def choose(p,area,label):
    p.locator(area+MODEL).click()
    p.locator(area).get_by_role('button',name=label,exact=True).last.click()

def start(p,msg='设计咖啡海报和文案'):
    p.locator('.composer textarea').fill(msg)
    p.locator('.generate').click()

def history(p):
    p.locator('.mira-home nav').get_by_text('历史记录').click()
    p.locator('dialog.history').wait_for()

def routes():
    p=page(True)
    for suffix in ['?classic','#history','?classic#history','?from=demo&classic#history','?from=classic','']:
        p.goto(SITE+suffix)
        p.locator('header').first.wait_for()
        assert p.locator('.tabs button:visible').count()==4, '旧地址未显示四模式 '+suffix
        if 'from=' in suffix:
            assert 'from=' in p.url
        assert not p.locator('.process').count()
    p.evaluate("location.hash='history'")
    p.evaluate("location.hash='studio'")
    p.go_back()
    expect(p.locator('.composer')).to_be_visible()
    p.go_forward()
    history(p)
    assert not p.locator('dialog a').count()
    assert '旧样本' not in p.locator('dialog').inner_text()
    p.keyboard.press('Escape')
    p.locator('.canvas-link').click()
    p.locator('[title="历史项目"]').click()
    expect(p.locator('dialog .list-row')).to_have_count(1)
    assert not p.locator('dialog a').count()
    p.keyboard.press('Escape')
    p.locator('[title="返回创作台"]').click()
    reopen(p)
    p.reload()
    reopen(p)
    p.wait_for_timeout(150)
    snapshot=p.evaluate(READ)
    expected=json.loads((ROOT/'before/storage.json').read_text(encoding='utf8'))
    for s in [snapshot,expected]:
        del s['projects'][0]['updated']
    assert snapshot==expected
    print('AC-02-01/02  6 个地址、前进后退、两处历史、重开与两库对照通过')

def trace(p):
    p.locator('.proc-heading .subtle').click()
    p.locator('dialog.trace section').first.wait_for()
    for summary in p.locator('dialog.trace section').first.locator('details:not([open]) summary').all()[::-1]:
        summary.click()
    text=p.locator('dialog.trace section').all_inner_texts()
    p.keyboard.press('Escape')
    return text

def wait_save(p):
    p.wait_for_timeout(180)
    return records(p)

def approval():
    p=page()
    p.locator('[title="执行模式"]:visible').first.click()
    p.locator('.options button').last.click()
    start(p)
    p.locator('.proc-state.approval').wait_for()
    assert '演示 A' in trace(p)[0], '待确认轮次未记录 A'
    choose(p,HOME,'演示 B')
    saved=wait_save(p)[0]
    assert not saved['assets']
    p.locator('.controls button').first.click()
    p.locator('.proc-state.done').wait_for(timeout=14000)
    assert '演示 A' in trace(p)[0]
    after=wait_save(p)[0]
    assert after['runs'][0]['id']==saved['runs'][0]['id'] and len(after['assets'])==2
    expect(p.locator(HOME+MODEL)).to_have_text('演示 B')
    print('AC-02-11 确认前 0 件，确认后 2 件，原轮保持 A')

def legacy():
    p=page(True)
    reopen(p)
    assert '未记录' in trace(p)[0], '历史模型没有缺省说明'
    p.locator('.controls button').first.click()
    p.locator('.proc-state.done').wait_for()
    old=wait_save(p)[0]
    assert old['runs'][0]['model'] is None and len(old['assets'])==2
    print('AC-02-15 无主控字段的既有项目可继续且未回填')

def invalid():
    p=page(init="localStorage.setItem('mira.controller.demo','retired')")
    start(p)
    assert not p.locator('.process').count(),'失效选择仍创建了任务'
    expect(p.locator('.toast')).to_contain_text('主控模型')
    tab(p,1)
    start(p,'云')
    p.locator('.proc-state.done').wait_for(timeout=15000)
    assert 'Mira Image' in trace(p)[0] and '主控模型' not in trace(p)[0]
    tab(p,0)
    choose(p,HOME,'演示 B')
    start(p)
    p.locator('.proc-state.running').wait_for()
    assert '演示 B' in trace(p)[0]
    print('AC-02-14 失效偏好阻止提交、单项独立、重选恢复')

def unavailable():
    p=page(True,init="localStorage.setItem('mira.controller.demo','retired')")
    reopen(p)
    prior=wait_save(p)
    p.locator('.controls button').nth(1).click()
    p.locator('dialog .purple').click()
    expect(p.locator('dialog [role=alert]')).to_contain_text('主控模型')
    assert prior==wait_save(p)
    p.keyboard.press('Escape')
    p.reload()
    p.locator('.canvas-link').click()
    p.locator('.input-box textarea').fill('新任务')
    p.locator('.send').click()
    expect(p.locator('.toast')).to_contain_text('主控模型')
    assert wait_save(p)==prior
    print('AC-02-14 重规划与画布失效选择均未新增或停止轮次')

def empty_list():
    p=page(empty=True)
    p.locator(HOME+MODEL).click()
    expect(p.locator('.options')).to_contain_text('暂无可用')
    p.keyboard.press('Escape')
    start(p)
    expect(p.locator('.toast')).to_contain_text('暂无可用')
    assert not wait_save(p)
    print('AC-02-14 开发服务空目录受控测试通过')

def blocked():
    p=page(init="""const write=Storage.prototype.setItem
    Storage.prototype.setItem=function(k,v){
      if(k==='mira.controller.demo') throw new DOMException('test','QuotaExceededError')
      return write.call(this,k,v)
    }""")
    choose(p,HOME,'演示 B')
    expect(p.locator('.toast')).to_contain_text('未保存')
    p.locator('.canvas-link').click()
    expect(p.locator(CHAT+MODEL)).to_have_text('演示 B')
    assert p.evaluate('localStorage.getItem("mira.controller.demo")') is None
    print('AC-02-16 偏好写入失败时提示，本页仍可切换')

def rounds():
    p=page()
    start(p,'三张云朵海报')
    p.locator('.outputs button:enabled').first.wait_for(timeout=9000)
    p.locator('.controls button').first.click()
    p.locator('.proc-state.paused').wait_for()
    choose(p,HOME,'演示 B')
    first=wait_save(p)[0]
    assert first['runs'][0]['model']=='演示 A'
    p.locator('.controls button').first.click()
    p.locator('.proc-state.running').wait_for()
    p.locator('.controls button').first.click()
    p.reload()
    reopen(p)
    assert '演示 A' in trace(p)[0]
    p.locator('.controls button').nth(1).click()
    p.keyboard.press('Escape')
    assert len(records(p)[0]['runs'])==1
    p.locator('.controls button').nth(1).click()
    p.locator('dialog textarea').fill('配一条宣传文案')
    p.locator('dialog .purple').click()
    p.locator('.proc-state.done').wait_for(timeout=16000)
    project=wait_save(p)[0]
    assert first['assets'][0] in project['assets']
    original,new=project['runs']
    assert original['id']==first['runs'][0]['id'] and original['state']=='stopped'
    assert new['id']!=original['id'] and new['model']=='演示 B'
    assert original['model']=='演示 A'
    start(p,'咖啡品牌广告')
    p.locator('.proc-state.running').wait_for()
    assert '演示 B' in trace(p)[0]
    assert len(wait_save(p))==2
    print('AC-02-12/13 暂停继续、重开、取消、重规划和独立任务通过',project['runs'])

def retry():
    p=page()
    start(p,'测试文案')
    p.locator('.controls button').first.click()
    initial=wait_save(p)[0]['runs'][0]
    assert initial.get('model')=='演示 A'
    choose(p,HOME,'演示 B')
    p.evaluate("""()=>new Promise(resolve=>{
      const q=indexedDB.open('mira-prototype')
      q.onsuccess=()=>{
        const tx=q.result.transaction('projects','readwrite'),s=tx.objectStore('projects')
        const req=s.getAll()
        req.onsuccess=()=>{
          const v=req.result[0];v.runs[0].state='error';v.runs[0].error='受控失败';s.put(v)
        }
        tx.oncomplete=()=>{q.result.close();resolve()}
      }
    })""")
    p.reload()
    history(p)
    p.locator('dialog .list-row button').first.click()
    p.locator('.proc-state.error').wait_for()
    p.locator('.controls button').first.click()
    p.locator('.proc-state.done').wait_for(timeout=15000)
    result=wait_save(p)[0]['runs'][0]
    assert result['id']==initial['id'] and result['model']=='演示 A'
    assert '重试 1 次' in trace(p)[0]
    print('AC-02-12 受控失败重试完成，轮次和模型不变',result)

def responsive():
    p=page()
    def bounds(selector):
        el=p.locator(selector)
        expect(el).to_be_visible()
        box=el.bounding_box()
        assert box['x']>=-0.1 and box['x']+box['width']<=w+0.1 and box['y']>=0 and box['y']+box['height']<=h, (w,selector,box)
        assert el.evaluate("""e=>{const r=e.getBoundingClientRect();
            return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}"""),(w,selector,'有遮挡')
        return box
    for w,h in VIEWS:
        p.set_viewport_size(dict(width=w,height=h))
        p.reload()
        p.locator('.composer').wait_for()
        bounds('.generate')
        p.locator(HOME+'[title="执行模式"]').click()
        p.locator('.options button').last.click()
        assert p.locator('.starters button').first.bounding_box()['height']<=38, (w,'首页示例换行')
        for area in [HOME,CHAT]:
            if area==CHAT:
                p.locator('.canvas-link').click()
                if w<=760:
                    p.locator('.mobile-switch').click()
                else:
                    splitter=p.locator('.splitter')
                    b=splitter.bounding_box()
                    old=p.locator(CHAT).bounding_box()['width']
                    p.mouse.move(b['x']+2,b['y']+50)
                    p.mouse.down()
                    p.mouse.move(b['x']+40,b['y']+50,steps=4)
                    p.mouse.up()
                    assert p.locator(CHAT).bounding_box()['width']!=old
                    p.locator('[title="收起对话"]').click()
                    p.locator('[title="展开对话"]').click()
            assert p.evaluate('document.documentElement.scrollWidth')<=w
            trigger=area+MODEL
            bounds(trigger)
            bounds('.generate' if area==HOME else '.send')
            if area==CHAT:
                assert p.locator('.input-row').evaluate('e=>e.scrollWidth<=e.clientWidth'),w
            p.locator(trigger).click()
            popup=area+('.options' if area==HOME else '.mode-menu')
            bounds(popup+' button:last-child')
            submit=bounds('.generate' if area==HOME else '.send')
            box=p.locator(popup).bounding_box()
            prompt=p.locator(area+'textarea').bounding_box()
            assert box['y']>=prompt['y']+prompt['height'] or box['y']+box['height']<=prompt['y'], (w,area,'菜单覆盖输入区')
            assert (box['y']+box['height']<=submit['y'] or box['y']>=submit['y']+submit['height']
                    or box['x']+box['width']<=submit['x']), (w,area,'菜单覆盖提交按钮')
            assert p.locator(popup+' button[aria-pressed=true]').count()==1
            p.locator(popup+' button:last-child').click()
            expect(p.locator(trigger)).to_have_text('演示 B')
            if area==CHAT and w<=760:
                p.locator('.mobile-switch').click()
                expect(p.locator('.canvas-wrap')).to_be_visible()
        if w<=390:
            p.locator('[title="返回创作台"]').click()
            p.locator('[aria-label="预览云端漫游"]').click()
            expect(p.locator('.detail img')).to_be_visible()
            p.keyboard.press('Escape')
        print('AC-02-08 视口',w,h,'可操作')

def menus():
    p=page()
    h=p.locator(HOME+MODEL)
    assert h.count()==1,'缺少主控选择'
    expect(h).to_have_text('演示 A')
    p.locator('.composer textarea').fill('测试草稿')
    choose(p,HOME,'演示 B')
    expect(h).to_have_text('演示 B')
    p.locator('.canvas-link').click()
    expect(p.locator(CHAT+MODEL)).to_have_text('演示 B')
    choose(p,CHAT,'演示 A')
    p.locator('[title="返回创作台"]').click()
    expect(h).to_have_text('演示 A')
    expect(p.locator('.composer textarea')).to_have_value('测试草稿')
    choose(p,HOME,'演示 B')
    p.reload()
    for area in [HOME,CHAT]:
        if area==CHAT:
            p.locator('.canvas-link').click()
        target=p.locator(area+MODEL)
        expect(target).to_have_text('演示 B')
        for action in ['escape','outside','blur','mode']:
            target.click()
            expect(target).to_have_attribute('aria-expanded','true')
            if action=='escape': p.keyboard.press('Escape')
            if action=='outside': p.mouse.click(0,0)
            if action=='blur': p.locator(area+'textarea').focus()
            if action=='mode': p.locator(area+'[title="执行模式"]').click()
            expect(target).to_have_attribute('aria-expanded','false')
            p.keyboard.press('Escape')
    assert not p.locator('.process').count()
    print('AC-02-09/10 双向同步、草稿、关闭与重开通过')

def gallery():
    p=page()
    p.context.grant_permissions(['clipboard-read','clipboard-write'])
    p.locator('.filters button').nth(2).click()
    assert p.locator('.tile').count()==p.locator('.tile .duration').count()>0
    p.locator('.filters button').first.click()
    first=p.locator('.tile-title').first
    name=first.inner_text()
    p.get_by_text('换一批',exact=True).first.click()
    assert first.inner_text()!=name
    p.reload()
    p.locator('.like').first.click()
    p.locator('.filters button').last.click()
    expect(p.locator('.tile')).to_have_count(1)
    for action,i in [('使用同款',1),('继续编辑',2),('转为视频',3)]:
        p.locator('[aria-label="预览云端漫游"]').click()
        expect(p.locator('.detail img')).to_have_attribute('src','/art/cloud.png')
        text=p.locator('.detail p').inner_text()
        p.locator('[title="复制提示词"]').click()
        expect(p.locator('.notice')).to_contain_text('已复制')
        assert p.evaluate('navigator.clipboard.readText()')==text
        p.locator('.detail').get_by_text(action,exact=True).click()
        expect(p.locator('.tabs button').nth(i)).to_have_attribute('aria-pressed','true')
        if i==1:
            expect(p.locator('.composer textarea')).to_have_value(text)
            expect(p.locator('[title="画面比例"]')).to_have_text('3:2')
        else:
            expect(p.locator('.uploader img')).to_have_attribute('src','/art/cloud.png')
    print('AC-02-04 筛选、收藏、换一批、复制、预览和复用通过')

def drafts():
    p=page()
    for i in (1,2,3):
        tab(p,i)
        assert not p.locator(HOME+MODEL).count()
        p.locator('.composer textarea').fill('草稿'+str(i))
        p.locator('[title="选择模型"]').click()
        p.locator('.options button').nth(1).click()
        p.locator('[title="画幅"],[title="画面比例"]').click()
        p.locator('.options').get_by_text('4:3',exact=True).click()
        if i==2:
            p.locator('.composer input[type=file]').set_input_files(ART/'cloud.png')
            p.locator('.uploader img').wait_for()
    tab(p,0)
    if p.locator(HOME+MODEL).count(): choose(p,HOME,'演示 B')
    for i,model in enumerate(['Mira Image 2.5','Mira Retouch','Mira Cinema'],1):
        tab(p,i)
        expect(p.locator('.composer textarea')).to_have_value('草稿'+str(i))
        expect(p.locator('[title="选择模型"]')).to_have_text(model)
        expect(p.locator('[title="画面比例"]')).to_have_text('4:3')
        assert p.locator('.uploader img').count()==int(i==2)
    assert not p.locator('.process').count()
    print('AC-02-05 三组模型、参数、引用与草稿独立')

def uploads():
    p=page()
    p.locator('.generate').click()
    expect(p.locator('.notice')).to_contain_text('创意')
    tab(p,2)
    start(p,'编辑')
    expect(p.locator('.notice')).to_contain_text('上传')
    files=p.locator('.composer input[type=file]')
    with p.expect_file_chooser() as chooser: p.locator('.uploader').click()
    chooser.value.set_files(ART/'cloud.png')
    for event in ['click','drop','paste']:
        if event!='click':
            p.evaluate("""async e=>{
              const dt=new DataTransfer()
              dt.items.add(new File([await (await fetch('/art/cloud.png')).blob()],'cloud.png',{type:'image/png'}))
              const opts={bubbles:true,cancelable:true}
              document.querySelector('.composer textarea').dispatchEvent(e==='paste'?
                new ClipboardEvent(e,{...opts,clipboardData:dt}):new DragEvent(e,{...opts,dataTransfer:dt}))
            }""",event)
        p.locator('.uploader img').wait_for()
        p.locator('.remove-image').click()
        expect(p.locator('.uploader img')).to_have_count(0)
    files.set_input_files(dict(name='bad.txt',mimeType='text/plain',buffer=b'bad'))
    expect(p.locator('.notice')).to_contain_text('JPG')
    files.set_input_files(dict(name='big.png',mimeType='image/png',buffer=bytes(15*1024*1024+1)))
    expect(p.locator('.notice')).to_contain_text('15 MB')
    assert not p.locator('.process').count() and p.evaluate('localStorage.balance') is None
    print('AC-02-07 点击、拖入、粘贴、移除和四种错误输入通过')

def records(p):
    return p.evaluate("""()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('mira-prototype')
      req.onsuccess=()=>{
        const q=req.result.transaction('projects').objectStore('projects').getAll()
        q.onsuccess=()=>{req.result.close();resolve(q.result.map(project=>({
          assets:project.assets.map(a=>a.id),runs:project.runs.map(r=>({
            id:r.id,state:r.state,mode:r.options?.mode,model:r.controller?.label
          }))
        })))}
        q.onerror=()=>reject(q.error)
      }
    })""")

def single():
    p=page()
    for i,balance in enumerate([1275,1270,1250],1):
        tab(p,i)
        if i==2:
            p.locator('.composer input[type=file]').set_input_files(ART/'cloud.png')
            p.locator('.uploader img').wait_for()
        start(p,'云朵')
        p.locator('.proc-state.running').wait_for()
        p.locator('.proc-state.done').wait_for(timeout=30000)
        p.wait_for_function('v=>Number(localStorage.balance)===v',arg=balance)
        expect(p.locator('.outputs button')).to_have_count(1)
        p.locator('.outputs button').click()
        p.locator('dialog.preview '+('video' if i==3 else 'img')).wait_for()
        if i==3:
            p.wait_for_function("document.querySelector('dialog video').currentTime>0")
        with p.expect_download() as down:
            p.locator('dialog.preview .purple').click()
        assert down.value.path().stat().st_size>1000
        p.keyboard.press('Escape')
        print('AC-02-06 单项',i,'预览下载通过，余额',balance)
    p.reload()
    history(p)
    saved=records(p)
    groups=sorted([[run['mode'] for run in project['runs']] for project in saved])
    print('刷新后各项目保存的轮次',groups)
    assert groups==[['image','edit'],['video']]
    assert all(len(project['assets'])==len(project['runs']) for project in saved)
    expect(p.locator('dialog .list-row')).to_have_count(2)
    p.keyboard.press('Escape')
    assert p.evaluate('localStorage.balance')=='1250'
    p.evaluate("localStorage.balance='0'")
    p.reload()
    tab(p,1)
    start(p,'云朵')
    p.get_by_text('重置模拟积分',exact=True).click()
    assert not p.locator('.process').count() and p.evaluate('localStorage.balance')=='1280'
    tab(p,0)
    start(p,'撰写文案')
    p.locator('.proc-state.done').wait_for(timeout=12000)
    assert p.evaluate('localStorage.balance')=='1280'
    print('AC-02-06 刷新、余额不足、重置及 Agent 免扣通过')

if __name__=='__main__':
    import traceback
    checks=[routes,menus,gallery,drafts,uploads,single,approval,legacy,invalid,rounds,retry,blocked,responsive,unavailable]
    if "dev" in sys.argv: checks.append(empty_list)
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        for test in checks:
            if not ('all' in sys.argv or test.__name__ in sys.argv): continue
            try:
                test()
            except Exception as exc:
                failures.append(test.__name__)
                traceback.print_exc(limit=2)
            finally:
                for ctx in browser.contexts: ctx.close()
        browser.close()
    assert not failures and not external,(failures,external)
    print('页面异常 0，站外 HTTP 请求 0')
