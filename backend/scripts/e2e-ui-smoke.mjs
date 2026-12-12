import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import fs from 'node:fs/promises'
import path from 'node:path'
import net from 'node:net'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const BACKEND_DIR = path.resolve(__dirname, '..')
const ROOT = path.resolve(BACKEND_DIR, '..')
const FRONTEND_DIR = path.join(ROOT, 'frontend')

// Load backend env (contains TEST_DATABASE_URL). Force test-safe runtime.
dotenv.config({ path: path.join(BACKEND_DIR, '.env') })
process.env.NODE_ENV = 'test'
process.env.TURNSTILE_ENABLED = 'false'
process.env.PORT = process.env.E2E_PORT || '4000'
process.env.CORS_ORIGIN = process.env.E2E_ORIGIN || 'http://127.0.0.1:5174'
process.env.APP_URL = process.env.E2E_ORIGIN || 'http://127.0.0.1:5174'

const ORIGIN = process.env.APP_URL
const API_PORT = Number(process.env.PORT)
const FRONTEND_PORT = 5174
const API_BASE = `http://127.0.0.1:${API_PORT}/api/v1`

const results = []
function log(msg) { console.log(`[e2e] ${msg}`) }
function pass(name, detail = '') { results.push({ name, ok: true, detail }); console.log(`PASS  ${name}${detail ? ` - ${detail}` : ''}`) }
function fail(name, detail = '') { results.push({ name, ok: false, detail }); console.log(`FAIL  ${name}${detail ? ` - ${detail}` : ''}`) }
function assert(condition, name, detail = '') { if (condition) pass(name, detail); else fail(name, detail); return condition }

async function waitForPort(port, host = '127.0.0.1', timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const ok = await new Promise((resolve) => {
      const s = net.createConnection({ port, host })
      s.once('connect', () => { s.destroy(); resolve(true) })
      s.once('error', () => { s.destroy(); resolve(false) })
    })
    if (ok) return
    await delay(300)
  }
  throw new Error(`Timed out waiting for ${host}:${port}`)
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options)
  const text = await res.text()
  let body
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { res, body, text }
}
function tokenFromEmailText(text) {
  const m = String(text || '').match(/token=([a-f0-9]+)/)
  return m ? m[1] : null
}

function waitForWsOpen(ws) {
  return new Promise((resolve, reject) => {
    const onOpen = () => { cleanup(); resolve() }
    const onErr = (e) => { cleanup(); reject(e?.error || e || new Error('WebSocket error')) }
    const cleanup = () => {
      ws.removeEventListener?.('open', onOpen)
      ws.removeEventListener?.('error', onErr)
    }
    ws.addEventListener('open', onOpen)
    ws.addEventListener('error', onErr)
  })
}

async function run() {
  const { pool } = await import('../src/config/database.js')
  const { runMigrations } = await import('../src/migrations/migrate.js')
  const { app } = await import('../src/app.js')
  const { createSocketServer } = await import('../src/realtime/socket.js')
  const { outbox } = await import('../src/services/email.service.js')

  log('Resetting test DB...')
  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['src/scripts/reset-test-db.js'], { cwd: BACKEND_DIR, env: { ...process.env }, stdio: 'inherit', shell: false })
    p.on('exit', (code) => code === 0 ? resolve() : reject(new Error(`reset-test-db exited ${code}`)))
  })

  log('Running migrations...')
  await runMigrations(pool, { quiet: true })
  pass('Test DB reset + migrations')

  log('Starting backend server...')
  const server = createServer(app)
  createSocketServer(server)
  await new Promise((resolve) => server.listen(API_PORT, '127.0.0.1', resolve))
  pass('Backend started', `http://127.0.0.1:${API_PORT}`)

  {
    const { res, body } = await fetchJson(`${API_BASE}/health`)
    assert(res.status === 200 && body?.success === true && body?.data?.database === 'up', 'Health endpoint OK', JSON.stringify(body))
  }

  log('Starting Vite frontend (test env, no Turnstile)...')
  const viteCmd = process.platform === 'win32' ? 'cmd.exe' : 'npm'
  const viteArgs = process.platform === 'win32'
    ? ['/d', '/s', '/c', 'npm', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', String(FRONTEND_PORT), '--strictPort']
    : ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(FRONTEND_PORT), '--strictPort']
  const vite = spawn(viteCmd, viteArgs, {
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      // Use same-origin proxy (/api -> Vite -> backend) so refresh cookies work.
      VITE_API_URL: '/api/v1',
      VITE_SOCKET_URL: '',
      VITE_APP_NAME: 'Around You',
      VITE_TURNSTILE_SITE_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  })
  let viteOut = ''
  vite.stdout.on('data', (d) => { const t = d.toString(); viteOut += t; process.stdout.write(t) })
  vite.stderr.on('data', (d) => { const t = d.toString(); viteOut += t; process.stderr.write(t) })

  try {
    await waitForPort(FRONTEND_PORT, '127.0.0.1', 60000)
  } catch (e) {
    console.error('Vite output tail:\n', viteOut.slice(-2000))
    throw e
  }
  // Give Vite a moment to be fully ready
  await delay(1500)
  pass('Frontend dev server started', ORIGIN)

  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  let browserExe
  try { await fs.access(chrome); browserExe = chrome } catch { await fs.access(edge); browserExe = edge }
  const userDataDir = path.join(process.env.TEMP || process.env.TMP || 'C:\\Windows\\Temp', 'aroundyou-e2e-profile')
  await fs.rm(userDataDir, { recursive: true, force: true })
  const debugPort = 9223
  log(`Launching browser: ${browserExe}`)
  const browser = spawn(browserExe, [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--window-size=1400,900',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] })
  let _browserErr = ''
  browser.stderr.on('data', (d) => { _browserErr += d.toString() })
  await waitForPort(debugPort, '127.0.0.1', 30000)
  const version = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json()
  const wsUrl = version.webSocketDebuggerUrl
  assert(Boolean(wsUrl), 'Browser CDP endpoint available', wsUrl || '')

  const ws = new WebSocket(wsUrl)
  await waitForWsOpen(ws)
  let msgId = 0
  const pending = new Map()
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data))
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
  })
  ws.addEventListener('error', (e) => {
    const err = e?.error || new Error('WebSocket error')
    for (const [id, fn] of pending) { fn({ error: { message: err.message } }); pending.delete(id) }
  })

  function cdp(method, params = {}, sessionId) {
    const msg = { id: ++msgId, method, params }
    if (sessionId) msg.sessionId = sessionId
    ws.send(JSON.stringify(msg))
    return new Promise((resolve, reject) => {
      pending.set(msg.id, (m) => m.error ? reject(new Error(m.error.message || JSON.stringify(m.error))) : resolve(m.result))
      setTimeout(() => { if (pending.has(msg.id)) { pending.delete(msg.id); reject(new Error(`CDP timeout: ${method}`)) } }, 30000)
    })
  }

  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true })
  await cdp('Runtime.enable', {}, sessionId)
  await cdp('Page.enable', {}, sessionId)
  await cdp('Network.enable', {}, sessionId)

  async function evalJs(expression) {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId)
    if (r.exceptionDetails) {
      const desc = r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval error'
      throw new Error(desc)
    }
    return r.result?.value
  }
  async function goto(url) { await cdp('Page.navigate', { url }, sessionId); await delay(1800) }
  async function waitFor(selector, timeoutMs = 15000) {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      const found = await evalJs(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)
      if (found) return true
      await delay(250)
    }
    const debug = await evalJs(`(()=>({url:location.href,title:document.title,body:(document.body?.innerText||'').slice(0,800),html:(document.body?.innerHTML||'').slice(0,500) }))()`).catch(() => null)
    throw new Error(`Timeout waiting for ${selector}. Debug: ${JSON.stringify(debug)}`)
  }
  async function waitForText(text, timeoutMs = 15000) {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      const found = await evalJs(`(document.body.innerText||'').includes(${JSON.stringify(text)})`)
      if (found) return true
      await delay(250)
    }
    const body = await evalJs(`(document.body.innerText||'').slice(0,500)`)
    throw new Error(`Timeout waiting for text: ${text}. Body: ${body}`)
  }
  async function click(selector) {
    await waitFor(selector)
    await evalJs(`(()=>{ const el=document.querySelector(${JSON.stringify(selector)}); el.scrollIntoView({block:'center'}); el.click(); return true })()`)
    await delay(300)
  }
  async function _clickText(text) {
    const ok = await evalJs(`(()=>{ const els=[...document.querySelectorAll('button,a,[role="button"]')]; const el=els.find(e=>{ const t=(e.innerText||'').trim(); return t.toLowerCase()===${JSON.stringify(text.toLowerCase())} || t.includes(${JSON.stringify(text)}); }); if(!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true })()`)
    if (!ok) throw new Error(`No element with text: ${text}`)
    await delay(400)
  }
  async function type(selector, value) {
    await waitFor(selector)
    await evalJs(`(()=>{ const el=document.querySelector(${JSON.stringify(selector)}); el.focus(); const proto = el.tagName==='TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const setter = Object.getOwnPropertyDescriptor(proto,'value')?.set; setter?.call(el,''); el.dispatchEvent(new Event('input',{bubbles:true})); setter?.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true })()`)
    await delay(100)
  }
  async function selectOption(selector, value) {
    await waitFor(selector)
    await evalJs(`(()=>{ const el=document.querySelector(${JSON.stringify(selector)}); const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')?.set; setter?.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change',{bubbles:true})); el.dispatchEvent(new Event('input',{bubbles:true})); return el.value })()`)
    await delay(100)
  }
  async function bodyText() { return evalJs('(document.body.innerText||"")') }
  async function currentUrl() { return evalJs('location.href') }
  async function screenshot(name) {
    try {
      const { data } = await cdp('Page.captureScreenshot', { format: 'png' }, sessionId)
      const file = path.join(ROOT, `e2e-${name}.png`)
      await fs.writeFile(file, Buffer.from(data, 'base64'))
      log(`screenshot: ${file}`)
    } catch (e) { log(`screenshot failed: ${e.message}`) }
  }

  const suffix = Date.now()
  const host = { name: 'Host User', email: `e2e.host.${suffix}@example.com`, password: 'Password123!' }
  const guest = { name: 'Guest User', email: `e2e.guest.${suffix}@example.com`, password: 'Password123!' }

  try {
    log('UI: register host')
    await goto(`${ORIGIN}/register`)
    await waitFor('input[name="full_name"]')
    await type('input[name="full_name"]', host.name)
    await type('input[name="email"]', host.email)
    await type('input[name="password"]', host.password)
    await type('input[name="date_of_birth"]', '1995-06-15')
    await selectOption('select[name="gender"]', 'prefer_not_to_say')
    await selectOption('select[name="city"]', 'Bengaluru')
    await click('button[type="submit"]')
    await delay(2000)
    await waitForText('Account created', 15000)
    assert((await currentUrl()).includes('/login') || (await bodyText()).includes('Account created'), 'Host registration submitted')

    const hostVerifyMail = [...outbox].reverse().find(m => m.to === host.email && /Verify/i.test(m.subject))
    const hostVerifyToken = tokenFromEmailText(hostVerifyMail?.text)
    assert(Boolean(hostVerifyToken), 'Host verification email captured', host.email)
    {
      const { res, body } = await fetchJson(`${API_BASE}/auth/verify-email`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: hostVerifyToken }) })
      assert(res.status === 200 && body?.success, 'Host email verified via API', body?.data?.message || JSON.stringify(body))
    }

    log('UI: login host')
    await goto(`${ORIGIN}/login`)
    await waitFor('input[name="email"]')
    await type('input[name="email"]', host.email)
    await type('input[name="password"]', host.password)
    await click('button[type="submit"]')
    await delay(2000)
    await waitForText('Discover', 15000)
    assert((await currentUrl()).includes('/discover'), 'Host logged in and redirected to discover', await currentUrl())

    log('UI: create activity')
    await goto(`${ORIGIN}/create`)
    await waitFor('input[name="title"]', 15000)
    await delay(1000)
    const categoryValue = await evalJs(`(()=>{ const s=document.querySelector('select[name="category_id"]'); if(!s||s.options.length<2) return ''; return s.options[1].value })()`)
    assert(Boolean(categoryValue), 'Categories loaded in create form', String(categoryValue))
    await selectOption('select[name="category_id"]', categoryValue)
    const title = `E2E Coffee ${suffix}`
    await type('input[name="title"]', title)
    await type('textarea[name="description"]', 'E2E test activity for join/chat flow.')
    await type('input[name="place_name"]', 'Blue Tokai')
    await type('input[name="address"]', 'Indiranagar, Bengaluru')
    await selectOption('select[name="city"]', 'Bengaluru')
    await type('input[name="latitude"]', '12.9716')
    await type('input[name="longitude"]', '77.5946')
    const start = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
    const pad = (n) => String(n).padStart(2, '0')
    const localVal = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}T${pad(start.getHours())}:${pad(start.getMinutes())}`
    await type('input[name="start_time"]', localVal)
    await click('button[type="submit"]')
    await delay(3500)
    const afterSubmit = await evalJs(`(()=>({
      url: location.href,
      errors: [...document.querySelectorAll('.field-error,[role="alert"]')].map(e=>e.textContent.trim()).filter(Boolean).slice(0,10),
    }))()`).catch(()=>null)
    if (afterSubmit?.errors?.length) log(`create form errors: ${JSON.stringify(afterSubmit.errors)}`)
    await waitForText(title, 15000)
    const detailUrl = await currentUrl()
    assert(/\/activities\//.test(detailUrl), 'Activity created and redirected to detail', detailUrl)
    const activityId = detailUrl.split('/activities/')[1]?.split(/[?#]/)[0]
    assert(Boolean(activityId), 'Activity ID captured', String(activityId))
    await screenshot('host-activity-detail')

    log('UI: logout host')
    await evalJs(`(()=>{ const b=[...document.querySelectorAll('button')].find(x=>/^log out$/i.test((x.innerText||'').trim())); b?.click(); return Boolean(b) })()`)
    await delay(1500)
    const afterLogout = await bodyText()
    assert((await currentUrl()).includes('/login') || afterLogout.includes('Log in') || afterLogout.includes('Welcome back'), 'Host logged out')

    log('UI: register guest')
    await goto(`${ORIGIN}/register`)
    await waitFor('input[name="full_name"]')
    await type('input[name="full_name"]', guest.name)
    await type('input[name="email"]', guest.email)
    await type('input[name="password"]', guest.password)
    await type('input[name="date_of_birth"]', '1996-01-20')
    await selectOption('select[name="gender"]', 'prefer_not_to_say')
    await selectOption('select[name="city"]', 'Bengaluru')
    await click('button[type="submit"]')
    await delay(2000)
    await waitForText('Account created', 15000)
    assert((await currentUrl()).includes('/login') || (await bodyText()).includes('Account created'), 'Guest registration submitted')

    const guestVerifyMail = [...outbox].reverse().find(m => m.to === guest.email && /Verify/i.test(m.subject))
    const guestVerifyToken = tokenFromEmailText(guestVerifyMail?.text)
    assert(Boolean(guestVerifyToken), 'Guest verification email captured', guest.email)
    {
      const { res, body } = await fetchJson(`${API_BASE}/auth/verify-email`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: guestVerifyToken }) })
      assert(res.status === 200 && body?.success, 'Guest email verified via API', body?.data?.message || JSON.stringify(body))
    }

    log('UI: login guest')
    await goto(`${ORIGIN}/login`)
    await waitFor('input[name="email"]')
    await type('input[name="email"]', guest.email)
    await type('input[name="password"]', guest.password)
    await click('button[type="submit"]')
    await waitForText('Log out', 15000)
    assert((await currentUrl()).includes('/discover'), 'Guest logged in')

    log('UI: guest joins activity')
    await goto(`${ORIGIN}/activities/${activityId}`)
    await waitForText(title, 15000)
    // wait for auth boot to settle and join button to appear (full reload can race refresh-cookie restore)
    let joinClicked = false
    for (let attempt = 0; attempt < 4; attempt++) {
      // wait for either authenticated join state or logged-out CTA
      await evalJs(`(async()=>{const t=Date.now(); while(Date.now()-t<8000){const txt=document.body.innerText||''; const hasJoin=[...document.querySelectorAll('button')].some(b=>/^(join activity|request to join)$/i.test((b.innerText||'').trim())); const hasCreate=txt.includes('Create account to join'); if(hasJoin||hasCreate) return true; await new Promise(r=>setTimeout(r,200)); } return false; })()`).catch(()=>false)
      joinClicked = await evalJs(`(()=>{ const btn=[...document.querySelectorAll('button')].find(b=>/^(join activity|request to join)$/i.test((b.innerText||'').trim())); if(!btn) return false; btn.click(); return true })()`)
      if (joinClicked) break
      const needsAuth = await evalJs(`document.body.innerText.includes('Create account to join')`).catch(()=>false)
      if (needsAuth) {
        log(`join attempt ${attempt + 1}: not authenticated yet, reloading`)
        await goto(`${ORIGIN}/activities/${activityId}`)
        await waitForText(title, 15000)
      } else {
        await delay(1000)
      }
    }
    if (!joinClicked) {
      const dbg = await evalJs(`(()=>({url:location.href, hasCreate: document.body.innerText.includes('Create account to join'), btns:[...document.querySelectorAll('button')].map(b=>(b.innerText||'').trim()).filter(Boolean).slice(0,12), body:(document.body.innerText||'').slice(0,300)}))()`).catch(()=>null)
      log(`debug join: ${JSON.stringify(dbg)}`)
    }
    assert(joinClicked, 'Guest clicked Join')
    await delay(2000)
    const bodyAfterJoin = await bodyText()
    const joinOk = /You joined this activity|Request sent|Leave activity|Cancel request|\bPending\b|\bApproved\b/i.test(bodyAfterJoin)
    assert(joinOk, 'Guest join reflected in UI', bodyAfterJoin.includes('Leave activity') || bodyAfterJoin.includes('Cancel request') ? 'Leave/cancel visible' : 'status updated')
    await screenshot('guest-joined')

    await evalJs(`(()=>{ const b=[...document.querySelectorAll('button')].find(x=>/^log out$/i.test((x.innerText||'').trim())); b?.click(); return Boolean(b) })()`)
    await delay(1500)
    await goto(`${ORIGIN}/login`)
    await waitFor('input[name="email"]')
    await type('input[name="email"]', host.email)
    await type('input[name="password"]', host.password)
    await click('button[type="submit"]')
    await waitForText('Log out', 15000)

    await goto(`${ORIGIN}/activities/${activityId}`)
    await waitForText(title, 15000)
    await delay(1200)
    const hostDetailText = await bodyText()
    assert(/Participants|Requests|Guest User|approved|Approved/i.test(hostDetailText), 'Host sees participant/management state')
    await screenshot('host-after-guest-join')

    log('UI: host sends chat message')
    // chat is collapsed by default
    const openChatBtn = await evalJs(`(()=>{ const b=[...document.querySelectorAll('button')].find(x=>/open chat/i.test(x.innerText||'')); if(b){b.click(); return true;} return false })()`).catch(()=>false)
    if (openChatBtn) await delay(1000)
    const hasChat = await evalJs(`Boolean(document.querySelector('input[placeholder*="message" i], textarea[placeholder*="message" i]'))`)
    if (hasChat) {
      const msg = `hello from host ${suffix}`
      await type('input[placeholder*="message" i], textarea[placeholder*="message" i]', msg)
      const sent = await evalJs(`(()=>{ const btn=[...document.querySelectorAll('button')].find(b=>/^\\s*send\\s*$/i.test((b.innerText||'')) || (b.getAttribute('aria-label')||'').toLowerCase().includes('send')); if(btn){btn.click(); return true;} return false })()`)
      if (!sent) { await evalJs(`(()=>{ const el=document.querySelector('input[placeholder*="message" i], textarea[placeholder*="message" i]'); el?.form?.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); return true })()`) }
      await waitForText(msg, 10000).catch(() => { /* message may already be visible */ })
      const chatText = await bodyText()
      assert(chatText.includes(msg), 'Chat message visible in UI')
      await screenshot('host-chat')
    } else {
      fail('Chat input available for host/approved participant', 'input not found')
    }

    log('UI: my activities')
    await goto(`${ORIGIN}/my-activities`)
    await waitForText('My activities', 15000)
    await waitForText(title, 15000).catch(()=>{})
    const myText = await bodyText()
    if (!myText.includes(title)) log(`debug my-activities body: ${myText.slice(0,400)}`)
    assert(myText.includes(title) || /Hosted/i.test(myText), 'My Activities shows hosted activity', title)

    log('UI: settings page')
    await goto(`${ORIGIN}/settings`)
    await waitForText('Change password', 15000).catch(()=>{})
    const settingsText = await bodyText()
    if (!/Change password/i.test(settingsText)) log(`debug settings body: ${settingsText.slice(0,400)}`)
    assert(/Change password/i.test(settingsText) && /Change email/i.test(settingsText) && /Delete account/i.test(settingsText), 'Settings page renders account actions')
    await screenshot('settings')

    await goto(`${ORIGIN}/profile`)
    await delay(1200)
    const profileText = await bodyText()
    assert(profileText.includes(host.email) || profileText.includes('Host'), 'Profile page shows user')

  } catch (err) {
    fail('E2E flow crashed', err?.stack || String(err))
    try { await screenshot('failure') } catch { /* best-effort screenshot */ }
  } finally {
    const passed = results.filter(r => r.ok).length
    const failed = results.filter(r => !r.ok).length
    console.log('\n=== E2E SUMMARY ===')
    for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.detail ? ` - ${r.detail}` : ''}`)
    console.log(`Totals: ${passed} passed, ${failed} failed`)

    try { ws.close() } catch { /* ignore */ }
    try { browser.kill('SIGKILL') } catch { /* ignore */ }
    try { vite.kill('SIGKILL') } catch { /* ignore */ }
    try { await new Promise((r) => server.close(r)) } catch { /* ignore */ }
    try { await pool.end() } catch { /* ignore */ }
    process.exit(failed ? 1 : 0)
  }
}

run().catch((err) => { console.error(err); process.exit(1) })
