'use strict';

// 안경 BLE 조사 도구 — 빌드 없는 정적 스크립트.
// 모든 단계 결과는 `result` 하나에 모아 JSON으로 복사·저장한다.

const TOOL_VERSION = '1.0.0';
const STORAGE_KEY = 'glasses-ble-probe.extraUuids';
const t0 = performance.now();

// ---------- 기본 optionalServices ----------
// Web Bluetooth는 여기 넣은 서비스만 볼 수 있다. 블록리스트 UUID는 크롬이 조용히 뺀다.
const DEFAULT_SERVICES = [
  // 표준
  ['generic_access', '표준: Generic Access (0x1800)'],
  ['generic_attribute', '표준: Generic Attribute (0x1801)'],
  ['battery_service', '표준: 배터리 (0x180F)'],
  ['device_information', '표준: 기기 정보 (0x180A)'],
  ['human_interface_device', '표준: HID (0x1812, 크롬 차단 대상)'],
  [0x1805, '표준: Current Time'],
  [0x180D, '표준: Heart Rate'],
  [0x181C, '표준: User Data'],
  [0x1849, '표준: Generic Media Control'],
  [0x184E, '표준: Audio Stream Control (LE Audio)'],
  // 저가 BLE 칩에서 흔한 16비트 벤더 서비스
  [0xFFE0, 'HM-10/CC254x 시리얼'],
  [0xFFE5, 'CC254x 쓰기'],
  [0xFFF0, '중국산 모듈 공통'],
  [0xFFF5, '중국산 모듈 공통'],
  [0xFF00, '벤더 공통'],
  [0xFF01, '벤더 공통'],
  [0xFF02, '벤더 공통'],
  [0xFF10, '벤더 공통'],
  [0xFF12, 'Bluetrum 계열에서 보임'],
  [0xFF20, '벤더 공통'],
  [0xFFB0, '벤더 공통'],
  [0xFFC0, '벤더 공통'],
  [0xFFD0, 'Realtek OTA 계열'],
  [0xFEE0, '웨어러블(Mi Band 계열)'],
  [0xFEE1, '웨어러블(Mi Band 계열)'],
  [0xFEE7, 'Tencent/WeChat 기기'],
  [0xFEE9, 'Quintic/중국산 OTA'],
  [0xFEEA, '벤더'],
  [0xFE95, 'Xiaomi'],
  [0xFE2C, 'Google Fast Pair'],
  [0xFE59, 'Nordic Secure DFU'],
  [0xFD00, '벤더'],
  [0xFD01, '벤더'],
  [0xFDA0, '벤더'],
  [0xAE00, 'Jieli(JL) RCSP'],
  [0xAE30, 'Jieli(JL) 데이터'],
  [0xAE3A, 'Jieli(JL) 계열'],
  [0xAE40, 'Jieli(JL) 계열'],
  [0xAF00, 'Jieli(JL) 계열'],
  [0x1910, 'Telink 계열'],
  // 128비트
  ['6e400001-b5a3-f393-e0a9-e50e24dcca9e', 'Nordic UART (NUS)'],
  ['49535343-fe7d-4ae5-8fa9-9fafd205e455', 'Microchip/ISSC Transparent UART'],
  ['0783b03e-8535-b5a0-7140-a304d2495cb7', 'Dialog SPS'],
  ['00010203-0405-0607-0809-0a0b0c0d1910', 'Telink OTA/SPP'],
  ['0000d0ff-3c17-d293-8e48-14fe2e4da212', 'Realtek'],
  ['65786365-6c70-6f69-6e74-2e636f6d0000', 'BES(Bestechnic) OTA'],
  ['e49a3001-f69a-11e8-8eb2-f2801f1b9fd1', 'Actions 계열'],
];

// 크롬 블록리스트에 알려진 UUID — 오류 대신 기록만 남긴다.
const KNOWN_BLOCKLIST = {
  '00001812-0000-1000-8000-00805f9b34fb': 'HID 서비스(완전 차단)',
  '0000fffd-0000-1000-8000-00805f9b34fb': 'FIDO U2F(완전 차단)',
  '00001530-1212-efde-1523-785feabcd123': 'Nordic 구형 DFU(완전 차단)',
  'f000ffc0-0451-4000-b000-000000000000': 'TI OAD(완전 차단)',
  '00060000-0000-1000-8000-00805f9b34fb': '차단 서비스',
};

const NAMES = {
  '1800': 'Generic Access', '1801': 'Generic Attribute', '180a': '기기 정보', '180f': '배터리',
  '1812': 'HID', '1805': 'Current Time', '180d': 'Heart Rate',
  '2a00': '기기 이름', '2a01': '외형(Appearance)', '2a04': '연결 파라미터', '2a05': 'Service Changed',
  '2aa6': 'Central Address Resolution', '2b29': 'Client Supported Features', '2b2a': 'Database Hash',
  '2a19': '배터리 잔량', '2a23': 'System ID', '2a24': '모델 번호', '2a25': '시리얼 번호',
  '2a26': '펌웨어 버전', '2a27': '하드웨어 버전', '2a28': '소프트웨어 버전', '2a29': '제조사',
  '2a2a': '규격 인증 정보', '2a50': 'PnP ID',
  '2900': 'Extended Properties', '2901': '사용자 설명', '2902': '알림 설정(CCCD)', '2903': 'SCCD',
  '2904': '표시 형식', '2905': 'Aggregate Format',
};

const MARKERS = [
  '앞 버튼 1번', '앞 버튼 2번', '앞 버튼 3번',
  '뒤 버튼 1번', '뒤 버튼 2번', '뒤 버튼 길게',
  '터치 1번', '터치 2번', '터치 3번', '터치 3초',
  '앞 버튼으로 사진 1장', '아무것도 안 함 (10초)',
];

// ---------- 상태 ----------
const result = {
  tool: 'glasses-ble-probe',
  toolVersion: TOOL_VERSION,
  pageUrl: location.href,
  openedAt: new Date().toISOString(),
  exportedAt: null,
  browser: collectBrowserInfo(),
  optionalServices: { requested: [], skipped: [], knownBlocked: [] },
  device: null,
  connections: [],
  advertisements: { supported: null, events: [], error: null },
  services: [],
  servicesNotFound: [],
  reads: [],
  subscriptions: [],
  signalLog: [],
  commands: [],
  presets: null,
  errors: [],
};

let device = null;
let server = null;
let charEntries = []; // { key, svcUuid, uuid, ch, props }
let subscribed = []; // { entry, handler }
let activeMarker = null;
let wakeLock = null;

// ---------- 유틸 ----------
const $ = (id) => document.getElementById(id);
const nowMs = () => Math.round(performance.now() - t0);

function collectBrowserInfo() {
  const n = navigator;
  const info = {
    userAgent: n.userAgent,
    platform: n.platform,
    language: n.language,
    hasWebBluetooth: !!n.bluetooth,
    hasWatchAdvertisements: typeof window.BluetoothDevice !== 'undefined' && 'watchAdvertisements' in BluetoothDevice.prototype,
    secureContext: window.isSecureContext,
  };
  if (n.userAgentData) {
    info.uaBrands = n.userAgentData.brands;
    info.uaMobile = n.userAgentData.mobile;
    info.uaPlatform = n.userAgentData.platform;
  }
  return info;
}

function logError(stage, err, extra) {
  const e = {
    t: nowMs(),
    at: new Date().toISOString(),
    stage,
    name: err && err.name ? err.name : 'Error',
    message: err && err.message ? err.message : String(err),
  };
  if (extra) Object.assign(e, extra);
  result.errors.push(e);
  console.warn('[' + stage + ']', e.name, e.message, extra || '');
  return e;
}

function setStatus(id, text, kind) {
  const el = $(id);
  el.textContent = text;
  el.className = 'status' + (kind ? ' ' + kind : '');
}

function canonicalUuid(u) {
  return String(u).toLowerCase();
}

function shortUuid(uuid) {
  const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(uuid);
  return m ? m[1] : null;
}

function uuidLabel(uuid) {
  const s = shortUuid(uuid);
  if (s) return '0x' + s.toUpperCase() + (NAMES[s] ? ' ' + NAMES[s] : '');
  return uuid;
}

function bytesOf(dataView) {
  return new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength);
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
}

function toAscii(bytes) {
  return Array.from(bytes, (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('');
}

function toUtf8(bytes) {
  try { return new TextDecoder('utf-8', { fatal: false }).decode(bytes); } catch (e) { return null; }
}

function parseHex(text) {
  const cleaned = text.replace(/0x/gi, ' ').replace(/[,;:\-_\s]+/g, ' ').trim();
  if (!cleaned) throw new Error('값이 비어 있습니다');
  let parts = cleaned.split(' ');
  if (parts.length === 1 && parts[0].length > 2) {
    if (parts[0].length % 2) throw new Error('hex 글자 수가 홀수입니다');
    parts = parts[0].match(/../g);
  }
  return new Uint8Array(parts.map((p) => {
    if (!/^[0-9a-f]{1,2}$/i.test(p)) throw new Error('hex가 아닌 값: ' + p);
    return parseInt(p, 16);
  }));
}

// "0xFFE0", "ffe0", "battery_service", 128비트 문자열 → requestDevice가 받는 값
function parseUuidInput(raw) {
  const s = raw.trim();
  if (!s) return null;
  const hex = s.replace(/^0x/i, '');
  if (/^[0-9a-f]{4}$/i.test(hex) || /^[0-9a-f]{8}$/i.test(hex)) return parseInt(hex, 16);
  return s.toLowerCase();
}

function resolveServiceUuid(value) {
  if (!window.BluetoothUUID) {
    if (typeof value === 'number') return '0000' + value.toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb';
    return String(value);
  }
  return BluetoothUUID.getService(value);
}

function propsList(p) {
  const names = ['broadcast', 'read', 'writeWithoutResponse', 'write', 'notify', 'indicate',
    'authenticatedSignedWrites', 'reliableWrite', 'writableAuxiliaries'];
  return names.filter((n) => p[n]);
}

function u16(bytes, i) { return bytes[i] | (bytes[i + 1] << 8); }

function interpret(uuid, bytes) {
  const s = shortUuid(uuid);
  if (!s) return null;
  const str = () => toUtf8(bytes).replace(/\0+$/, '');
  switch (s) {
    case '2a19': return bytes.length ? '배터리 ' + bytes[0] + '%' : null;
    case '2a00': return '기기 이름: ' + str();
    case '2a29': return '제조사: ' + str();
    case '2a24': return '모델: ' + str();
    case '2a25': return '시리얼: ' + str();
    case '2a26': return '펌웨어: ' + str();
    case '2a27': return '하드웨어: ' + str();
    case '2a28': return '소프트웨어: ' + str();
    case '2a23': return 'System ID: ' + toHex(bytes);
    case '2a01': return bytes.length >= 2 ? 'Appearance: 0x' + u16(bytes, 0).toString(16).padStart(4, '0') : null;
    case '2a50':
      if (bytes.length < 7) return null;
      return 'PnP: 출처=' + (bytes[0] === 1 ? 'Bluetooth SIG' : bytes[0] === 2 ? 'USB' : bytes[0]) +
        ', 제조사ID=0x' + u16(bytes, 1).toString(16).padStart(4, '0') +
        ', 제품ID=0x' + u16(bytes, 3).toString(16).padStart(4, '0') +
        ', 버전=0x' + u16(bytes, 5).toString(16).padStart(4, '0');
    case '2a04':
      if (bytes.length < 8) return null;
      return '연결 간격 ' + (u16(bytes, 0) * 1.25) + '~' + (u16(bytes, 2) * 1.25) + 'ms, 지연 ' + u16(bytes, 4) +
        ', 타임아웃 ' + (u16(bytes, 6) * 10) + 'ms';
    case '2901': return '설명: ' + str();
    case '2902': return bytes.length >= 2 ? 'CCCD=' + u16(bytes, 0) + ' (1=notify, 2=indicate)' : null;
    default: return null;
  }
}

function valueRecord(bytes) {
  return { length: bytes.length, hex: toHex(bytes), ascii: toAscii(bytes), utf8: toUtf8(bytes) };
}

// ---------- 추가 UUID 저장 ----------
function loadExtraUuids() {
  try { return localStorage.getItem(STORAGE_KEY) || ''; } catch (e) { return ''; }
}
function saveExtraUuids(text) {
  try { localStorage.setItem(STORAGE_KEY, text); } catch (e) { /* 저장 불가 환경은 무시 */ }
}

function buildOptionalServices() {
  const requested = [];
  const skipped = [];
  const knownBlocked = [];
  const seen = new Set();
  const add = (value, source, note) => {
    let uuid;
    try {
      uuid = canonicalUuid(resolveServiceUuid(value));
    } catch (e) {
      skipped.push({ input: String(value), source, reason: e.message });
      return;
    }
    if (seen.has(uuid)) return;
    seen.add(uuid);
    if (KNOWN_BLOCKLIST[uuid]) knownBlocked.push({ uuid, source, reason: KNOWN_BLOCKLIST[uuid] });
    requested.push({ uuid, source, note: note || '' });
  };
  DEFAULT_SERVICES.forEach(([v, note]) => add(v, 'default', note));
  $('extraUuids').value.split(/\r?\n/).forEach((line) => {
    const v = parseUuidInput(line);
    if (v !== null) add(v, 'extra');
  });
  return { requested, skipped, knownBlocked };
}

// ---------- 1. 안경 찾기 ----------
async function findDevice() {
  setStatus('s1status', '기기 목록 창을 여는 중…');
  const opt = buildOptionalServices();
  result.optionalServices = opt;
  const s1 = [];
  if (opt.skipped.length) s1.push('잘못된 UUID ' + opt.skipped.length + '개는 뺐습니다: ' + opt.skipped.map((x) => x.input).join(', '));

  let picked;
  try {
    picked = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: opt.requested.map((r) => r.uuid),
    });
  } catch (e) {
    if (e.name === 'NotFoundError') {
      setStatus('s1status', '기기를 고르지 않았거나 찾지 못했습니다. (' + e.message + ')', 'err');
      logError('requestDevice', e);
      return;
    }
    // 목록 안 UUID 문제일 수 있으니 표준 목록만으로 한 번 더 시도
    logError('requestDevice', e, { retry: 'standard-only' });
    try {
      picked = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['generic_access', 'battery_service', 'device_information'],
      });
      s1.push('전체 UUID 목록으로 실패해 표준 서비스만으로 다시 찾았습니다.');
    } catch (e2) {
      setStatus('s1status', '찾기 실패: ' + e2.name + ' ' + e2.message, 'err');
      logError('requestDevice', e2);
      return;
    }
  }

  await teardownDevice();
  device = picked;
  device.addEventListener('gattserverdisconnected', onDisconnected);
  result.device = { name: device.name || null, id: device.id, pickedAt: new Date().toISOString(), t: nowMs() };
  s1.push('기기: ' + (device.name || '(이름 없음)') + '\nID: ' + device.id);
  $('s1out').textContent = s1.join('\n');

  await watchAds();
  const ok = await connect();
  if (ok) {
    setStatus('s1status', '연결됨. 2단계를 누르세요.', 'ok');
  }
  $('btnReconnect').disabled = false;
  updateButtons();
  refreshPreview();
}

async function watchAds() {
  const ads = result.advertisements;
  ads.events = [];
  ads.error = null;
  if (!device.watchAdvertisements) {
    ads.supported = false;
    ads.error = 'watchAdvertisements 미지원 (chrome://flags 의 Experimental Web Platform features를 켜면 될 수 있음)';
    appendS1('광고 데이터: 이 브라우저는 미지원 (계속 진행)');
    return;
  }
  ads.supported = true;
  const onAd = (ev) => {
    if (ads.events.length >= 30) return;
    const md = {};
    ev.manufacturerData.forEach((dv, companyId) => {
      md['0x' + companyId.toString(16).padStart(4, '0')] = valueRecord(bytesOf(dv));
    });
    const sd = {};
    ev.serviceData.forEach((dv, uuid) => { sd[uuid] = valueRecord(bytesOf(dv)); });
    ads.events.push({
      t: nowMs(), name: ev.name || null, rssi: ev.rssi, txPower: ev.txPower,
      appearance: ev.appearance, uuids: ev.uuids, manufacturerData: md, serviceData: sd,
    });
  };
  device.addEventListener('advertisementreceived', onAd);
  try {
    const ac = new AbortController();
    await device.watchAdvertisements({ signal: ac.signal });
    appendS1('광고 데이터 수집 중 (4초)…');
    await new Promise((r) => setTimeout(r, 4000));
    ac.abort();
    appendS1('광고 데이터 ' + ads.events.length + '건 받음' +
      (ads.events.length ? ' (RSSI ' + ads.events[ads.events.length - 1].rssi + ')' : ' — 연결 중이면 광고를 안 할 수 있음'));
  } catch (e) {
    ads.error = e.name + ': ' + e.message;
    appendS1('광고 데이터 실패 (계속 진행): ' + e.message);
    logError('watchAdvertisements', e);
  } finally {
    device.removeEventListener('advertisementreceived', onAd);
  }
}

function appendS1(line) {
  const el = $('s1out');
  el.textContent = (el.textContent ? el.textContent + '\n' : '') + line;
}

async function connect() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    setStatus('s1status', '연결 중… (' + attempt + '/3)');
    try {
      server = await device.gatt.connect();
      result.connections.push({ t: nowMs(), at: new Date().toISOString(), event: 'connected', attempt });
      return true;
    } catch (e) {
      logError('gatt.connect', e, { attempt });
      if (attempt === 3) {
        setStatus('s1status', '연결 실패: ' + e.message + '\nGenimiro 앱을 강제 중지했는지, 안경이 켜져 있는지 확인하고 "다시 연결"을 누르세요.', 'err');
        return false;
      }
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  return false;
}

async function reconnect() {
  if (!device) return;
  await stopNotifications(false);
  charEntries = [];
  const ok = await connect();
  if (ok) setStatus('s1status', '다시 연결됨. 2단계부터 다시 누르세요.', 'ok');
  updateButtons();
}

function onDisconnected() {
  result.connections.push({ t: nowMs(), at: new Date().toISOString(), event: 'disconnected' });
  result.signalLog.push({ t: nowMs(), at: new Date().toISOString(), type: 'disconnected' });
  appendLogLine(fmtT(nowMs()) + ' ⚠ 연결 끊김');
  setStatus('s1status', '연결이 끊겼습니다. "다시 연결"을 누르세요.', 'err');
  subscribed = [];
  charEntries = [];
  updateButtons();
  refreshPreview();
}

async function teardownDevice() {
  if (!device) return;
  await stopNotifications(false);
  device.removeEventListener('gattserverdisconnected', onDisconnected);
  try { if (device.gatt.connected) device.gatt.disconnect(); } catch (e) { /* 무시 */ }
  device = null;
  server = null;
  charEntries = [];
}

const isConnected = () => !!(device && device.gatt && device.gatt.connected);

// ---------- 2. 항목 목록 ----------
async function discover() {
  if (!isConnected()) { setStatus('s2status', '연결되어 있지 않습니다. 1단계를 먼저 하세요.', 'err'); return; }
  setStatus('s2status', '읽는 중…');
  const tree = $('tree');
  tree.textContent = '';
  charEntries = [];
  result.services = [];

  let services;
  try {
    services = await server.getPrimaryServices();
  } catch (e) {
    logError('getPrimaryServices', e);
    setStatus('s2status', '서비스 목록 실패: ' + e.message + (e.name === 'NotFoundError' ? '\n찾는 UUID 목록에 안경 서비스가 없을 수 있습니다. 추가 UUID를 넣고 1단계를 다시 하세요.' : ''), 'err');
    refreshPreview();
    return;
  }

  let nChars = 0;
  for (const svc of services) {
    const sRec = { uuid: svc.uuid, label: uuidLabel(svc.uuid), isPrimary: svc.isPrimary, characteristics: [], error: null };
    result.services.push(sRec);
    const sEl = el('div', 'svc');
    sEl.appendChild(el('div', 'svcName', '서비스 ' + uuidLabel(svc.uuid)));
    tree.appendChild(sEl);

    let chars = [];
    try {
      chars = await svc.getCharacteristics();
    } catch (e) {
      sRec.error = e.name + ': ' + e.message;
      logError('getCharacteristics', e, { service: svc.uuid });
      sEl.appendChild(el('div', 'err', '항목 읽기 실패: ' + e.message));
    }
    chars.forEach((ch, idx) => {
      const props = propsList(ch.properties);
      const cRec = { uuid: ch.uuid, label: uuidLabel(ch.uuid), properties: props, descriptors: [], error: null };
      sRec.characteristics.push(cRec);
      charEntries.push({ key: svc.uuid + '|' + ch.uuid + '|' + idx, svcUuid: svc.uuid, uuid: ch.uuid, ch, props, rec: cRec });
      nChars++;
    });
    for (const entry of charEntries.filter((c) => c.svcUuid === svc.uuid)) {
      const cEl = el('div', 'chr');
      cEl.appendChild(el('div', '', '항목 ' + uuidLabel(entry.uuid)));
      cEl.appendChild(el('div', 'props', '[' + entry.props.join(', ') + ']'));
      sEl.appendChild(cEl);
      try {
        const descs = await entry.ch.getDescriptors();
        for (const d of descs) {
          const dRec = { uuid: d.uuid, label: uuidLabel(d.uuid), value: null, error: null };
          try {
            const v = bytesOf(await d.readValue());
            dRec.value = valueRecord(v);
            dRec.interpreted = interpret(d.uuid, v);
          } catch (e) {
            dRec.error = e.name + ': ' + e.message;
          }
          entry.rec.descriptors.push(dRec);
          cEl.appendChild(el('div', 'desc', '설명자 ' + dRec.label +
            (dRec.value ? ' = ' + (dRec.interpreted || dRec.value.hex) : dRec.error ? ' (읽기 불가: ' + dRec.error + ')' : '')));
        }
      } catch (e) {
        if (e.name !== 'NotFoundError') {
          entry.rec.error = 'getDescriptors ' + e.name + ': ' + e.message;
          cEl.appendChild(el('div', 'desc err', '설명자 읽기 실패: ' + e.message));
        }
      }
    }
  }

  const found = new Set(result.services.map((s) => s.uuid));
  result.servicesNotFound = result.optionalServices.requested.map((r) => r.uuid).filter((u) => !found.has(u));

  setStatus('s2status', '서비스 ' + services.length + '개, 항목 ' + nChars + '개를 찾았습니다.', 'ok');
  fillWriteTargets();
  updateButtons();
  refreshPreview();
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// ---------- 3. 값 읽기 ----------
async function readAll() {
  if (!isConnected()) { setStatus('s3status', '연결되어 있지 않습니다.', 'err'); return; }
  const targets = charEntries.filter((c) => c.props.includes('read'));
  if (!targets.length) { setStatus('s3status', '읽기 가능한 항목이 없습니다. 2단계를 먼저 하세요.', 'err'); return; }
  const out = $('readOut');
  out.textContent = '';
  let ok = 0;
  for (let i = 0; i < targets.length; i++) {
    setStatus('s3status', '읽는 중… ' + (i + 1) + '/' + targets.length);
    const r = await readOne(targets[i]);
    if (!r.error) ok++;
    renderRead(out, r);
  }
  setStatus('s3status', targets.length + '개 중 ' + ok + '개 읽음.', ok ? 'ok' : 'err');
  refreshPreview();
}

async function readOne(entry, reason) {
  const r = { t: nowMs(), at: new Date().toISOString(), service: entry.svcUuid, characteristic: entry.uuid,
    label: uuidLabel(entry.svcUuid) + ' / ' + uuidLabel(entry.uuid) };
  if (reason) r.reason = reason;
  try {
    const bytes = bytesOf(await entry.ch.readValue());
    Object.assign(r, valueRecord(bytes));
    const it = interpret(entry.uuid, bytes);
    if (it) r.interpreted = it;
  } catch (e) {
    r.error = e.name + ': ' + e.message;
    logError('readValue', e, { service: entry.svcUuid, characteristic: entry.uuid });
  }
  result.reads.push(r);
  return r;
}

function renderRead(out, r) {
  const item = el('div', 'item');
  item.appendChild(el('div', 'label', r.label));
  if (r.error) {
    item.appendChild(el('div', 'err', '읽기 실패: ' + r.error));
  } else {
    if (r.interpreted) item.appendChild(el('div', 'interp', r.interpreted));
    item.appendChild(el('div', '', 'hex: ' + (r.hex || '(빈 값)')));
    item.appendChild(el('div', '', 'ASCII: ' + r.ascii));
    item.appendChild(el('div', '', 'UTF-8: ' + r.utf8));
  }
  out.appendChild(item);
}

// ---------- 4. 버튼 신호 기록 ----------
async function startNotifications() {
  if (!isConnected()) { setStatus('s4status', '연결되어 있지 않습니다.', 'err'); return; }
  const targets = charEntries.filter((c) => c.props.includes('notify') || c.props.includes('indicate'));
  if (!targets.length) { setStatus('s4status', '알림(notify/indicate) 항목이 없습니다. 2단계 결과를 확인하세요.', 'err'); return; }
  await stopNotifications(false);
  let ok = 0;
  for (const entry of targets) {
    const sub = { t: nowMs(), service: entry.svcUuid, characteristic: entry.uuid, ok: false, error: null };
    const handler = (ev) => onNotify(entry, ev.target.value);
    try {
      entry.ch.addEventListener('characteristicvaluechanged', handler);
      await entry.ch.startNotifications();
      subscribed.push({ entry, handler });
      sub.ok = true;
      ok++;
    } catch (e) {
      entry.ch.removeEventListener('characteristicvaluechanged', handler);
      sub.error = e.name + ': ' + e.message;
      logError('startNotifications', e, { service: entry.svcUuid, characteristic: entry.uuid });
    }
    result.subscriptions.push(sub);
  }
  result.signalLog.push({ t: nowMs(), at: new Date().toISOString(), type: 'subscribed', count: ok });
  appendLogLine(fmtT(nowMs()) + ' 구독 시작: ' + ok + '/' + targets.length + '개');
  setStatus('s4status', targets.length + '개 중 ' + ok + '개 구독 중. 동작 버튼을 누른 뒤 안경을 조작하세요.', ok ? 'ok' : 'err');
  requestWakeLock();
  updateButtons();
  refreshPreview();
}

async function stopNotifications(updateUi = true) {
  const list = subscribed;
  subscribed = [];
  for (const { entry, handler } of list) {
    entry.ch.removeEventListener('characteristicvaluechanged', handler);
    try { if (isConnected()) await entry.ch.stopNotifications(); } catch (e) { /* 무시 */ }
  }
  if (updateUi && list.length) {
    result.signalLog.push({ t: nowMs(), at: new Date().toISOString(), type: 'unsubscribed' });
    appendLogLine(fmtT(nowMs()) + ' 구독 멈춤');
    setStatus('s4status', '구독을 멈췄습니다.');
    releaseWakeLock();
    updateButtons();
    refreshPreview();
  }
}

let signalCount = 0;
const markerCounts = {};

function onNotify(entry, dv) {
  const bytes = bytesOf(dv);
  const t = nowMs();
  const rec = { t, at: new Date().toISOString(), type: 'notify', service: entry.svcUuid, characteristic: entry.uuid, hex: toHex(bytes) };
  if (activeMarker) {
    rec.step = activeMarker;
    markerCounts[activeMarker] = (markerCounts[activeMarker] || 0) + 1;
    updateMarkerCount(activeMarker);
  }
  result.signalLog.push(rec);
  signalCount++;
  $('signalCount').textContent = '받은 신호 ' + signalCount + '개';
  appendLogLine(fmtT(t) + ' ' + (shortUuid(entry.uuid) ? '0x' + shortUuid(entry.uuid).toUpperCase() : entry.uuid.slice(0, 8)) + ' ← ' + rec.hex);
  schedulePreview();
}

function addMarker(name) {
  activeMarker = name;
  const t = nowMs();
  result.signalLog.push({ t, at: new Date().toISOString(), type: 'marker', step: name });
  appendLogLine(fmtT(t) + ' ▶ [' + name + ']');
  document.querySelectorAll('#markers button').forEach((b) => b.classList.toggle('active', b.dataset.name === name));
  schedulePreview();
}

function updateMarkerCount(name) {
  const b = document.querySelector('#markers button[data-name="' + CSS.escape(name) + '"] .cnt');
  if (b) b.textContent = '신호 ' + markerCounts[name] + '개';
}

function fmtT(t) {
  return (t / 1000).toFixed(3).padStart(9, ' ') + 's';
}

const LOG_MAX_LINES = 300;
const logLines = [];
function appendLogLine(line) {
  logLines.push(line);
  if (logLines.length > LOG_MAX_LINES) logLines.shift();
  const pre = $('signalLog');
  const atBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
  pre.textContent = logLines.join('\n');
  if (atBottom) pre.scrollTop = pre.scrollHeight;
}

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { /* 화면 켜짐 유지 실패는 무시 */ }
}
function releaseWakeLock() {
  try { if (wakeLock) wakeLock.release(); } catch (e) { /* 무시 */ }
  wakeLock = null;
}

// ---------- 5. 명령 보내기 ----------
function writableEntries() {
  return charEntries.filter((c) => c.props.includes('write') || c.props.includes('writeWithoutResponse'));
}

function fillWriteTargets() {
  const sel = $('writeTarget');
  sel.textContent = '';
  const list = writableEntries();
  if (!list.length) {
    sel.appendChild(new Option('(쓰기 가능한 항목 없음)', ''));
    return;
  }
  list.forEach((c) => {
    sel.appendChild(new Option(uuidLabel(c.svcUuid) + ' / ' + uuidLabel(c.uuid) + ' [' + c.props.filter((p) => p.startsWith('write')).join(',') + ']', c.key));
  });
}

function findEntry(serviceUuid, charUuid) {
  const s = canonicalUuid(resolveServiceUuid(parseUuidInput(serviceUuid)));
  const c = canonicalUuid(window.BluetoothUUID ? BluetoothUUID.getCharacteristic(parseUuidInput(charUuid)) : charUuid);
  return charEntries.find((e) => e.svcUuid === s && e.uuid === c);
}

async function sendCommand() {
  const sel = $('writeTarget');
  const entry = charEntries.find((c) => c.key === sel.value);
  if (!entry) { setStatus('s5status', '보낼 항목을 고르세요.', 'err'); return; }
  let bytes;
  try { bytes = parseHex($('writeHex').value); } catch (e) { setStatus('s5status', 'hex 오류: ' + e.message, 'err'); return; }
  let mode = $('writeMode').value;
  if (mode === 'auto') mode = entry.props.includes('write') ? 'with' : 'without';
  const hex = toHex(bytes);
  const label = uuidLabel(entry.svcUuid) + ' / ' + uuidLabel(entry.uuid);
  const msg = '이 명령을 안경에 보낼까요?\n\n항목: ' + label + '\n값: ' + hex + ' (' + bytes.length + '바이트)\n방식: ' +
    (mode === 'with' ? '응답 받기' : '응답 없이') + '\n\n⚠ 안경 설정이 바뀌거나 초기화될 수 있습니다.';
  if (!window.confirm(msg)) {
    setStatus('s5status', '취소했습니다.');
    return;
  }
  if (!isConnected()) { setStatus('s5status', '연결되어 있지 않습니다.', 'err'); return; }

  const cmd = { t: nowMs(), at: new Date().toISOString(), service: entry.svcUuid, characteristic: entry.uuid, hex, mode,
    preset: $('writeHex').dataset.preset || null, ok: false, error: null };
  result.signalLog.push({ t: cmd.t, at: cmd.at, type: 'write', service: entry.svcUuid, characteristic: entry.uuid, hex });
  appendLogLine(fmtT(cmd.t) + ' → 보냄 ' + hex);
  try {
    if (mode === 'with') {
      if (entry.ch.writeValueWithResponse) await entry.ch.writeValueWithResponse(bytes);
      else await entry.ch.writeValue(bytes);
    } else {
      await entry.ch.writeValueWithoutResponse(bytes);
    }
    cmd.ok = true;
    cmd.doneT = nowMs();
    setStatus('s5status', '보냈습니다 (' + (cmd.doneT - cmd.t) + 'ms). 응답 신호는 4단계 로그에 보입니다' +
      (subscribed.length ? '.' : ' — 지금은 구독 중이 아니니 4단계 "신호 구독 시작"을 먼저 하면 응답을 볼 수 있습니다.'), 'ok');
  } catch (e) {
    cmd.error = e.name + ': ' + e.message;
    logError('write', e, { service: entry.svcUuid, characteristic: entry.uuid, hex });
    setStatus('s5status', '보내기 실패: ' + e.message, 'err');
  }
  if (cmd.ok && $('readAfter').checked && entry.props.includes('read')) {
    const r = await readOne(entry, 'after-write');
    cmd.readBack = r.error ? { error: r.error } : { hex: r.hex, ascii: r.ascii };
  }
  result.commands.push(cmd);
  refreshPreview();
}

async function loadPresets() {
  const box = $('presets');
  try {
    const res = await fetch('presets.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.presets || []);
    result.presets = { count: list.length, version: data.version || null };
    box.textContent = '';
    if (!list.length) {
      box.textContent = '아직 등록된 명령이 없습니다. (앱 분석 후 채울 예정)';
      return;
    }
    list.forEach((p) => {
      const b = el('button', '', p.name || p.hex);
      b.type = 'button';
      if (p.note) b.title = p.note;
      b.addEventListener('click', () => applyPreset(p));
      box.appendChild(b);
    });
  } catch (e) {
    result.presets = { error: e.message };
    box.textContent = 'presets.json을 불러오지 못했습니다: ' + e.message;
  }
}

function applyPreset(p) {
  let entry = null;
  try { entry = findEntry(p.service, p.characteristic); } catch (e) { /* 아래에서 안내 */ }
  if (!entry) {
    setStatus('s5status', '"' + p.name + '"의 항목(' + p.service + ' / ' + p.characteristic + ')을 찾지 못했습니다. 2단계를 먼저 하거나, 추가 UUID에 서비스를 넣고 1단계부터 다시 하세요.', 'err');
    return;
  }
  $('writeTarget').value = entry.key;
  $('writeHex').value = p.hex;
  $('writeHex').dataset.preset = p.name || '';
  if (p.withResponse === true) $('writeMode').value = 'with';
  else if (p.withResponse === false) $('writeMode').value = 'without';
  else $('writeMode').value = 'auto';
  setStatus('s5status', '"' + p.name + '" 값을 채웠습니다. 확인 후 "보내기"를 누르세요.' + (p.note ? '\n메모: ' + p.note : ''));
}

// ---------- 결과 ----------
function buildResult() {
  result.exportedAt = new Date().toISOString();
  result.exportedT = nowMs();
  result.connectedNow = isConnected();
  return JSON.stringify(result, null, 1);
}

let previewTimer = null;
function schedulePreview() {
  if (previewTimer) return;
  previewTimer = setTimeout(() => { previewTimer = null; refreshPreview(); }, 1000);
}
function refreshPreview() {
  const json = buildResult();
  const kb = (new Blob([json]).size / 1024).toFixed(1);
  const pre = $('resultPreview');
  pre.textContent = json.length > 20000 ? json.slice(0, 20000) + '\n… (미리보기는 앞부분만, 전체 ' + kb + 'KB)' : json;
  $('resultStatus').dataset.size = kb;
}

async function copyResult() {
  const json = buildResult();
  const kb = (new Blob([json]).size / 1024).toFixed(1);
  let ok = false;
  try {
    await navigator.clipboard.writeText(json);
    ok = true;
  } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = json;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch (e2) { ok = false; }
  }
  if (ok) {
    setStatus('resultStatus', '복사했습니다 (' + kb + 'KB).' + (Number(kb) > 60 ? '\n결과가 큽니다. 붙여 넣기가 잘리면 "파일로 저장"을 쓰세요.' : ''), 'ok');
  } else {
    setStatus('resultStatus', '복사에 실패했습니다. "파일로 저장"을 눌러 파일로 보내세요.', 'err');
  }
}

function saveResult() {
  try {
    const json = buildResult();
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'glasses-ble-probe-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    setStatus('resultStatus', '파일로 저장했습니다: ' + a.download + ' (다운로드 폴더)', 'ok');
  } catch (e) {
    setStatus('resultStatus', '저장 실패: ' + e.message, 'err');
  }
}

// ---------- 화면 연결 ----------
function updateButtons() {
  const conn = isConnected();
  $('btnDiscover').disabled = !conn;
  $('btnReadAll').disabled = !conn || !charEntries.some((c) => c.props.includes('read'));
  $('btnSubscribe').disabled = !conn || !charEntries.some((c) => c.props.includes('notify') || c.props.includes('indicate'));
  $('btnUnsubscribe').disabled = !subscribed.length;
  const canWrite = conn && writableEntries().length > 0;
  $('btnWrite').disabled = !canWrite;
  $('writeTarget').disabled = !canWrite;
}

function guard(fn, stage, statusId) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      logError(stage, e);
      setStatus(statusId, '오류: ' + e.name + ' ' + e.message, 'err');
      updateButtons();
      refreshPreview();
    }
  };
}

function init() {
  const supported = !!navigator.bluetooth;
  $('unsupported').hidden = supported;
  $('envInfo').textContent = 'Web Bluetooth: ' + (supported ? '있음' : '없음') +
    ' · 광고 데이터(watchAdvertisements): ' + (result.browser.hasWatchAdvertisements ? '있음' : '없음(건너뜀)') +
    (window.isSecureContext ? '' : ' · ⚠ HTTPS가 아니라 동작하지 않습니다');
  if (supported && navigator.bluetooth.getAvailability) {
    navigator.bluetooth.getAvailability().then((a) => {
      result.browser.bluetoothAvailable = a;
      if (!a) $('envInfo').textContent += ' · ⚠ 블루투스 어댑터가 꺼져 있거나 없습니다';
    }).catch(() => {});
  }

  $('extraUuids').value = loadExtraUuids();
  $('extraUuids').addEventListener('input', (e) => saveExtraUuids(e.target.value));
  $('defaultUuidList').textContent = DEFAULT_SERVICES.map(([v, note]) =>
    (typeof v === 'number' ? '0x' + v.toString(16).toUpperCase().padStart(4, '0') : v) + '  ' + note).join('\n');

  const markers = $('markers');
  MARKERS.forEach((name) => {
    const b = el('button');
    b.type = 'button';
    b.dataset.name = name;
    b.appendChild(document.createTextNode(name));
    b.appendChild(el('span', 'cnt', ''));
    b.addEventListener('click', () => addMarker(name));
    markers.appendChild(b);
  });
  $('btnCustomMarker').addEventListener('click', () => {
    const v = $('customMarker').value.trim();
    if (v) { addMarker('메모: ' + v); $('customMarker').value = ''; }
  });

  $('btnFind').disabled = !supported;
  $('btnFind').addEventListener('click', guard(findDevice, 'step1', 's1status'));
  $('btnReconnect').addEventListener('click', guard(reconnect, 'reconnect', 's1status'));
  $('btnDiscover').addEventListener('click', guard(discover, 'step2', 's2status'));
  $('btnReadAll').addEventListener('click', guard(readAll, 'step3', 's3status'));
  $('btnSubscribe').addEventListener('click', guard(startNotifications, 'step4', 's4status'));
  $('btnUnsubscribe').addEventListener('click', guard(() => stopNotifications(true), 'step4-stop', 's4status'));
  $('btnWrite').addEventListener('click', guard(sendCommand, 'step5', 's5status'));
  $('writeHex').addEventListener('input', (e) => { delete e.target.dataset.preset; });
  $('btnCopy').addEventListener('click', guard(copyResult, 'copy', 'resultStatus'));
  $('btnSave').addEventListener('click', guard(saveResult, 'save', 'resultStatus'));

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && subscribed.length) requestWakeLock();
  });

  updateButtons();
  loadPresets().finally(refreshPreview);
}

init();
