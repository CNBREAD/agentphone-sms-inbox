'use strict';

const http = require('node:http');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { timingSafeEqual } = require('node:crypto');

for (const name of ['AGENTPHONE_API_KEY', 'AGENTPHONE_NUMBER_ID', 'INBOX_PASSWORD']) {
  if (!process.env[name]) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
}

const apiKey = process.env.AGENTPHONE_API_KEY;
const numberId = process.env.AGENTPHONE_NUMBER_ID;
const inboxPassword = process.env.INBOX_PASSWORD;
const phoneNumber = process.env.AGENTPHONE_PHONE_NUMBER || '';
const port = Number(process.env.PORT || '8000');

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const contentTypes = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8'
};

const assets = new Map([
  ['/', { body: readFileSync(join(__dirname, 'index.html')), type: contentTypes.html }],
  ['/index.html', { body: readFileSync(join(__dirname, 'index.html')), type: contentTypes.html }],
  ['/styles.css', { body: readFileSync(join(__dirname, 'styles.css')), type: contentTypes.css }],
  ['/app.js', { body: readFileSync(join(__dirname, 'app.js')), type: contentTypes.js }]
]);

function responseHeaders(contentType) {
  return {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
  };
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, responseHeaders('application/json; charset=utf-8'));
  res.end(body);
}

function isAuthorized(req) {
  const provided = req.headers['x-inbox-password'];
  if (typeof provided !== 'string') return false;
  const expectedBuffer = Buffer.from(inboxPassword);
  const providedBuffer = Buffer.from(provided);
  return expectedBuffer.length === providedBuffer.length && timingSafeEqual(expectedBuffer, providedBuffer);
}

async function handleMessages(req, res) {
  if (!isAuthorized(req)) {
    sendJson(res, 401, { error: '访问密码不正确' });
    return;
  }

  const endpoint = new URL(`https://api.agentphone.ai/v1/numbers/${encodeURIComponent(numberId)}/messages`);
  endpoint.searchParams.set('limit', '50');

  try {
    const upstream = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000)
    });

    if (!upstream.ok) {
      console.error(`AgentPhone returned HTTP ${upstream.status}`);
      sendJson(res, 502, { error: '短信服务暂时不可用，请稍后重试' });
      return;
    }

    const payload = await upstream.json();
    const messages = Array.isArray(payload.data) ? payload.data.map((item) => ({
      id: item.id || '',
      from: item.from_ || item.from || '',
      to: item.to || '',
      body: typeof item.body === 'string' ? item.body : '',
      direction: item.direction || '',
      receivedAt: item.receivedAt || '',
      channel: item.channel || '',
      status: item.status || ''
    })) : [];

    sendJson(res, 200, { phoneNumber, messages });
  } catch (error) {
    console.error(`AgentPhone request failed: ${error.name}`);
    sendJson(res, 502, { error: '无法连接短信服务，请稍后重试' });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/messages') {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }
    await handleMessages(req, res);
    return;
  }

  const asset = assets.get(url.pathname);
  if (asset && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(200, responseHeaders(asset.type));
    res.end(req.method === 'HEAD' ? undefined : asset.body);
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`SMS inbox listening on port ${port}`);
});
