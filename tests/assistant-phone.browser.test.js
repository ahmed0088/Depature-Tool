'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const read = f => fs.readFileSync(f, 'utf8');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  try {
    for (const [width, height] of [[390,844], [320,640], [844,390], [1280,900]]) {
      const page = await browser.newPage({viewport:{width,height}, isMobile: width < 900, hasTouch: width < 900, reducedMotion:'reduce', serviceWorkers:'block'});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('https://hotelops.test/**', route => route.request().url().endsWith('/fixture') ? route.fulfill({contentType:'text/html',body:`<!doctype html><html data-theme="opera" data-skin="violet-desk" data-dark="0" style="--sat:0px"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><body><div id="appWrapper"><nav><div id="nav-home" class="nav-item" data-panel="home">Home<b>5</b> <span>☆</span></div></nav><main class="main"><section class="panel active" id="panel-home">Demo Hotel</section></main><span id="fbLabel" hidden>Live (synthetic)</span><button id="mobMoreBtn" aria-expanded="false">More</button></div></body></html>`}) : route.fulfill({contentType:'text/javascript',body:"/* ibis-ops-shell-v822 */"}));
      await page.route('**/*', route => route.request().url().startsWith('https://hotelops.test/') ? route.fallback() : route.abort());
      await page.goto('https://hotelops.test/fixture');
      const sheets = [...read('index.html').matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)"\s*\/?\s*>/g)].map(m=>m[1]);
      for (const f of sheets) await page.addStyleTag({content:read(f)});
      await page.evaluate(() => {
        window.APP_VERSION = 'v822'; window.currentProfile = {role:'owner', active:true};
        window.escapeHtml = s => String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        window.hoPanelAllowed = () => true; window.hoPref = k => k === 'brainMode' ? 'normal' : true;
        window.homeRender = () => { window.rebuilds = (window.rebuilds || 0) + 1; };
      });
      for (const f of ['brand.js','brain.js','brain-live.js','brain-online.js']) await page.addScriptTag({content:read(f)});
      await page.evaluate(() => {
        brSuggestions = () => [{icon:'🌍',text:'Review incomplete arrivals',go:'arrivals',why:'Check the demo import first.',tone:'warn'}];
        blThoughts = Array.from({length:5}, (_,i)=>({id:`demo:${i}`,type:'arrivals',tone:'warn',icon:'🌍',text:['13 arrivals without nationality','2 late check-outs to review','Check the arrivals import','Review the night checklist','Shift handover ready to review'][i],why:'Synthetic example. Open the relevant page before making changes.',acts:[['View steps', ()=>{}]]}));
        brOpenFull();
        // Use app markup with only synthetic text and no network-backed asks.
        document.querySelector('#brSheet .br-head > div').insertAdjacentHTML('beforeend','<label class="bl-auto"><input type="checkbox" checked> Autopilot</label>');
        document.getElementById('brAnswers').innerHTML = Array.from({length:8},(_,i)=>`<div class="br-you">${i===0?'Where do I start the shift?':i===7?'What should I check before handover?':`Can you show me the next step? (${i+1})`}</div><div class="br-card bo-card"><div class="br-kind">Your assistant</div><div class="br-body bo-ans">${i===7?'Start with the open arrivals and departures, then check the handover notes.':'Start on the Arrivals page and confirm the report is up to date.'}<ul><li>Check the items marked for review.</li><li>Open Shift Tasks for the handover.</li></ul></div></div>`).join('');
        _boAskBrain = async q => ({mine:true,html:`<p>${q.startsWith('Sum')?'Synthetic shift summary.':'Synthetic chat reply.'}</p>`});
      });
      const scroll = page.locator('#brSheet .br-scroll'), input = page.locator('#brQ'), chat = page.getByRole('button',{name:'Chat',exact:true});
      const context = page.getByRole('button',{name:'Page context',exact:true});
      const titled = async () => await page.evaluate(() => {
        const area = document.querySelector('#brSheet .br-scroll'), rect = area.getBoundingClientRect(), field = document.getElementById('brQ'), f = field.getBoundingClientRect(), send = document.querySelector('.br-send').getBoundingClientRect();
        return {height:rect.height, real:area.scrollHeight-area.clientHeight, top:f.top, bottom:f.bottom, sendBottom:send.bottom, viewport:visualViewport.height, fieldHit:document.elementFromPoint(f.x+f.width/2,f.y+f.height/2)===field};
      });
      if (process.env.SHOW_BASELINE) {
        await page.evaluate(()=>{document.querySelector('#brPro details').open=true;document.getElementById('brProBrief').innerHTML='<div class="br-card">'+('<p>Long synthetic summary and next actions.</p>'.repeat(38))+'</div>';});
        const base = await titled(); assert(base.height < 55 && base.bottom > height, JSON.stringify(base)); console.log('BASELINE', JSON.stringify(base)); break;
      }
      const before = await titled();
      assert(before.height>=85 && before.real>400 && before.bottom<=before.viewport && before.sendBottom<=before.viewport && before.fieldHit, JSON.stringify({width,height,before}));
      assert.equal(await page.locator('.br-chat #blNow, .br-chat .br-next, .br-composer #brProBrief').count(),0);
      if (width === 390) {
        const cdp = await page.context().newCDPSession(page);
        const box = await scroll.boundingBox();
        const x = Math.round(box.x+box.width/2), y = Math.round(box.y+box.height*0.8);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
        for (let d=25;d<=225;d+=25) { await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-d}]}); await page.waitForTimeout(16); }
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await page.waitForFunction(()=>document.querySelector('.br-scroll').scrollTop>100);
        assert(await input.isVisible());
      }
      await scroll.evaluate(e=>{e.scrollTop=e.scrollHeight;});
      const atBottom = await scroll.evaluate(e=>e.scrollTop);
      assert(atBottom > 400);
      assert(await page.locator('#brAnswers > :last-child').evaluate(e=>e.getBoundingClientRect().bottom<=document.querySelector('.br-scroll').getBoundingClientRect().bottom));
      if (process.env.PREVIEW && width===390) await page.screenshot({animations:'disabled',path:'/downloads/hotelops-assistant-chat.png'});
      await context.click();
      assert.equal(await page.locator('#brCurrentContext').innerText(),'Home');
      assert.equal(await page.locator('#blNow .bl-now').count(),5);
      assert(await page.getByText('On this page',{exact:true}).isVisible());
      assert(await input.isHidden());
      if (process.env.PREVIEW && width===390) await page.screenshot({animations:'disabled',path:'/downloads/hotelops-assistant-page-context.png'});
      await page.getByText("What I'd do next",{exact:true}).click();
      await page.getByRole('button',{name:'Sum up my shift'}).last().click();
      await page.waitForFunction(()=>document.querySelector('#brProBrief').textContent.includes('Synthetic shift summary.'));
      assert.equal(await page.locator('#brAnswers > *').count(),16);
      await page.getByRole('button',{name:'Draft a fix report'}).click();
      await page.locator('#brPreviewStep').selectOption('review'); await page.locator('#brPreviewIssue').selectOption('layout');
      await page.getByRole('button',{name:'Preview report'}).click();
      assert.match(await page.locator('#brFixPreview').innerText(),/^Page: Home/);
      await chat.click();
      assert(Math.abs(await scroll.evaluate(e=>e.scrollTop)-atBottom)<4,'restore the conversation scroll position');
      await input.fill('Synthetic draft that must survive switching views');
      if (width===390) {
        await page.setViewportSize({width,height:430});
        await page.waitForFunction(()=>document.getElementById('brSheet').classList.contains('br-short'));
        const short = await titled(); assert(short.height>120 && short.bottom<=short.viewport && short.fieldHit,JSON.stringify(short));
        await page.setViewportSize({width,height});
      }
      await page.getByRole('button',{name:/Exit full chat/}).click();
      assert.equal(await input.inputValue(),'Synthetic draft that must survive switching views');
      assert.equal(await page.locator('#brSheet.br-full').count(),0);
      await page.getByRole('button',{name:/Full chat/}).click();
      await page.getByRole('button',{name:'Close Assistant'}).click();
      const emit = () => {
        const fire = (msg, filename, lineno) => window.dispatchEvent(new ErrorEvent('error',{message:msg,filename,lineno}));
        const drawer = document.getElementById('mobMoreBtn'); drawer.setAttribute('aria-expanded','true');
        for(let i=0;i<9;i++) fire('The object can not be found here.', 'https://hotelops.test/storage-example.js', 14);
        fire('The object can not be found here.', 'https://hotelops.test/layout-example.js', 8);
        drawer.setAttribute('aria-expanded','false');
        window.hoNotify={dayOffOn:true};fire('Synthetic disabled service','https://hotelops.test/notify-example.js', 3); window.hoNotify.dayOffOn=false;
        window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection',{promise:Promise.resolve(),reason:{message:'Synthetic formatter failed',stack:'test@https://hotelops.test/format-example.js:34:1'}}));
        fire('Synthetic formatter failed', 'https://hotelops.test/render-example.js', 21);
        fire('Synthetic formatter failed', 'https://hotelops.test/render-example.js', 21);
        fire('ResizeObserver loop limit exceeded', 'https://hotelops.test/example.js', 20);
      };
      await page.evaluate(emit);
      assert.equal(await page.evaluate(()=>window.rebuilds),undefined);
      assert.equal(await page.locator('#blBubble').count(),1);
      const notice = await page.locator('#blBubble').innerText();
      assert.match(notice,/HotelOps hit an error/); assert.doesNotMatch(notice,/Home5|keeps failing/);
      await page.getByRole('button',{name:'View error details'}).click();
      await page.waitForFunction(()=>document.getElementById('brHealth').textContent.includes('9 occurrences'));
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.br-sheet')).opacity==='1');
      assert.match(await page.locator('#brHealth').innerText(),/5 error groups/);
      assert.match(await page.locator('#brHealth').innerText(),/9 occurrences · storage-example\.js:14/);
      assert.match(await page.locator('#brHealth').innerText(),/format-example\.js:34/);
      if (process.env.PREVIEW && width===390) await page.screenshot({animations:'disabled',path:'/downloads/hotelops-assistant-health.png'});
      await page.getByRole('button',{name:'Draft a fix report'}).click();
      assert.equal(await page.locator('#brPreviewIssue').inputValue(),'error');
      assert.deepEqual(errors,[]);
      console.log(`${width}x${height}: ${before.height}px thread; separate context, reachable composer, grouped diagnostics`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
