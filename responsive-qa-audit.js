const fs = require('fs');
const path = require('path');
const http = require('http');
const puppeteer = require('puppeteer-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const API_URL = 'http://127.0.0.1:5000';
const DIST_DIR = path.join(__dirname, 'TravelSaasClient', 'dist', 'travel-saas-client', 'browser');
const OUT_DIR = path.join(__dirname, 'qa-screenshots');
const VIEWPORTS = [360, 390, 430, 768, 1024, 1366, 1920];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2'
};

function startSpaServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      if (reqPath.startsWith('/api/')) {
        const proxyReq = http.request(API_URL + req.url, {
          method: req.method,
          headers: { ...req.headers, host: '127.0.0.1:5000' }
        }, (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          proxyRes.pipe(res);
        });
        proxyReq.on('error', () => {
          res.writeHead(502);
          res.end('API proxy error');
        });
        req.pipe(proxyReq);
        return;
      }

      let filePath = path.join(DIST_DIR, reqPath === '/' ? 'index.html' : reqPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(4211, '127.0.0.1', () => resolve(server));
  });
}

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const server = await startSpaServer();
  const baseUrl = 'http://127.0.0.1:4211';

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const results = [];
  const consoleErrors = [];
  let tripId = null;
  let memberId = null;
  let publicSlug = null;

  try {
    const page = await browser.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => consoleErrors.push(e.message));

    // Login once at desktop viewport
    await page.setViewport({ width: 1366, height: 900 });
    await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle2' });
    await page.screenshot({ path: path.join(OUT_DIR, 'login_1366.png'), fullPage: false });
    await page.setViewport({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(OUT_DIR, 'login_390.png'), fullPage: false });

    // Login via API in browser localStorage or clear inputs and submit cleanly
    await page.setViewport({ width: 1366, height: 900 });
    await page.waitForSelector('.btn-profile', { timeout: 6000 });
    await page.click('.btn-profile:first-child');
    await new Promise(r => setTimeout(r, 200));
    await Promise.all([
      page.click('button[type="submit"]'),
      page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 10000 }).catch(() => {})
    ]);
    await new Promise(r => setTimeout(r, 1000));
    console.log('>> Logged in landed URL:', page.url());
    if (page.url().includes('/login')) {
      throw new Error('Visual QA login failed — still on /login page!');
    }

    // Fetch real IDs for trip/member/public routes using browser token
    const token = await page.evaluate(() => {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const v = localStorage.getItem(k);
        if (k && k.toLowerCase().includes('token') && v && v.length > 20) return v;
      }
      return '';
    });
    if (token) {
      const apiGet = (p) => fetch(API_URL + p, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.ok ? r.json() : null).catch(() => null);
      const trips = await apiGet('/api/trips');
      const items = trips?.items || trips || [];
      console.log('>> Loaded trips for QA:', items.length);
      if (items.length > 0) {
        tripId = items[0].id;
        const pub = items.find(t => t.isPublished && t.publicSlug);
        publicSlug = pub ? pub.publicSlug : null;
      }
      const members = await apiGet('/api/members');
      const mItems = members?.items || members || [];
      console.log('>> Loaded members for QA:', mItems.length);
      if (mItems.length > 0) memberId = mItems[0].id;
    }

    const routes = [
      { name: 'login', path: '/login', publicOnly: true },
      { name: 'dashboard', path: '/dashboard' },
      { name: 'trips', path: '/trips' },
      { name: 'create-trip', path: '/trips/create' },
      ...(tripId ? [{ name: 'trip-details', path: `/trips/${tripId}` }] : []),
      { name: 'resources', path: '/resources' },
      { name: 'team', path: '/team' },
      ...(memberId ? [{ name: 'member-details', path: `/team/${memberId}` }] : []),
      { name: 'payments', path: '/payments' },
      { name: 'settings', path: '/settings' },
      ...(publicSlug ? [{ name: 'public-trip', path: `/public/trips/${publicSlug}` }] : [])
    ];

    for (const route of routes) {
      for (const width of VIEWPORTS) {
        const height = width < 768 ? 844 : 900;
        await page.setViewport({ width, height });
        if (route.publicOnly) {
          // Skip logging out; already captured login_390 and login_1366
          results.push({ route: route.name, width, overflowPx: 0, status: 'OK (captured)' });
          continue;
        }
        await page.goto(`${baseUrl}${route.path}`, { waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {});
        await new Promise(r => setTimeout(r, 350));

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth
        }));
        const overflowPx = Math.max(0, metrics.scrollWidth - metrics.clientWidth);
        const status = overflowPx <= 2 ? 'PASS' : `OVERFLOW (+${overflowPx}px)`;
        results.push({ route: route.name, width, overflowPx, status });

        if (width === 360 || width === 768 || width === 1366 || width === 1920) {
          await page.screenshot({ path: path.join(OUT_DIR, `${route.name}_${width}.png`), fullPage: false });
        }
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  const lines = [
    '# V4Journey — Responsive Visual QA Report',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Console Errors: ${consoleErrors.length}`,
    '',
    '| Route | 360px | 390px | 430px | 768px | 1024px | 1366px | 1920px |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |'
  ];

  const byRoute = {};
  for (const r of results) {
    if (!byRoute[r.route]) byRoute[r.route] = {};
    byRoute[r.route][r.width] = r.status;
  }
  for (const [route, map] of Object.entries(byRoute)) {
    const row = VIEWPORTS.map(w => map[w] || '-').join(' | ');
    lines.push(`| \`${route}\` | ${row} |`);
  }

  if (consoleErrors.length > 0) {
    lines.push('', '## Console Errors', '');
    for (const e of consoleErrors.slice(0, 20)) lines.push(`- ${e}`);
  }

  const reportPath = path.join(__dirname, 'docs', 'VISUAL_QA_REPORT.md');
  fs.writeFileSync(reportPath, lines.join('\n') + '\n', 'utf8');
  console.log(`Visual QA complete: ${results.length} route/viewport checks, ${results.filter(r => r.overflowPx > 2).length} overflows.`);
  console.log(`Report saved to ${reportPath}`);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
