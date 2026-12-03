'use strict';

// 안경 BLE 조사 도구 — 빌드 없는 정적 스크립트.
// 모든 단계 결과는 `result` 하나에 모아 JSON으로 복사·저장한다.

const TOOL_VERSION = '1.3.0';
const STORAGE_KEY = 'glasses-ble-probe.extraUuids';
const t0 = performance.now();
const DANHAI_SERVICE = '0000aa12-0000-1000-8000-00805f9b34fb';
const DANHAI_WRITE = '0000aa13-0000-1000-8000-00805f9b34fb';
const DANHAI_NOTIFY = '0000aa14-0000-1000-8000-00805f9b34fb';
const DANHAI_FILE = '0000aa15-0000-1000-8000-00805f9b34fb';

// ---------- 기본 optionalServices ----------
// Web Bluetooth는 여기 넣은 서비스만 볼 수 있다. 블록리스트 UUID는 크롬이 조용히 뺀다.
const DEFAULT_SERVICES = [
  // Genimiro 앱 분석에서 나온 서비스 (판별용)
  ['0000df11-0000-1000-8000-00805f9b34fb', 'Genimiro: CommandSdk 경로 (DF11)'],
  ['0000aa12-0000-1000-8000-00805f9b34fb', 'Genimiro: DanHai/EyeVue 경로 (AA12)'],
  ['6c657474-7563-6500-1000-800000000000', 'Genimiro: Chuanshi 경로'],
  ['6c657474-7563-65a0-1000-800000000000', 'Genimiro: Chuanshi 보조'],
  ['000056ff-0000-1000-8000-00805f9b34fb', 'Genimiro: SXR(JianYun) 경로'],
  ['000057ff-0000-1000-8000-00805f9b34fb', 'Genimiro: SXR(JianYun) 보조'],
  ['0000ffe9-0000-1000-8000-00805f9b34fb', 'Genimiro: SXR 보조(용도 미확인)'],
  ['0000fef5-0000-1000-8000-00805f9b34fb', 'Dialog SUOTA (OTA)'],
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
  [0xFFE5, 'CC254x 쓰기 / Genimiro SXR 보조'],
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
  [0xAE00, 'Jieli(JL) RCSP (Genimiro OTA)'],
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
  'df11': 'CommandSdk 서비스', 'df12': '명령 쓰기', 'df13': '명령 응답·이벤트', 'df14': '파일(AI 사진)',
  'aa12': 'DanHai 서비스', 'aa13': '명령 쓰기', 'aa14': '명령 응답·이벤트', 'aa15': '파일(AI 사진)',
  '56ff': 'SXR 서비스', '57ff': 'SXR 보조', '33f3': 'SXR 쓰기', '33f4': 'SXR 수신', '33f5': 'SXR 보조 쓰기', '33f6': 'SXR 보조 수신',
  'ae00': 'Jieli RCSP', 'ae01': 'RCSP 쓰기', 'ae02': 'RCSP notify', 'fef5': 'Dialog SUOTA',
};

// ---------- SDK 경로 판별 (앱 분석 결과) ----------
const PATHS = [
  { id: 'f03', services: ['0000df11-0000-1000-8000-00805f9b34fb'], label: 'CommandSdk 경로(AA 66 프레임)' },
  { id: 'danhai', services: [DANHAI_SERVICE], label: 'DanHai/EyeVue 경로(AB 55 프레임)' },
  { id: 'chuanshi', services: ['6c657474-7563-6500-1000-800000000000', '6c657474-7563-65a0-1000-800000000000'], label: 'Chuanshi 경로(43 53 프레임)' },
  { id: 'sxr', services: ['000056ff-0000-1000-8000-00805f9b34fb', '000057ff-0000-1000-8000-00805f9b34fb'], label: 'SXR(JianYun) 경로' },
];
const PATH_NONE_LABEL = '커스텀 서비스 없음 — 클래식 SPP 경로일 수 있음(웹으로는 못 봄)';
const JIELI_SERVICE = '0000ae00-0000-1000-8000-00805f9b34fb';

function detectPath(serviceUuids) {
  const found = new Set(serviceUuids);
  const matches = PATHS.filter((p) => p.services.some((u) => found.has(u)))
    .map((p) => ({ id: p.id, label: p.label, matchedServices: p.services.filter((u) => found.has(u)) }));
  const r = matches.length
    ? { id: matches[0].id, label: matches.map((m) => m.label).join(' + '), matches }
    : { id: 'none', label: PATH_NONE_LABEL, matches: [] };
  r.jieliRcsp = found.has(JIELI_SERVICE);
  return r;
}

// ---------- 알려진 프레임 해석 ----------
const F03_EVENTS = {
  2: '녹화 시간', 3: '착용 상태', 5: '제스처: 앞 스와이프', 6: '제스처: 뒤 스와이프', 7: '제스처: 탭',
  8: '제스처: 더블탭', 9: '제스처: 트리플탭', 11: '공장초기화 완료', 12: '용량', 13: '배터리', 26: '상태 동기화',
  27: '장치 상태', 28: '버전', 29: 'AI 대화 시작/취소', 30: '마이크 음성(Opus)', 31: '음성 취소', 36: 'Wi-Fi SSID',
  37: '미디어 개수', 42: '카메라 방향', 43: 'Wi-Fi IP', 44: 'EQ', 45: 'EQ', 46: '좌/우 제스처', 47: '좌/우 제스처',
  48: '좌/우 제스처', 49: '좌/우 제스처', 50: '좌/우 제스처', 52: '좌우 제스처 설정', 64: '볼륨', 66: '미디어 개수',
  86: '고객/프로젝트 코드',
};
const F03_COMMANDS = {
  12: '용량 조회', 13: '배터리 조회', 14: '사진 촬영', 15: '영상 시작', 16: '영상 종료', 21: '녹음', 26: '상태 동기화',
  27: '장치 상태', 28: '버전 조회', 37: '미디어 개수', 45: 'EQ 조회', 64: '볼륨 조회', 86: '고객/프로젝트 코드',
};
// DanHai/EyeVue(AA14) 안경→폰 이벤트 (앱 분석 3차 §3.6)
const DANHAI_EVENTS = {
  2: '녹화 경과 시간', 4: '착용 상태', 7: '제스처: 앞 스와이프', 8: '제스처: 뒤 스와이프', 9: '제스처: 탭',
  10: '사진 인식 시작(AI 사진)', 16: '제스처: 더블탭', 17: '제스처: 트리플탭', 20: '공장초기화 완료', 23: '배터리',
  37: 'Wi-Fi SSID', 64: '사진·미디어 수', 66: '사진·미디어 수', 69: '상태 동기화', 70: '마이크 음성(Opus)',
  73: '음성 취소', 81: 'AI 대화 취소', 83: '배터리', 84: 'ISP 상태', 85: '버전', 97: '카메라 방향',
  100: '고객 PID/VID', 105: '볼륨', 113: '음성비서 상태', 149: '지원 기능', 150: 'Wi-Fi OTA 결과',
  151: 'AI 대화 시작', 153: '음성 끝', 159: '음성 상태 보고',
};
// 버튼·사진·AI 관련 이벤트 — 신호 로그에서 ★로 눈에 띄게 표시
const DANHAI_KEY_EVENTS = new Set([4, 7, 8, 9, 10, 16, 17, 64, 66, 69, 73, 81, 151, 153]);
const DANHAI_COMMANDS = {
  23: '배터리 조회', 34: '사진 촬영', 35: '영상 시작', 36: '영상 종료', 64: '미디어 개수', 69: '상태 동기화',
  72: '상태 조회', 73: '음성인식 취소', 81: 'AI 음성 중단', 85: '버전 조회', 86: '음성인식 중지', 87: '음성인식 시작',
  100: '고객코드', 105: '볼륨 조회', 113: '음성비서 상태 조회', 149: '지원 기능 조회',
};
const DANHAI_SYNC_FLAGS = ['촬영중', '녹음중', '녹화중', '볼륨업', '볼륨다운', '플래그5', '플래그6', '재생/정지', '착용', '기타'];

function describeDanhai(cmd, p) {
  const be16 = () => (p.length >= 2 ? String((p[0] << 8) | p[1]) : null);
  switch (cmd) {
    case 23: return p.length >= 2 ? ((p[0] & 0x0F) * 10 + (p[1] & 0x0F)) + '%' + (p[2] === 1 ? ' 충전 중' : '') : null;
    case 83: return p.length >= 2 ? p[1] + '%' + (p[0] ? ' 충전 중' : '') : null;
    case 69: {
      if (!p.length) return null;
      const on = DANHAI_SYNC_FLAGS.filter((_, i) => p[i] === 1);
      return on.length ? on.join('·') : '모두 0';
    }
    case 85: return p.length >= 7 ? 'BT ' + p[0] + '.' + p[1] + '.' + p[2] + ', ISP ' + p[3] + '.' + p[4] + '.' + p[5] + ', 장치 ' + p[6] : null;
    case 113: return p.length ? '로컬 음성 ' + (p[0] & 1 ? '끔' : '켬') + ', AI 웨이크업 ' + (p[0] & 2 ? '끔' : '켬') : null;
    case 2: return be16() !== null ? be16() + '초' : null;
    case 64: case 66: return be16();
    case 37: case 100: return printable(p);
    case 159: return p.length >= 6 ? 'event ' + p[0] + ', codec ' + p[1] + ', frameBytes ' + p[2] + ', bitpool ' + p[3] + ', frameUs ' + ((p[4] << 8) | p[5]) : null;
    default: return null;
  }
}
const FILE_KINDS = { 0x97: '파일 시작', 0x98: '파일 데이터', 0x99: '파일 끝' };

function printable(bytes) {
  const t = toUtf8(bytes);
  return t && /^[\x20-\x7e -￿]*$/.test(t) ? t : null;
}

function danhaiSum(cmd, payload) {
  return (cmd + payload.reduce((sum, byte) => sum + byte, 0)) & 0xFF;
}

function buildDanhaiFrame(cmd, payload = []) {
  const len = payload.length + 2;
  if (len > 0xFFFF) throw new RangeError('DanHai payload가 너무 깁니다');
  const frame = new Uint8Array(4 + len);
  frame.set([0xAB, 0x55, len >> 8, len & 0xFF, cmd]);
  frame.set(payload, 5);
  frame[frame.length - 1] = danhaiSum(cmd, payload);
  return frame;
}

function describeF03(cmd, p) {
  switch (cmd) {
    case 13: return p.length ? p[0] + '%' + (p.length > 1 ? (p[1] === 1 ? ' 충전 중' : ' 충전 안 함') : '') : null;
    case 29: return p.length ? (p[0] === 1 ? '시작' : p[0] === 0 ? '취소' : null) : null;
    case 28: return p.length >= 7 ? 'BT ' + p[0] + '.' + p[1] + '.' + p[2] + ', ISP ' + p[3] + '.' + p[4] + '.' + p[5] + ', 장치 ' + p[6] : null;
    case 2: case 37: case 66: return p.length >= 2 ? String(u16(p, 0)) : null;
    case 3: return p.length ? (p[0] ? '착용' : '벗음') : null;
    case 26: return p.length >= 3 ? '녹음 ' + (p[1] ? '중' : '아님') + ', 녹화 ' + (p[2] ? '중' : '아님') : null;
    case 36: case 43: case 86: return printable(p);
    default: return null;
  }
}

// 반환: { proto, cmd, name, len, payload, note, warn } 또는 null (해석 못 함 — hex만 남긴다)
function decodeFrame(charUuid, bytes, direction) {
  const short = shortUuid(charUuid);
  const b = bytes;
  // Jieli RCSP: FE DC BA <flag> <opCode> <lenBE16> <payload> EF
  // flag bit7 = 명령(1)/응답(0), bit6 = 응답 필요. 명령 payload = [sn, ...], 응답 payload = [status, sn, ...]
  if (b.length >= 8 && b[0] === 0xFE && b[1] === 0xDC && b[2] === 0xBA) {
    const flag = b[3];
    const len = (b[5] << 8) | b[6];
    const isCmd = !!(flag & 0x80);
    const end = b.length - 1;
    const p = b.slice(7, b[end] === 0xEF ? end : b.length);
    const r = { proto: 'RCSP', cmd: b[4], name: (isCmd ? '명령' : '응답') + (flag & 0x40 ? '·응답요청' : ''), len, payload: toHex(p) };
    if (isCmd && p.length) r.note = 'sn ' + p[0];
    else if (!isCmd && p.length >= 2) r.note = 'status ' + p[0] + ', sn ' + p[1];
    const warns = [];
    if (b[end] !== 0xEF) warns.push('끝 바이트 EF 없음(조각일 수 있음)');
    if (len !== p.length) warns.push('길이 불일치(실제 ' + p.length + ')');
    if (warns.length) r.warn = warns.join(', ');
    return r;
  }
  // 파일 채널 (DF14 / AA15): b[2]=종류, b[3..4]=길이 LE
  if ((short === 'df14' || short === 'aa15') && b.length >= 5 && FILE_KINDS[b[2]]) {
    return { proto: short.toUpperCase(), cmd: b[2], name: FILE_KINDS[b[2]], len: b[3] | (b[4] << 8), payloadLength: b.length - 5 };
  }
  // CommandSdk: AA 66 <cmd> <lenLE16> <payload>
  if (b.length >= 5 && b[0] === 0xAA && b[1] === 0x66) {
    const cmd = b[2];
    const len = b[3] | (b[4] << 8);
    const p = b.slice(5);
    const r = { proto: 'AA66', cmd, name: (direction === 'out' ? F03_COMMANDS : F03_EVENTS)[cmd] || null, len, payload: toHex(p) };
    if (direction !== 'out') r.note = describeF03(cmd, p);
    if (len !== p.length) r.warn = '길이 불일치(실제 ' + p.length + ')';
    return r;
  }
  // DanHai: AB 55(보냄) / AC 55(응답) <lenBE16> <cmd> <payload> <sum8>
  if ((b[0] === 0xAB || b[0] === 0xAC) && b[1] === 0x55) {
    const proto = b[0] === 0xAB ? 'AB55' : 'AC55';
    if (b.length < 6) return { proto, len: b.length >= 4 ? (b[2] << 8) | b[3] : null, valid: false, warn: '프레임이 너무 짧음' };
    const len = (b[2] << 8) | b[3];
    const cmd = b[4];
    const p = b.slice(5, -1);
    const warns = [];
    if (len + 4 !== b.length) warns.push('길이 불일치(cmd·체크섬 포함 실제 ' + (b.length - 4) + ')');
    if (danhaiSum(cmd, p) !== b[b.length - 1]) warns.push('체크섬 불일치');
    const r = { proto, cmd, name: (proto === 'AB55' ? DANHAI_COMMANDS : DANHAI_EVENTS)[cmd] || null, len, payload: toHex(p), valid: !warns.length };
    if (proto === 'AC55' && r.valid) r.note = describeDanhai(cmd, p);
    if (warns.length) r.warn = warns.join(', ');
    return r;
  }
  // Chuanshi: 43 53 C0 01 <lenLE16> 00 00 <cmd> <plen> <payload>
  if (b.length >= 10 && b[0] === 0x43 && b[1] === 0x53) {
    const p = b.slice(10);
    const r = { proto: '4353', cmd: b[8], name: null, len: b[9], payload: toHex(p) };
    if (b[9] !== p.length) r.warn = '길이 불일치(실제 ' + p.length + ')';
    return r;
  }
  return null;
}

function safeDecode(charUuid, bytes, direction) {
  try { return decodeFrame(charUuid, bytes, direction); } catch (e) { return null; }
}

function formatDecoded(d) {
  let s = d.proto;
  if (d.cmd !== undefined) s += ' cmd 0x' + d.cmd.toString(16).toUpperCase().padStart(2, '0') + '(' + d.cmd + ')';
  if (d.name) s += ' ' + d.name;
  if (d.len !== null) s += ' len ' + d.len;
  if (d.payload !== undefined) s += d.payload ? ' [' + d.payload + ']' : ' []';
  if (d.payloadLength !== undefined) s += ' (데이터 ' + d.payloadLength + 'B)';
  if (d.note) s += ' = ' + d.note;
  if (d.warn) s += ' ⚠ ' + d.warn;
  return s;
}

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
  detectedPath: null,
  servicesNotFound: [],
  reads: [],
  subscriptions: [],
  initRuns: [],
  batteryTests: [],
  audioStream: { note: '오디오 데이터는 넣지 않음(요약만)', totalFrames: 0, sessions: [], lastT: null, notBuffered: 0, decode: null },
  writeTimeouts: [],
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
let writeSession = null;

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
    case '2a19': return bytes.length ? '배터리 ' + bytes[0] + '%' : '빈 값 — 정상입니다. 이 안경은 표준 배터리 항목을 비워 둡니다(배터리는 명령 채널 조회로 확인).';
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
  const wasConnected = isConnected();
  for (let attempt = 1; attempt <= 3; attempt++) {
    setStatus('s1status', '연결 중… (' + attempt + '/3)');
    try {
      server = await device.gatt.connect();
      if (!wasConnected) writeSession = { chain: Promise.resolve(), lastEnd: -Infinity, paused: false };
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
  if (writeSession?.paused && isConnected()) device.gatt.disconnect();
  await stopNotifications(false);
  charEntries = [];
  const ok = await connect();
  if (ok) setStatus('s1status', '다시 연결됨. 2단계부터 다시 누르세요.', 'ok');
  updateButtons();
}

function onDisconnected() {
  if (isConnected()) return;
  writeSession = null;
  result.connections.push({ t: nowMs(), at: new Date().toISOString(), event: 'disconnected' });
  result.signalLog.push({ t: nowMs(), at: new Date().toISOString(), type: 'disconnected' });
  appendLogLine(fmtT(nowMs()) + ' ⚠ 연결 끊김');
  setStatus('s1status', '연결이 끊겼습니다. "다시 연결"을 누르세요.', 'err');
  stopNotifications(false);
  releaseWakeLock();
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
  writeSession = null;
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
  showPath(null);

  let services;
  try {
    services = await server.getPrimaryServices();
  } catch (e) {
    logError('getPrimaryServices', e);
    if (e.name === 'NotFoundError') showPath(detectPath([]));
    setStatus('s2status', '서비스 목록 실패: ' + e.message + (e.name === 'NotFoundError' ? '\n찾는 UUID 목록에 안경 서비스가 없을 수 있습니다. 추가 UUID를 넣고 1단계를 다시 하세요.' : ''), 'err');
    refreshPreview();
    return;
  }

  showPath(detectPath(services.map((x) => x.uuid)));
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

function showPath(path) {
  result.detectedPath = path;
  const box = $('pathResult');
  if (!path) { box.hidden = true; renderPresets(); return; }
  let text = '판별 결과: ' + path.label;
  if (path.jieliRcsp) text += '\n참고: Jieli RCSP(0xAE00)가 보입니다 — Jieli 칩. 해당 notify는 RCSP 형식으로 해석해 표시합니다.';
  box.textContent = text;
  box.className = 'pathResult' + (path.id === 'none' ? ' none' : '');
  box.hidden = false;
  renderPresets();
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
let notificationsBusy = false;

async function startNotifications() {
  if (notificationsBusy) return;
  if (!isConnected()) { setStatus('s4status', '연결되어 있지 않습니다.', 'err'); return; }
  const targets = charEntries.filter((c) => c.props.includes('notify') || c.props.includes('indicate'));
  if (!targets.length) { setStatus('s4status', '알림(notify/indicate) 항목이 없습니다. 2단계 결과를 확인하세요.', 'err'); return; }
  const danhaiTargets = [DANHAI_NOTIFY, DANHAI_FILE].map((uuid) => findEntry(DANHAI_SERVICE, uuid)).filter((entry) => targets.includes(entry));
  notificationsBusy = true;
  updateButtons();
  try {
    await stopNotifications(false);
    await subscribeEntries([...danhaiTargets, ...targets.filter((c) => !danhaiTargets.includes(c))]);
  } finally {
    notificationsBusy = false;
    updateButtons();
  }
}

async function subscribeEntries(targets, required = false) {
  const session = writeSession;
  let ok = 0;
  for (const entry of targets) {
    if (session !== writeSession || !isConnected()) throw new Error('연결이 끊겼습니다. 연결을 다시 하세요.');
    if (hasSubscription(entry)) { ok++; continue; }
    const sub = { t: nowMs(), service: entry.svcUuid, characteristic: entry.uuid, ok: false, error: null };
    result.subscriptions.push(sub);
    const handler = (ev) => onNotify(entry, ev.target.value);
    try {
      entry.ch.addEventListener('characteristicvaluechanged', handler);
      await entry.ch.startNotifications();
      if (session !== writeSession || !isConnected()) throw new Error('연결이 끊겼습니다. 연결을 다시 하세요.');
      subscribed.push({ entry, handler });
      sub.ok = true;
      ok++;
    } catch (e) {
      entry.ch.removeEventListener('characteristicvaluechanged', handler);
      sub.error = e.name + ': ' + e.message;
      logError('startNotifications', e, { service: entry.svcUuid, characteristic: entry.uuid });
      if (required) throw e;
    }
  }
  result.signalLog.push({ t: nowMs(), at: new Date().toISOString(), type: 'subscribed', count: ok });
  appendLogLine(fmtT(nowMs()) + ' 구독 시작: ' + ok + '/' + targets.length + '개');
  setStatus('s4status', targets.length + '개 중 ' + ok + '개 구독 중. 동작 버튼을 누른 뒤 안경을 조작하세요.', ok ? 'ok' : 'err');
  requestWakeLock();
  refreshPreview();
}

function hasSubscription(entry) {
  return subscribed.some((s) => s.entry.svcUuid === entry.svcUuid && s.entry.uuid === entry.uuid);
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
  const decoded = safeDecode(entry.uuid, bytes, 'in');
  if (entry.uuid === DANHAI_NOTIFY && isAudioFrame(decoded)) { onAudioFrame(entry, bytes, t); return; }
  if (decoded) rec.decoded = decoded;
  const key = entry.uuid === DANHAI_NOTIFY && decoded?.valid && DANHAI_KEY_EVENTS.has(decoded.cmd);
  if (key) rec.key = true;
  if (activeMarker) {
    rec.step = activeMarker;
    markerCounts[activeMarker] = (markerCounts[activeMarker] || 0) + 1;
    updateMarkerCount(activeMarker);
  }
  result.signalLog.push(rec);
  batteryNotify?.(rec);
  signalCount++;
  $('signalCount').textContent = '받은 신호 ' + signalCount + '개';
  appendLogLine(fmtT(t) + (key ? ' ★' : ' ') + (shortUuid(entry.uuid) ? '0x' + shortUuid(entry.uuid).toUpperCase() : entry.uuid.slice(0, 8)) + ' ← ' + rec.hex +
    (decoded ? '  ⟨' + formatDecoded(decoded) + '⟩' : ''));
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
// ---------- 쓰기 금지 항목 ----------
// Jieli RCSP(AE00/AE01)와 Dialog SUOTA(FEF5)는 펌웨어 업데이트(OTA) 전용이고, RCSP는 네이티브 챌린지-응답 인증이 있다.
// 잘못 쓰면 안경 펌웨어를 망칠 수 있어 화면·수동 입력 모두 막는다.
const WRITE_BLOCKED_SERVICES = {
  '0000ae00-0000-1000-8000-00805f9b34fb': 'Jieli RCSP(AE00)는 펌웨어 업데이트(OTA)·인증 전용입니다. 잘못 쓰면 안경이 고장 날 수 있어 막아 두었습니다.',
  '0000fef5-0000-1000-8000-00805f9b34fb': 'Dialog SUOTA(FEF5)는 펌웨어 업데이트(OTA) 전용입니다. 잘못 쓰면 안경이 고장 날 수 있어 막아 두었습니다.',
};
const WRITE_BLOCKED_CHARS = {
  '0000ae01-0000-1000-8000-00805f9b34fb': WRITE_BLOCKED_SERVICES['0000ae00-0000-1000-8000-00805f9b34fb'],
};

function writeBlockReason(entry) {
  return WRITE_BLOCKED_SERVICES[entry.svcUuid] || WRITE_BLOCKED_CHARS[entry.uuid] || null;
}

function writableEntries() {
  return charEntries.filter((c) => c.props.includes('write') || c.props.includes('writeWithoutResponse'));
}

function allowedWritableEntries() {
  return writableEntries().filter((c) => !writeBlockReason(c));
}

function fillWriteTargets() {
  const sel = $('writeTarget');
  sel.textContent = '';
  const list = writableEntries();
  const blocked = list.filter((c) => writeBlockReason(c));
  if (!list.length) {
    sel.appendChild(new Option('(쓰기 가능한 항목 없음)', ''));
  } else if (!allowedWritableEntries().length) {
    sel.appendChild(new Option('(보낼 수 있는 항목 없음)', ''));
  }
  list.forEach((c) => {
    const reason = writeBlockReason(c);
    const opt = new Option((reason ? '⛔ 쓰기 금지 · ' : '') + uuidLabel(c.svcUuid) + ' / ' + uuidLabel(c.uuid) +
      ' [' + c.props.filter((p) => p.startsWith('write')).join(',') + ']', c.key);
    if (reason) opt.disabled = true;
    sel.appendChild(opt);
  });
  const first = allowedWritableEntries()[0];
  sel.value = first ? first.key : '';
  const note = $('blockedNote');
  if (blocked.length) {
    note.textContent = '⛔ 쓰기 금지 ' + blocked.length + '개: ' +
      blocked.map((c) => uuidLabel(c.svcUuid) + ' / ' + uuidLabel(c.uuid)).join(', ') + '\n' +
      Array.from(new Set(blocked.map(writeBlockReason))).join('\n');
    note.hidden = false;
  } else {
    note.hidden = true;
  }
  updatePresetWarn();
}

const WRITE_GAP_MS = 50;
const WRITE_TIMEOUT_MS = 3000;
const WRITE_PAUSED_MESSAGE = '쓰기 응답이 3초 안에 오지 않아 쓰기를 멈췄습니다. 연결을 다시 하세요.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function writeModeFor(entry, selected = 'auto') {
  if (entry.uuid === DANHAI_WRITE) return 'with';
  if (selected === 'auto') return entry.props.includes('write') ? 'with' : 'without';
  return selected;
}

async function doWrite(entry, bytes, mode) {
  if (entry.uuid === DANHAI_WRITE) {
    await entry.ch.writeValueWithResponse(bytes);
  } else if (mode === 'with') {
    if (entry.ch.writeValueWithResponse) await entry.ch.writeValueWithResponse(bytes);
    else await entry.ch.writeValue(bytes);
  } else {
    await entry.ch.writeValueWithoutResponse(bytes);
  }
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error(WRITE_PAUSED_MESSAGE);
      e.name = 'WriteTimeout';
      reject(e);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function checkWriteSession(session, entry) {
  if (!session || session !== writeSession || !isConnected() || !charEntries.includes(entry)) {
    throw new Error('연결이 바뀌었습니다. 연결과 2단계 항목을 다시 확인하세요.');
  }
  if (session.paused) throw new Error(WRITE_PAUSED_MESSAGE);
}

function writeBytes(entry, bytes, command, notBefore = 0) {
  const session = writeSession;
  Object.assign(command, {
    id: result.commands.length + 1, queuedT: nowMs(), service: entry.svcUuid, characteristic: entry.uuid,
    hex: toHex(bytes), mode: writeModeFor(entry, command.mode), ok: false, error: null,
  });
  const decoded = safeDecode(entry.uuid, bytes, 'out');
  if (decoded) command.decoded = decoded;
  result.commands.push(command);
  const job = (session?.chain || Promise.resolve()).then(async () => {
    const reason = writeBlockReason(entry);
    if (reason) throw new Error(reason);
    if (entry.uuid === DANHAI_WRITE && decoded?.proto === 'AB55' && !decoded.valid) throw new Error(decoded.warn);
    checkWriteSession(session, entry);
    const next = Math.max(notBefore, session.lastEnd + WRITE_GAP_MS);
    while (performance.now() < next) await sleep(Math.ceil(next - performance.now()));
    checkWriteSession(session, entry);
    command.t = nowMs();
    command.at = new Date().toISOString();
    const info = { commandId: command.id, service: command.service, characteristic: command.characteristic, hex: command.hex };
    result.signalLog.push({ ...info, t: command.t, at: command.at, type: 'write', decoded: command.decoded });
    appendLogLine(fmtT(command.t) + ' → 쓰기 제출 ' + command.hex + (decoded ? '  ⟨' + formatDecoded(decoded) + '⟩' : ''));
    try {
      await withTimeout(doWrite(entry, bytes, command.mode), WRITE_TIMEOUT_MS);
      command.doneT = nowMs();
      command.doneAt = new Date().toISOString();
      command.ok = true;
      const attResponse = command.mode === 'with';
      result.signalLog.push({ ...info, t: command.doneT, at: command.doneAt, type: 'write-complete', attResponse });
      appendLogLine(fmtT(command.doneT) + (attResponse ? ' ✓ ATT 쓰기 완료 ' : ' ✓ 쓰기 완료 ') + command.hex);
    } catch (e) {
      if (e.name === 'WriteTimeout') {
        session.paused = true;
        const timeout = { ...info, t: nowMs(), at: new Date().toISOString() };
        result.writeTimeouts.push(timeout);
        result.signalLog.push({ ...timeout, type: 'write-timeout' });
        appendLogLine(fmtT(timeout.t) + ' ⚠ ' + command.hex + ' ' + WRITE_PAUSED_MESSAGE);
        if (session === writeSession) {
          setStatus('s1status', WRITE_PAUSED_MESSAGE, 'err');
          updateButtons();
        }
      }
      throw e;
    } finally {
      session.lastEnd = performance.now();
    }
  }).catch((e) => {
    command.error = e.name + ': ' + e.message;
    throw e;
  });
  if (session) session.chain = job.catch(() => {});
  return job;
}

// ---------- 안전 초기화 (조회 명령만, presets.json initSequences) ----------
let initSequences = {};
let initRunning = false;
let batteryRunning = false;
let batteryNotify = null;

function probeBusy() {
  return initRunning || batteryRunning;
}

function initSequenceFor(path) {
  if (!path) return null;
  const m = path.matches.find((x) => x.id === 'danhai' && initSequences[x.id]) ||
    path.matches.find((x) => initSequences[x.id]);
  return m ? { pathId: m.id, seq: initSequences[m.id] } : null;
}

function updateInitButton() {
  const btn = $('btnSafeInit');
  const found = initSequenceFor(result.detectedPath);
  const canProbe = isConnected() && !writeSession?.paused && !probeBusy() && !notificationsBusy;
  btn.disabled = !canProbe || !found || !findEntry(found.seq.service, found.seq.write);
  $('btnBatteryTest').disabled = !canProbe || !findEntry(DANHAI_SERVICE, DANHAI_WRITE);
  const hint = $('safeInitHint');
  if (!result.detectedPath) hint.textContent = '2단계에서 경로가 판별되면 켜집니다.';
  else if (!found) hint.textContent = '판별된 경로(' + result.detectedPath.label + ')에는 안전 초기화 순서가 없습니다.';
  else hint.textContent = (PATH_TITLES[found.pathId] || found.pathId) + ': ' + found.seq.steps.map((s) => s.name).join(' → ');
}

async function prepareDanhaiNotifications(uuids) {
  const entries = uuids.map((uuid) => {
    const entry = findEntry(DANHAI_SERVICE, uuid);
    if (!entry?.props.includes('notify')) throw new Error('알림 항목(0x' + shortUuid(uuid).toUpperCase() + ')을 찾지 못했습니다. 2단계를 다시 하세요.');
    return entry;
  });
  if (entries.every(hasSubscription)) return;
  if (entries[1] && hasSubscription(entries[1]) && !hasSubscription(entries[0])) await stopNotifications(false);
  await subscribeEntries(entries, true);
}

function isDanhaiNotify(record, cmd) {
  return record.type === 'notify' && record.characteristic === DANHAI_NOTIFY &&
    record.decoded?.proto === 'AC55' && record.decoded.valid && record.decoded.cmd === cmd;
}

function collectInitNotifications(run, signals) {
  if (run.path !== 'danhai') {
    run.responses = signals.filter((record) => record.type === 'notify');
    return;
  }
  const stepIds = new Set(run.steps.map((step) => step.id));
  const sentQueries = new Map();
  for (const record of signals) {
    if (record.type === 'write' && stepIds.has(record.commandId) && record.decoded?.proto === 'AB55') {
      sentQueries.set(record.decoded.cmd, record.commandId);
    }
    if (isDanhaiNotify(record, 0x45)) {
      run.stateEvents.push({ ...record, queryCommandId: sentQueries.get(0x45) });
    } else if ([0x95, 0x64].some((cmd) => isDanhaiNotify(record, cmd))) {
      const commandId = sentQueries.get(record.decoded.cmd);
      if (commandId) run.responses.push({ ...record, commandId });
    }
  }
}

async function runSafeInit() {
  if (probeBusy() || notificationsBusy) return;
  const found = initSequenceFor(result.detectedPath);
  if (!found || !isConnected()) { setStatus('initStatus', '판별된 경로가 없거나 연결되어 있지 않습니다.', 'err'); return; }
  const { pathId, seq } = found;
  let entry = null;
  try { entry = findEntry(seq.service, seq.write); } catch (e) { /* 아래에서 안내 */ }
  if (!entry) { setStatus('initStatus', '쓰기 항목(' + seq.write + ')을 찾지 못했습니다. 2단계를 다시 하세요.', 'err'); return; }
  if (writeBlockReason(entry)) { setStatus('initStatus', writeBlockReason(entry), 'err'); return; }
  const steps = seq.steps.filter((s) => s.safe === true);
  const msg = '안전 초기화: 아래 조회 명령 ' + steps.length + '개를 차례로 보냅니다.\n(안경 상태를 바꾸는 명령은 없습니다)\n\n' +
    steps.map((s, i) => (i + 1) + '. ' + s.name + '  ' + toHex(parseHex(s.hex))).join('\n');
  if (!window.confirm(msg)) { setStatus('initStatus', '취소했습니다.'); return; }

  initRunning = true;
  updateButtons();
  const session = writeSession;
  let run;
  let signalStart;
  try {
    await session?.chain;
    checkWriteSession(session, entry);
    const notifyUuids = (seq.notify || []).map((u) => canonicalUuid(u));
    if (pathId === 'danhai') {
      await prepareDanhaiNotifications(notifyUuids);
    } else if (notifyUuids.some((u) => !subscribed.some((s) => s.entry.uuid === u))) {
      setStatus('initStatus', '응답을 받기 위해 신호 구독부터 시작합니다…');
      await startNotifications();
    }
    checkWriteSession(session, entry);
    const start = performance.now();
    signalStart = result.signalLog.length;
    run = { path: pathId, t: nowMs(), at: new Date().toISOString(), steps: [], responses: [] };
    if (pathId === 'danhai') run.stateEvents = [];
    result.initRuns.push(run);
    addMarker('안전 초기화 (' + pathId + ')');
    const gap = seq.intervalMs || 0;
    let target = start + gap;
    for (let i = 0; i < steps.length; i++) {
      checkWriteSession(session, entry);
      const s = steps[i];
      const step = { name: s.name, preset: '안전 초기화: ' + s.name, level: 'safe' };
      run.steps.push(step);
      setStatus('initStatus', '보내는 중… ' + (i + 1) + '/' + steps.length + ' ' + s.name);
      try {
        await writeBytes(entry, parseHex(s.hex), step, target);
      } catch (e) {
        logError('safeInit', e, { step: s.name, hex: step.hex });
        if (e.name === 'WriteTimeout' || session.paused) throw e;
      }
      target = Math.max(start + (i + 2) * gap, t0 + (step.t ?? nowMs()) + gap);
    }
    await sleep(1500);
    checkWriteSession(session, entry);
    collectInitNotifications(run, result.signalLog.slice(signalStart));
    const okCount = run.steps.filter((s) => s.ok).length;
    const events = run.stateEvents?.length ? ', 상태 동기화 이벤트 ' + run.stateEvents.length + '개' : '';
    setStatus('initStatus', '안전 초기화 끝: 쓰기 완료 ' + okCount + '/' + steps.length + '개, 알림 응답 ' + run.responses.length + '개' + events + '.', okCount === steps.length ? 'ok' : 'err');
  } catch (e) {
    if (run) {
      run.error = e.name + ': ' + e.message;
      collectInitNotifications(run, result.signalLog.slice(signalStart));
    }
    throw e;
  } finally {
    if (run) run.endT = nowMs();
    initRunning = false;
    updateButtons();
    refreshPreview();
  }
}

async function runBatteryTest() {
  if (probeBusy() || notificationsBusy) return;
  const entry = findEntry(DANHAI_SERVICE, DANHAI_WRITE);
  if (!entry) throw new Error('DanHai 쓰기 항목(AA13)을 찾지 못했습니다. 2단계를 다시 하세요.');
  const session = writeSession;
  checkWriteSession(session, entry);
  batteryRunning = true;
  updateButtons();
  const test = { preset: '배터리 단독 시험', level: 'safe', response: null };
  result.batteryTests.push(test);
  let timer;
  try {
    setStatus('batteryStatus', '배터리 응답 구독을 준비 중…');
    await session.chain;
    checkWriteSession(session, entry);
    await prepareDanhaiNotifications([DANHAI_NOTIFY]);
    checkWriteSession(session, entry);
    const response = new Promise((resolve) => {
      batteryNotify = (rec) => {
        if (session !== writeSession || test.t === undefined || test.response) return;
        if (![0x17, 0x53].some((cmd) => isDanhaiNotify(rec, cmd)) || !rec.decoded.note) return;
        test.response = { ...rec, afterAtt: test.ok };
        resolve(test.response);
      };
    });
    await writeBytes(entry, buildDanhaiFrame(0x17, [0]), test);
    setStatus('batteryStatus', 'ATT 쓰기 완료. 배터리 알림을 기다리는 중…');
    const noResponse = new Promise((resolve) => { timer = setTimeout(() => resolve(null), 3000); });
    const received = await Promise.race([response, noResponse]);
    checkWriteSession(session, entry);
    if (received) {
      setStatus('batteryStatus', 'ATT 쓰기 완료 · 배터리 ' + received.decoded.note + ' (' + received.hex + ')', 'ok');
    } else {
      setStatus('batteryStatus', 'ATT 쓰기는 완료됐지만 3초 안에 배터리 알림이 오지 않았습니다.', 'err');
    }
  } catch (e) {
    test.error = e.name + ': ' + e.message;
    throw e;
  } finally {
    clearTimeout(timer);
    batteryNotify = null;
    batteryRunning = false;
    updateButtons();
    refreshPreview();
  }
}

function findEntry(serviceUuid, charUuid) {
  const s = canonicalUuid(resolveServiceUuid(parseUuidInput(serviceUuid)));
  const c = canonicalUuid(window.BluetoothUUID ? BluetoothUUID.getCharacteristic(parseUuidInput(charUuid)) : charUuid);
  return charEntries.find((e) => e.svcUuid === s && e.uuid === c);
}

// 프리셋을 고른 뒤 항목·값을 바꾸지 않았을 때만 그 프리셋으로 본다 (주의 등급 판단용).
let pendingPreset = null;

function currentPreset(entry, hex) {
  if (pendingPreset && pendingPreset.key === entry.key && pendingPreset.hex === hex) return pendingPreset.preset;
  // 손으로 입력했어도 프리셋과 같은 항목·값이면 그 등급(주의 확인 두 번)을 따른다
  return presetList.find((p) => {
    try { return findEntry(p.service, p.characteristic) === entry && toHex(parseHex(p.hex)) === hex; } catch (e) { return false; }
  }) || null;
}

async function sendCommand() {
  if (probeBusy() || notificationsBusy) return;
  const sel = $('writeTarget');
  const entry = charEntries.find((c) => c.key === sel.value);
  if (!entry) { setStatus('s5status', '보낼 항목을 고르세요.', 'err'); return; }
  if (writeBlockReason(entry)) { setStatus('s5status', '⛔ 쓰기 금지: ' + writeBlockReason(entry), 'err'); return; }
  let bytes;
  try { bytes = parseHex($('writeHex').value); } catch (e) { setStatus('s5status', 'hex 오류: ' + e.message, 'err'); return; }
  const mode = writeModeFor(entry, $('writeMode').value);
  const hex = toHex(bytes);
  const preset = currentPreset(entry, hex);
  const caution = preset && preset.level === 'caution';
  const decoded = safeDecode(entry.uuid, bytes, 'out');
  const label = uuidLabel(entry.svcUuid) + ' / ' + uuidLabel(entry.uuid);
  const msg = (caution ? '⚠ [주의 명령] ' + preset.name + '\n안경 상태가 바뀝니다.\n\n' : preset ? '[안전] ' + preset.name + '\n\n' : '') +
    '이 명령을 안경에 보낼까요?\n\n항목: ' + label + '\n값: ' + hex + ' (' + bytes.length + '바이트)' +
    (decoded ? '\n해석: ' + formatDecoded(decoded) : '') + '\n방식: ' +
    (mode === 'with' ? '응답 받기' : '응답 없이') + '\n\n⚠ 안경 설정이 바뀌거나 초기화될 수 있습니다.';
  if (!window.confirm(msg)) {
    setStatus('s5status', '취소했습니다.');
    return;
  }
  if (caution && !window.confirm('한 번 더 확인합니다.\n\n"' + preset.name + '" 명령을 정말 보낼까요?\n(되돌릴 수 없을 수 있습니다)')) {
    setStatus('s5status', '취소했습니다.');
    return;
  }
  if (!isConnected()) { setStatus('s5status', '연결되어 있지 않습니다.', 'err'); return; }

  const cmd = { mode, preset: preset ? preset.name : null, level: preset ? preset.level : 'manual' };
  try {
    await writeBytes(entry, bytes, cmd);
    setStatus('s5status', (mode === 'with' ? 'ATT 쓰기 완료' : '쓰기 완료') + ' (' + (cmd.doneT - cmd.t) + 'ms). 응답 신호는 4단계 로그에 보입니다' +
      (subscribed.length ? '.' : ' — 지금은 구독 중이 아니니 4단계 "신호 구독 시작"을 먼저 하면 응답을 볼 수 있습니다.'), 'ok');
  } catch (e) {
    logError('write', e, { service: entry.svcUuid, characteristic: entry.uuid, hex });
    setStatus('s5status', '보내기 실패: ' + e.message, 'err');
  }
  if (cmd.ok && $('readAfter').checked && entry.props.includes('read')) {
    const r = await readOne(entry, 'after-write');
    cmd.readBack = r.error ? { error: r.error } : { hex: r.hex, ascii: r.ascii };
  }
  refreshPreview();
}

// ---------- 프리셋 ----------
// presets.json 항목: { name, path, level: "safe"|"caution", service, characteristic, hex, withResponse?, note? }
let presetList = [];
const PATH_TITLES = { f03: 'CommandSdk (DF11)', danhai: 'DanHai/EyeVue (AA12)', chuanshi: 'Chuanshi', sxr: 'SXR (JianYun)' };

async function loadPresets() {
  try {
    const res = await fetch('presets.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    presetList = Array.isArray(data) ? data : (data.presets || []);
    initSequences = (!Array.isArray(data) && data.initSequences) || {};
    result.presets = { count: presetList.length, version: data.version || null };
  } catch (e) {
    presetList = [];
    result.presets = { error: e.message };
    $('presets').textContent = 'presets.json을 불러오지 못했습니다: ' + e.message;
    return;
  }
  renderPresets();
  updateInitButton();
}

function presetEnabled(p) {
  const path = result.detectedPath;
  return !!(path && isConnected() && path.matches.some((m) => m.id === p.path));
}

function renderPresets() {
  const box = $('presets');
  if (!box || result.presets === null || result.presets.error) return;
  box.textContent = '';
  if (!presetList.length) {
    box.textContent = '아직 등록된 명령이 없습니다.';
    return;
  }
  const path = result.detectedPath;
  box.appendChild(el('p', 'small muted', !path
    ? '2단계에서 경로가 판별되면 맞는 명령만 켜집니다.'
    : path.id === 'none' ? '판별된 경로가 없어 모든 명령이 꺼져 있습니다.' : '판별된 경로(' + path.label + ')의 명령만 켜집니다.'));
  const groups = {};
  presetList.forEach((p) => { (groups[p.path] = groups[p.path] || []).push(p); });
  Object.keys(groups).forEach((pathId) => {
    box.appendChild(el('div', 'presetGroup', PATH_TITLES[pathId] || pathId));
    groups[pathId].forEach((p) => {
      const caution = p.level === 'caution';
      const b = el('button', 'preset ' + (caution ? 'caution' : 'safe'));
      b.type = 'button';
      b.appendChild(el('span', 'lvl', caution ? '주의' : '안전'));
      b.appendChild(document.createTextNode(' ' + (p.name || p.hex)));
      if (p.note) b.title = p.note;
      b.disabled = !presetEnabled(p);
      b.addEventListener('click', () => applyPreset(p));
      box.appendChild(b);
    });
  });
}

function applyPreset(p) {
  let entry = null;
  try { entry = findEntry(p.service, p.characteristic); } catch (e) { /* 아래에서 안내 */ }
  if (entry && writeBlockReason(entry)) { setStatus('s5status', '⛔ 쓰기 금지: ' + writeBlockReason(entry), 'err'); return; }
  if (!entry) {
    setStatus('s5status', '"' + p.name + '"의 항목(' + p.service + ' / ' + p.characteristic + ')을 찾지 못했습니다. 2단계를 먼저 하거나, 추가 UUID에 서비스를 넣고 1단계부터 다시 하세요.', 'err');
    return;
  }
  let hex;
  try { hex = toHex(parseHex(p.hex)); } catch (e) { setStatus('s5status', '프리셋 hex 오류: ' + e.message, 'err'); return; }
  $('writeTarget').value = entry.key;
  $('writeHex').value = hex;
  pendingPreset = { preset: p, key: entry.key, hex };
  if (p.withResponse === true) $('writeMode').value = 'with';
  else if (p.withResponse === false) $('writeMode').value = 'without';
  else $('writeMode').value = 'auto';
  updatePresetWarn();
  setStatus('s5status', '"' + p.name + '" 값을 채웠습니다. 확인 후 "보내기"를 누르세요.' + (p.note ? '\n메모: ' + p.note : ''));
}

function updatePresetWarn() {
  const warn = $('presetWarn');
  const entry = charEntries.find((c) => c.key === $('writeTarget').value);
  const mode = $('writeMode');
  const danhaiWrite = entry?.uuid === DANHAI_WRITE;
  if (danhaiWrite) mode.value = 'with';
  else if (mode.disabled) mode.value = 'auto';
  mode.disabled = danhaiWrite;
  let hex = null;
  try { hex = toHex(parseHex($('writeHex').value)); } catch (e) { /* 무시 */ }
  const p = entry && hex ? currentPreset(entry, hex) : null;
  if (p && p.level === 'caution') {
    warn.textContent = '⚠ 주의 명령: "' + p.name + '" — 안경 상태가 바뀝니다(예: 사진이 찍힘). 보낼 때 확인창이 두 번 뜹니다.';
    warn.hidden = false;
  } else {
    warn.hidden = true;
  }
}

// ---------- 마이크 음성 스트림 (DanHai cmd 0x46 = 16kHz 모노 20ms Opus, 40바이트 패킷) ----------
// 신호 로그에는 시작·끝 요약만 남기고, 패킷은 메모리에만 둔다(결과 JSON에는 오디오를 넣지 않는다).
const STREAM_GAP_MS = 1000;
const AUDIO_MAX_FRAMES = 30000; // 약 10분
const audioFrames = [];
let streamSession = null;
let streamTimer = null;
let streamUiTimer = null;

function isAudioFrame(d) {
  return !!(d && d.valid && d.proto === 'AC55' && d.cmd === 0x46);
}

function onAudioFrame(entry, bytes, t) {
  const st = result.audioStream;
  st.totalFrames++;
  st.lastT = t;
  if (audioFrames.length < AUDIO_MAX_FRAMES) audioFrames.push(bytes.slice(5, -1));
  else st.notBuffered++;
  if (!streamSession) {
    streamSession = { startT: t, endT: t, frames: 0, characteristic: entry.uuid, firstHex: [] };
    st.sessions.push(streamSession);
    result.signalLog.push({ t, at: new Date().toISOString(), type: 'stream', event: 'start', cmd: 0x46 });
    appendLogLine(fmtT(t) + ' 🎙 음성 스트림(0x46) 시작 — 로그에는 요약만 남깁니다');
  }
  streamSession.frames++;
  streamSession.endT = t;
  if (streamSession.firstHex.length < 3) streamSession.firstHex.push(toHex(bytes));
  clearTimeout(streamTimer);
  streamTimer = setTimeout(closeStreamSession, STREAM_GAP_MS);
  scheduleStreamUi();
}

function closeStreamSession() {
  if (!streamSession) return;
  const s = streamSession;
  streamSession = null;
  const dur = s.endT - s.startT;
  s.durationMs = dur;
  s.ratePerSec = dur > 0 ? Math.round((s.frames * 10000) / dur) / 10 : null;
  result.signalLog.push({ t: s.endT, at: new Date().toISOString(), type: 'stream', event: 'end', cmd: 0x46, frames: s.frames, durationMs: dur });
  appendLogLine(fmtT(s.endT) + ' 🎙 음성 스트림 끝: ' + s.frames + '건, ' + (dur / 1000).toFixed(1) + '초' + (s.ratePerSec ? ', 초당 ' + s.ratePerSec + '건' : ''));
  updateStreamUi();
  schedulePreview();
}

function scheduleStreamUi() {
  if (streamUiTimer) return;
  streamUiTimer = setTimeout(() => { streamUiTimer = null; updateStreamUi(); }, 300);
}

function updateStreamUi() {
  const st = result.audioStream;
  const box = $('streamInfo');
  if (!st.totalFrames) { box.textContent = '🎙 음성 스트림(0x46): 아직 없음'; }
  else {
    const s = streamSession;
    const live = s ? '받는 중 (' + s.frames + '건, 초당 ' + (s.endT > s.startT ? Math.round((s.frames * 10000) / (s.endT - s.startT)) / 10 : '-') + '건)' : '멈춤';
    box.textContent = '🎙 음성 스트림(0x46): 총 ' + st.totalFrames + '건 · ' + st.sessions.length + '회 · 지금 ' + live +
      ' · 마지막 ' + (st.lastT / 1000).toFixed(1) + 's · 소리 ' + (audioFrames.length * 0.02).toFixed(1) + '초 분량';
  }
  $('btnListen').disabled = !audioFrames.length;
  $('btnSaveWav').disabled = !audioFrames.length;
}

// WebCodecs로 지금까지 받은 Opus 패킷을 PCM으로 디코딩한다.
async function decodeAudio() {
  if (typeof AudioDecoder === 'undefined') throw new Error('이 브라우저는 WebCodecs(AudioDecoder)를 지원하지 않습니다');
  const config = { codec: 'opus', sampleRate: 16000, numberOfChannels: 1 };
  const sup = await AudioDecoder.isConfigSupported(config);
  if (!sup.supported) throw new Error('이 브라우저는 Opus 디코딩을 지원하지 않습니다');
  const frames = audioFrames.slice();
  if (!frames.length) throw new Error('받은 음성 패킷이 없습니다');
  const parts = [];
  let sampleRate = 16000;
  let decodeError = null;
  let failed = 0;
  const dec = new AudioDecoder({
    output: (ad) => {
      try {
        sampleRate = ad.sampleRate;
        const n = ad.numberOfFrames;
        let buf = new Float32Array(n);
        try {
          ad.copyTo(buf, { planeIndex: 0, format: 'f32-planar' });
        } catch (e) {
          if (String(ad.format).startsWith('s16')) {
            const i16 = new Int16Array(n * ad.numberOfChannels);
            ad.copyTo(i16, { planeIndex: 0 });
            buf = Float32Array.from(i16.subarray(0, n), (v) => v / 32768);
          } else {
            ad.copyTo(buf, { planeIndex: 0 });
          }
        }
        parts.push(buf);
      } finally {
        ad.close();
      }
    },
    error: (e) => { decodeError = e; },
  });
  dec.configure(config);
  frames.forEach((f, i) => {
    try {
      dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: i * 20000, duration: 20000, data: f }));
    } catch (e) { failed++; }
  });
  try { await dec.flush(); } catch (e) { decodeError = decodeError || e; }
  try { dec.close(); } catch (e) { /* 이미 닫힘 */ }
  const total = parts.reduce((a, p) => a + p.length, 0);
  const samples = new Float32Array(total);
  let off = 0;
  parts.forEach((p) => { samples.set(p, off); off += p.length; });
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  result.audioStream.decode = {
    at: new Date().toISOString(), packets: frames.length, outputs: parts.length, failed, sampleRate,
    seconds: Math.round((total / sampleRate) * 100) / 100, peak: Math.round(peak * 1000) / 1000,
    error: decodeError ? (decodeError.name + ': ' + decodeError.message) : null,
  };
  if (!total) throw new Error('디코딩 결과가 비었습니다' + (decodeError ? ': ' + decodeError.message : ''));
  return { samples, sampleRate, info: result.audioStream.decode };
}

let playing = null;

async function listenAudio() {
  if (playing) {
    try { playing.src.stop(); } catch (e) { /* 무시 */ }
    return;
  }
  setStatus('audioStatus', '디코딩 중…');
  const { samples, sampleRate, info } = await decodeAudio();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const buf = ctx.createBuffer(1, samples.length, sampleRate);
  buf.copyToChannel(samples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  playing = { ctx, src };
  $('btnListen').textContent = '■ 멈춤';
  src.onended = () => {
    playing = null;
    $('btnListen').textContent = '안경 소리 듣기';
    try { ctx.close(); } catch (e) { /* 무시 */ }
  };
  src.start();
  setStatus('audioStatus', '재생 중: ' + info.seconds + '초 (패킷 ' + info.packets + '개, ' + sampleRate + 'Hz, 최대 음량 ' + info.peak + ')' +
    (info.peak < 0.01 ? '\n소리가 거의 없습니다(무음).' : ''), 'ok');
  refreshPreview();
}

function encodeWav(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

async function saveWav() {
  setStatus('audioStatus', '디코딩 중…');
  const { samples, sampleRate, info } = await decodeAudio();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(encodeWav(samples, sampleRate));
  a.download = 'glasses-mic-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.wav';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  setStatus('audioStatus', 'WAV로 저장했습니다: ' + a.download + ' (' + info.seconds + '초, ' + sampleRate + 'Hz)', 'ok');
  refreshPreview();
}

// ---------- 스트림 중지 (0x56, 주의) ----------
const STREAM_STOP = {
  name: '음성 스트림 중지(0x56)', path: 'danhai',
};

function streamStopAvailable() {
  const path = result.detectedPath;
  return !!(path && isConnected() && path.matches.some((m) => m.id === STREAM_STOP.path));
}

async function stopStream() {
  if (probeBusy() || notificationsBusy) return;
  if (!streamStopAvailable()) { setStatus('audioStatus', 'DanHai(AA12) 경로로 연결되어 있을 때만 쓸 수 있습니다.', 'err'); return; }
  const entry = findEntry(DANHAI_SERVICE, DANHAI_WRITE);
  if (!entry) { setStatus('audioStatus', '쓰기 항목(AA13)을 찾지 못했습니다. 2단계를 다시 하세요.', 'err'); return; }
  const bytes = buildDanhaiFrame(0x56, [0]);
  const hex = toHex(bytes);
  if (!window.confirm('⚠ [주의 명령] ' + STREAM_STOP.name + '\n안경의 음성인식(마이크 스트림)을 멈춥니다.\n공식 앱이 AI 대화를 끝낼 때 보내는 명령입니다.\n\n값: ' + hex + '\n\n보낼까요?')) {
    setStatus('audioStatus', '취소했습니다.');
    return;
  }
  try {
    await writeBytes(entry, bytes, { preset: STREAM_STOP.name, level: 'caution' });
    setStatus('audioStatus', 'ATT 쓰기 완료. 스트림이 멈추는지 위 요약을 보세요.', 'ok');
  } catch (e) {
    logError('streamStop', e, { hex });
    setStatus('audioStatus', '보내기 실패: ' + e.message, 'err');
  }
  refreshPreview();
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
  const busy = probeBusy() || notificationsBusy;
  const canOperate = conn && !busy && !writeSession?.paused;
  $('btnDiscover').disabled = !canOperate;
  $('btnReadAll').disabled = !canOperate || !charEntries.some((c) => c.props.includes('read'));
  $('btnSubscribe').disabled = !canOperate || !charEntries.some((c) => c.props.includes('notify') || c.props.includes('indicate'));
  $('btnUnsubscribe').disabled = !canOperate || !subscribed.length;
  const canWrite = canOperate && allowedWritableEntries().length > 0;
  $('btnWrite').disabled = !canWrite;
  $('writeTarget').disabled = !canWrite;
  renderPresets();
  updateInitButton();
  $('btnStreamStop').disabled = !canOperate || !streamStopAvailable();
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
  $('toolVersion').textContent = 'v' + TOOL_VERSION;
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
  $('btnSafeInit').addEventListener('click', guard(runSafeInit, 'safeInit', 'initStatus'));
  $('btnBatteryTest').addEventListener('click', guard(runBatteryTest, 'batteryTest', 'batteryStatus'));
  $('btnListen').addEventListener('click', guard(listenAudio, 'audioListen', 'audioStatus'));
  $('btnSaveWav').addEventListener('click', guard(saveWav, 'audioWav', 'audioStatus'));
  $('btnStreamStop').addEventListener('click', guard(stopStream, 'streamStop', 'audioStatus'));
  $('writeHex').addEventListener('input', updatePresetWarn);
  $('writeTarget').addEventListener('change', updatePresetWarn);
  $('btnCopy').addEventListener('click', guard(copyResult, 'copy', 'resultStatus'));
  $('btnSave').addEventListener('click', guard(saveResult, 'save', 'resultStatus'));

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && subscribed.length) requestWakeLock();
  });

  updateButtons();
  updateStreamUi();
  loadPresets().finally(refreshPreview);
}

init();
