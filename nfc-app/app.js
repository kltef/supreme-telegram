'use strict';

const HISTORY_KEY = 'nfc-tag-tool.history';
const HISTORY_LIMIT = 50;

const els = {
  supportBadge: document.getElementById('support-badge'),
  tabs: document.querySelectorAll('.tab'),
  panels: document.querySelectorAll('.panel'),

  btnStartScan: document.getElementById('btn-start-scan'),
  btnStopScan: document.getElementById('btn-stop-scan'),
  readStatus: document.getElementById('read-status'),
  readResults: document.getElementById('read-results'),

  writeType: document.getElementById('write-type'),
  fieldsText: document.getElementById('fields-text'),
  fieldsUrl: document.getElementById('fields-url'),
  fieldsWifi: document.getElementById('fields-wifi'),
  fieldsMime: document.getElementById('fields-mime'),
  textValue: document.getElementById('text-value'),
  urlValue: document.getElementById('url-value'),
  wifiSsid: document.getElementById('wifi-ssid'),
  wifiPassword: document.getElementById('wifi-password'),
  wifiSecurity: document.getElementById('wifi-security'),
  mimeType: document.getElementById('mime-type'),
  mimeValue: document.getElementById('mime-value'),
  writeLang: document.getElementById('write-lang'),
  btnWrite: document.getElementById('btn-write'),
  writeStatus: document.getElementById('write-status'),

  historyList: document.getElementById('history-list'),
  btnClearHistory: document.getElementById('btn-clear-history'),

  toast: document.getElementById('toast'),
};

const isNdefSupported = 'NDEFReader' in window;
let abortController = null;

// ---------- Tabs ----------

els.tabs.forEach((tab) => {
  tab.addEventListener('click', () => switchTab(tab.dataset.tab));
});

function switchTab(name) {
  els.tabs.forEach((tab) => {
    const active = tab.dataset.tab === name;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  els.panels.forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${name}`);
  });
  if (name === 'history') renderHistory();
}

// ---------- Support badge ----------

function updateSupportBadge() {
  if (isNdefSupported) {
    els.supportBadge.textContent = 'Web NFC supported';
    els.supportBadge.className = 'badge badge-ok';
  } else {
    els.supportBadge.textContent = 'Web NFC unavailable';
    els.supportBadge.className = 'badge badge-bad';
    const msg =
      'This browser does not support Web NFC. Use the latest Chrome for ' +
      'Android over an HTTPS connection.';
    els.readStatus.textContent = msg;
    els.readStatus.className = 'status status-error';
    els.writeStatus.textContent = msg;
    els.writeStatus.className = 'status status-error';
    els.btnStartScan.disabled = true;
    els.btnWrite.disabled = true;
  }
}

// ---------- Toast ----------

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2600);
}

// ---------- Helpers ----------

function bytesToText(record) {
  try {
    const decoder = new TextDecoder(record.encoding || 'utf-8');
    return decoder.decode(record.data);
  } catch (err) {
    return '(unable to decode)';
  }
}

function formatRecord(record) {
  switch (record.recordType) {
    case 'text':
      return { label: 'Text', value: bytesToText(record) };
    case 'url':
      return { label: 'URL', value: bytesToText(record), isUrl: true };
    case 'absolute-url':
      return { label: 'URL', value: bytesToText(record), isUrl: true };
    case 'mime':
      return {
        label: record.mediaType || 'MIME',
        value: bytesToText(record),
      };
    case 'smart-poster':
      return { label: 'Smart Poster', value: bytesToText(record) };
    case 'empty':
      return { label: 'Empty record', value: '(no data)' };
    default:
      return { label: record.recordType || 'Unknown', value: bytesToText(record) };
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function linkify(value, isUrl) {
  const safe = escapeHtml(value);
  if (isUrl) {
    try {
      const url = new URL(value);
      return `<a href="${url.href}" target="_blank" rel="noopener noreferrer">${safe}</a>`;
    } catch {
      return safe;
    }
  }
  return safe;
}

function buildResultCard({ serialNumber, records, timestamp }) {
  const card = document.createElement('div');
  card.className = 'result-card';

  const meta = document.createElement('div');
  meta.className = 'result-meta';
  meta.innerHTML = `
    <span>${serialNumber ? 'Serial: ' + escapeHtml(serialNumber) : 'Unknown serial'}</span>
    <span>${new Date(timestamp).toLocaleString()}</span>
  `;
  card.appendChild(meta);

  if (!records || records.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'result-record';
    empty.innerHTML = '<div class="record-value muted">No NDEF records on this tag.</div>';
    card.appendChild(empty);
  } else {
    records.forEach((formatted) => {
      const rec = document.createElement('div');
      rec.className = 'result-record';
      rec.innerHTML = `
        <span class="record-type">${escapeHtml(formatted.label)}</span>
        <div class="record-value">${linkify(formatted.value, formatted.isUrl)}</div>
      `;
      card.appendChild(rec);
    });
  }

  return card;
}

// ---------- History ----------

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveScanToHistory(entry) {
  const history = loadHistory();
  history.unshift(entry);
  if (history.length > HISTORY_LIMIT) history.length = HISTORY_LIMIT;
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

function renderHistory() {
  const history = loadHistory();
  els.historyList.innerHTML = '';
  if (history.length === 0) {
    els.historyList.innerHTML = '<div class="empty-state">No tags scanned yet.</div>';
    return;
  }
  history.forEach((entry) => {
    els.historyList.appendChild(buildResultCard(entry));
  });
}

els.btnClearHistory.addEventListener('click', () => {
  localStorage.removeItem(HISTORY_KEY);
  renderHistory();
  showToast('History cleared');
});

// ---------- Read ----------

els.btnStartScan.addEventListener('click', startScan);
els.btnStopScan.addEventListener('click', stopScan);

async function startScan() {
  if (!isNdefSupported) return;

  abortController = new AbortController();
  els.readResults.innerHTML = '';

  try {
    const reader = new NDEFReader();
    await reader.scan({ signal: abortController.signal });

    els.btnStartScan.hidden = true;
    els.btnStopScan.hidden = false;
    setReadStatus('Ready. Hold an NFC tag near the back of your device…', 'muted');

    reader.addEventListener('reading', (event) => {
      const { message, serialNumber } = event;
      const records = message.records.map(formatRecord);
      const entry = { serialNumber, records, timestamp: Date.now() };
      els.readResults.prepend(buildResultCard(entry));
      saveScanToHistory(entry);
      setReadStatus('Tag read successfully.', 'status-success');
      showToast('Tag read');
    });

    reader.addEventListener('readingerror', () => {
      setReadStatus('Could not read that tag. Try holding it steady against the device.', 'status-error');
    });
  } catch (err) {
    setReadStatus(describeError(err, 'start scanning'), 'status-error');
    stopScan();
  }
}

function stopScan() {
  if (abortController) {
    abortController.abort();
    abortController = null;
  }
  els.btnStartScan.hidden = false;
  els.btnStopScan.hidden = true;
  setReadStatus('Scanning stopped.', 'muted');
}

function setReadStatus(text, cls) {
  els.readStatus.textContent = text;
  els.readStatus.className = `status ${cls}`;
}

// ---------- Write ----------

els.writeType.addEventListener('change', updateWriteFieldsVisibility);
updateWriteFieldsVisibility();

function updateWriteFieldsVisibility() {
  const type = els.writeType.value;
  els.fieldsText.hidden = type !== 'text';
  els.fieldsUrl.hidden = type !== 'url';
  els.fieldsWifi.hidden = type !== 'wifi';
  els.fieldsMime.hidden = type !== 'mime';
}

function buildWifiString() {
  const ssid = els.wifiSsid.value.trim();
  const password = els.wifiSecurity.value === 'nopass' ? '' : els.wifiPassword.value;
  const security = els.wifiSecurity.value;
  const esc = (s) => s.replace(/([\\;,:"])/g, '\\$1');
  return `WIFI:T:${security};S:${esc(ssid)};P:${esc(password)};;`;
}

function buildNdefMessage() {
  const type = els.writeType.value;
  const lang = els.writeLang.value.trim() || 'en';

  switch (type) {
    case 'text': {
      const value = els.textValue.value;
      if (!value) throw new Error('Enter some text first.');
      return { records: [{ recordType: 'text', data: value, lang }] };
    }
    case 'url': {
      const value = els.urlValue.value.trim();
      if (!value) throw new Error('Enter a URL first.');
      new URL(value); // throws if invalid
      return { records: [{ recordType: 'url', data: value }] };
    }
    case 'wifi': {
      if (!els.wifiSsid.value.trim()) throw new Error('Enter a network name.');
      return { records: [{ recordType: 'text', data: buildWifiString(), lang }] };
    }
    case 'mime': {
      const mimeType = els.mimeType.value.trim() || 'text/plain';
      const value = els.mimeValue.value;
      if (!value) throw new Error('Enter some data first.');
      return { records: [{ recordType: 'mime', mediaType: mimeType, data: value }] };
    }
    case 'empty':
      return { records: [] };
    default:
      throw new Error('Unknown record type.');
  }
}

els.btnWrite.addEventListener('click', async () => {
  if (!isNdefSupported) return;

  let message;
  try {
    message = buildNdefMessage();
  } catch (err) {
    setWriteStatus(err.message, 'status-error');
    return;
  }

  els.btnWrite.disabled = true;
  setWriteStatus('Hold an NFC tag near the back of your device to write…', 'muted');

  try {
    const writer = new NDEFReader();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    await writer.write(message, { signal: controller.signal });
    clearTimeout(timeout);
    setWriteStatus('Tag written successfully!', 'status-success');
    showToast('Tag written');
  } catch (err) {
    if (err.name === 'AbortError') {
      setWriteStatus('Timed out waiting for a tag. Try again and hold it closer.', 'status-error');
    } else {
      setWriteStatus(describeError(err, 'write to the tag'), 'status-error');
    }
  } finally {
    els.btnWrite.disabled = false;
  }
});

function setWriteStatus(text, cls) {
  els.writeStatus.textContent = text;
  els.writeStatus.className = `status ${cls}`;
}

// ---------- Errors ----------

function describeError(err, action) {
  if (err.name === 'NotAllowedError') {
    return `Permission denied. Allow NFC access for this site to ${action}.`;
  }
  if (err.name === 'NotSupportedError') {
    return 'NFC is not supported or is turned off on this device. Check that NFC is enabled in your phone settings.';
  }
  if (err.name === 'NetworkError') {
    return 'No NFC tag detected in time, or the tag connection was lost. Try again.';
  }
  if (err.name === 'NotReadableError') {
    return 'This tag could not be read — it may use an unsupported format.';
  }
  return `Failed to ${action}: ${err.message || err}`;
}

// ---------- Service worker ----------

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

// ---------- Init ----------

updateSupportBadge();
