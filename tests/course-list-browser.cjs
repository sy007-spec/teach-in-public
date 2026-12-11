const fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 process.env.ADMIN_PASSWORD='course-list-test-password';
 const {createApp}=await import('../src/server.mjs');
 const {testMaterial}=await import('./fixtures/markdown.mjs');
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'course-list-'));
 const app=createApp({runtime,seedMaterial:testMaterial(),origin:'http://127.0.0.1:3198',scheduler:false});
 await new Promise(r=>app.server.listen(3198,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+app.server.address().port+'/admin');
  await page.locator('#password').fill(process.env.ADMIN_PASSWORD);await page.locator('#adminLogin button').click();await page.locator('[data-admin=courses]').waitFor({state:'attached'});await page.locator('.admin-nav-group').filter({has:page.locator('[data-admin=courses]')}).locator('[data-admin-group]').click();
  await page.evaluate(async()=>{const s=await fetch('/api/session').then(r=>r.json());const r=await fetch('/api/admin/courses',{method:'POST',headers:{'content-type':'application/json','x-csrf-token':s.csrf},body:JSON.stringify({id:'second-course',title:{zh:'第二门课程',en:'Second <img src=x> course'},code:'test-second'})});if(!r.ok)throw Error(await r.text());});
  app.store.run('UPDATE courses SET enabled=0 WHERE id=?','second-course');
  await page.locator('[data-admin=courses]').click();
  await page.locator('[data-course-open="second-course"]').waitFor();
  assert.equal(await page.locator('[data-course-open]').count(),2);
  assert.match(await page.locator('[data-course-open="second-course"] .course-tile-code').innerText(),/test-second/);
  assert.match(await page.locator('[data-course-open="pamm"] .course-tile-code').innerText(),/Historical code/);
  assert.equal(await page.locator('.course-tile img').count(),0);
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  assert(await page.locator('[data-course-copy="pamm"]').isDisabled());
  await page.locator('[data-course-copy="second-course"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-course-copy="second-course"]')?.nextElementSibling.textContent.includes('copied'));
  assert.equal((await page.evaluate(()=>navigator.clipboard.readText())).replace(/\r\n/g,'\n'),'中文名称：第二门课程\nEnglish name: Second <img src=x> course\n课程口令 / Course code: test-second');
  assert.equal(await page.locator('[data-course-open="pamm"]').getAttribute('aria-pressed'),'true');
  await page.evaluate(()=>{window.originalClipboardWrite=navigator.clipboard.writeText.bind(navigator.clipboard);navigator.clipboard.writeText=async()=>{throw Error('blocked')}});
  await page.locator('[data-course-copy="second-course"]').click();
  const fallback=page.locator('.course-entry').filter({has:page.locator('[data-course-copy="second-course"]')}).locator('textarea');await fallback.waitFor({state:'visible'});assert.match(await fallback.inputValue(),/test-second/);assert.equal(await fallback.evaluate(el=>el.selectionEnd-el.selectionStart),(await fallback.inputValue()).length);
  await page.evaluate(()=>navigator.clipboard.writeText=window.originalClipboardWrite);

  assert.match(await page.locator('[data-course-open="second-course"]').innerText(),/Disabled/);
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:900});
   await page.locator('#courseSearch').fill('第二');assert.equal(await page.locator('.course-tile:visible').count(),1);
   await page.locator('[data-course-open="second-course"]').focus();await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.querySelector('[data-course-open="second-course"]')?.getAttribute('aria-pressed')==='true');
   assert(await page.locator('#uploadMarkdown').isVisible());
   assert.equal(await page.locator('#toggleCourse').innerText(),'Enable course');
   await page.locator('#changeCode').click();
   const nextCode='test-'+width+'-'+('x'.repeat(70))+'<img>';
   await page.locator('#newCode').fill(nextCode);await page.locator('#codeForm button').click();
   await page.waitForFunction(code=>document.querySelector('[data-course-open="second-course"] .course-tile-code')?.textContent.includes(code),nextCode);
   assert.equal(await page.locator('.course-tile-code img').count(),0);
   await page.locator('#courseSearch').fill('no-match');assert(await page.locator('#courseSearchEmpty').isVisible());
   await page.locator('#courseSearch').fill('');assert.equal(await page.locator('.course-tile:visible').count(),2);
   assert(await page.evaluate(()=>document.querySelector('.course-overview').getBoundingClientRect().right<=innerWidth));
   await page.locator('[data-course-open="pamm"]').click();await page.waitForFunction(()=>document.querySelector('[data-course-open="pamm"]')?.getAttribute('aria-pressed')==='true');
  }
  app.store.run('UPDATE courses SET enabled=1 WHERE id=?','second-course');
  await page.locator('#switchCourse').click();
  await page.locator('[data-switch-course="second-course"]').waitFor();
  assert.equal(await page.locator('[data-switch-course]').count(),2);
  assert(await page.locator('#switchCourseCode').isVisible());
  assert.equal(await page.locator('.switch-course-grid img').count(),0);
  await page.locator('[data-switch-course="second-course"]').click();
  await page.waitForFunction(()=>document.querySelector('.notice-stack')?.textContent.includes('published'));
  assert.equal(await page.locator('[data-switch-course="second-course"]').isDisabled(),false);
  await page.locator('[data-switch-course="pamm"]').click();
  await page.waitForURL(url=>url.pathname==='/');await page.locator('#pageContent').waitFor();
  assert.deepEqual(errors,[]);console.log('Course overview passed: multiple courses, search, disabled/empty editing, keyboard selection, safe titles, desktop/mobile');
 }finally{await browser.close();await app.close();fs.rmSync(runtime,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
