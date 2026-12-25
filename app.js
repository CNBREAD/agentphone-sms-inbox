'use strict';

const storageKey = 'agentphone-inbox-access';
const state = { password: '', messages: [], loading: false };
let latestCode = '';
let toastTimer;

const loginView = document.getElementById('login-view');
const inboxView = document.getElementById('inbox-view');
const loginForm = document.getElementById('login-form');
const loginButton = document.getElementById('login-button');
const passwordInput = document.getElementById('password-input');
const loginError = document.getElementById('login-error');
const refreshButton = document.getElementById('refresh-button');
const logoutButton = document.getElementById('logout-button');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const phoneNumber = document.getElementById('phone-number');
const lastUpdated = document.getElementById('last-updated');
const latestCodeElement = document.getElementById('latest-code');
const latestSource = document.getElementById('latest-source');
const copyLatestButton = document.getElementById('copy-latest-button');
const messageCount = document.getElementById('message-count');
const messagesList = document.getElementById('messages-list');
const emptyState = document.getElementById('empty-state');
const errorBanner = document.getElementById('error-banner');
const toast = document.getElementById('toast');

function readStoredPassword() {
  try { return localStorage.getItem(storageKey) || ''; } catch { return ''; }
}

function storePassword() {
  try { localStorage.setItem(storageKey, state.password); } catch { /* 浏览器可能禁用本地存储。 */ }
}

function clearStoredPassword() {
  try { localStorage.removeItem(storageKey); } catch { /* 浏览器可能禁用本地存储。 */ }
}

function showLogin(message = '') {
  inboxView.hidden = true;
  loginView.hidden = false;
  loginError.textContent = message;
  loginError.hidden = !message;
}

function showInbox() {
  loginView.hidden = true;
  inboxView.hidden = false;
  loginError.hidden = true;
}

function setConnectionStatus(text, mode) {
  statusText.textContent = text;
  statusDot.className = `status-dot${mode ? ` ${mode}` : ''}`;
}

function extractCode(body) {
  const match = String(body || '').match(/(?<!\d)(\d{4,8})(?!\d)/);
  return match ? match[1] : '';
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '时间未知';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(date);
}

function showToast(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 1800);
}

async function copyText(text) {
  if (!text) return;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
    showToast('验证码已复制');
  } catch {
    showToast('复制失败，请手动复制');
  }
}

function createMessageElement(message) {
  const article = document.createElement('article');
  article.className = 'message-item';

  const meta = document.createElement('div');
  meta.className = 'message-meta';
  const direction = document.createElement('span');
  const inbound = message.direction !== 'outbound';
  direction.className = `direction-badge${inbound ? '' : ' outbound'}`;
  direction.textContent = inbound ? '接收' : '发送';
  const sender = document.createElement('span');
  sender.className = 'message-sender';
  sender.textContent = inbound ? (message.from || '未知号码') : (message.to || '未知号码');
  const time = document.createElement('time');
  time.className = 'message-time';
  time.textContent = formatTime(message.receivedAt);
  meta.append(direction, sender, time);

  const body = document.createElement('p');
  body.className = 'message-body';
  body.textContent = message.body || '（无文本内容）';

  const footer = document.createElement('div');
  footer.className = 'message-footer';
  const channel = document.createElement('span');
  channel.className = 'message-channel';
  channel.textContent = [message.channel, message.status].filter(Boolean).join(' · ');
  footer.appendChild(channel);

  const code = inbound ? extractCode(message.body) : '';
  if (code) {
    const copyButton = document.createElement('button');
    copyButton.type = 'button';
    copyButton.className = 'copy-message-button';
    copyButton.textContent = `复制 ${code}`;
    copyButton.addEventListener('click', () => copyText(code));
    footer.appendChild(copyButton);
  }

  article.append(meta, body, footer);
  return article;
}

function renderMessages() {
  messagesList.replaceChildren();
  state.messages.forEach((message) => messagesList.appendChild(createMessageElement(message)));
  messageCount.textContent = `${state.messages.length} 条`;
  emptyState.hidden = state.messages.length > 0;

  const latest = state.messages.find((message) => message.direction !== 'outbound' && extractCode(message.body));
  latestCode = latest ? extractCode(latest.body) : '';
  latestCodeElement.textContent = latestCode || '—';
  latestSource.textContent = latest ? `${latest.from || '未知号码'} · ${latest.body}` : '暂未识别到验证码';
  latestSource.title = latest ? latest.body : '';
  copyLatestButton.disabled = !latestCode;
}

async function loadMessages() {
  if (!state.password) {
    showLogin();
    return;
  }
  if (state.loading) return;

  state.loading = true;
  refreshButton.disabled = true;
  loginButton.disabled = true;
  loginButton.textContent = '正在验证';
  setConnectionStatus('正在更新', '');
  errorBanner.hidden = true;

  try {
    const response = await fetch('/api/messages', {
      headers: { 'X-Inbox-Password': state.password },
      cache: 'no-store'
    });

    if (response.status === 401) {
      state.password = '';
      clearStoredPassword();
      showLogin('访问密码无效，请重新输入');
      return;
    }
    if (!response.ok) throw new Error('messages request failed');

    const data = await response.json();
    state.messages = Array.isArray(data.messages) ? data.messages : [];
    storePassword();
    showInbox();
    renderMessages();
    phoneNumber.textContent = data.phoneNumber || '—';
    lastUpdated.textContent = `更新于 ${formatTime(new Date().toISOString())}`;
    setConnectionStatus('自动更新中', 'online');
  } catch {
    if (inboxView.hidden) {
      showLogin('暂时无法连接收件箱，请稍后重试');
    } else {
      errorBanner.textContent = '更新失败，将自动重试。你也可以点击“刷新”。';
      errorBanner.hidden = false;
      setConnectionStatus('连接异常', 'error');
    }
  } finally {
    state.loading = false;
    refreshButton.disabled = false;
    loginButton.disabled = false;
    loginButton.textContent = '进入收件箱';
  }
}

loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  state.password = passwordInput.value;
  passwordInput.value = '';
  loadMessages();
});

refreshButton.addEventListener('click', loadMessages);
copyLatestButton.addEventListener('click', () => copyText(latestCode));
logoutButton.addEventListener('click', () => {
  clearStoredPassword();
  state.password = '';
  showLogin();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.password) loadMessages();
});

const hashParams = new URLSearchParams(window.location.hash.slice(1));
const shortcutAccess = hashParams.get('access');
if (shortcutAccess) {
  state.password = shortcutAccess;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
} else {
  state.password = readStoredPassword();
}

if (state.password) loadMessages();
else showLogin();

setInterval(() => {
  if (!document.hidden && state.password) loadMessages();
}, 10000);
