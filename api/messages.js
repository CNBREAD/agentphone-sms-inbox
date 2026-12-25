'use strict';

const { timingSafeEqual } = require('node:crypto');

function isAuthorized(req) {
  const provided = req.headers['x-inbox-password'];
  if (typeof provided !== 'string') return false;
  const expectedBuffer = Buffer.from(process.env.INBOX_PASSWORD || '');
  const providedBuffer = Buffer.from(provided);
  return expectedBuffer.length === providedBuffer.length && timingSafeEqual(expectedBuffer, providedBuffer);
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!isAuthorized(req)) {
    res.status(401).json({ error: '访问密码不正确' });
    return;
  }

  const apiKey = process.env.AGENTPHONE_API_KEY;
  const numberId = process.env.AGENTPHONE_NUMBER_ID;
  const phoneNumber = process.env.AGENTPHONE_PHONE_NUMBER || '';
  if (!apiKey || !numberId) {
    res.status(500).json({ error: '服务端缺少必要配置' });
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
      res.status(502).json({ error: '短信服务暂时不可用，请稍后重试' });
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

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ phoneNumber, messages });
  } catch (error) {
    res.status(502).json({ error: '无法连接短信服务，请稍后重试' });
  }
};
