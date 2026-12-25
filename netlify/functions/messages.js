'use strict';

const { timingSafeEqual } = require('node:crypto');

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };
  const json = (statusCode, value) => ({ statusCode, headers, body: JSON.stringify(value) });

  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });

  const provided = event.headers['x-inbox-password'] || event.headers['X-Inbox-Password'];
  const expected = process.env.INBOX_PASSWORD || '';
  const ok = typeof provided === 'string' && provided.length === expected.length &&
    timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  if (!ok) return json(401, { error: '访问密码不正确' });

  const apiKey = process.env.AGENTPHONE_API_KEY;
  const numberId = process.env.AGENTPHONE_NUMBER_ID;
  const phoneNumber = process.env.AGENTPHONE_PHONE_NUMBER || '';
  if (!apiKey || !numberId) return json(500, { error: '服务端缺少必要配置' });

  const endpoint = new URL(`https://api.agentphone.ai/v1/numbers/${encodeURIComponent(numberId)}/messages`);
  endpoint.searchParams.set('limit', '50');

  try {
    const upstream = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000)
    });

    if (!upstream.ok) return json(502, { error: '短信服务暂时不可用，请稍后重试' });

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

    return json(200, { phoneNumber, messages });
  } catch (error) {
    return json(502, { error: '无法连接短信服务，请稍后重试' });
  }
};
