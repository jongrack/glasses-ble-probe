const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../app.js'), 'utf8');
const html = readFileSync(require.resolve('../index.html'), 'utf8');
const presets = require('../presets.json');
const initFrames = ['AB550003480048', 'AB550003950095', 'AB550003450045', 'AB5500026464'];
const hex = (bytes) => Buffer.from(bytes).toString('hex').toUpperCase();
const bytes = (value) => Uint8Array.from(Buffer.from(value, 'hex'));

function makeApp(write = async () => {}) {
  const elements = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, { dataset: {} }]));
  const subscriptions = [];
  let disconnects = 0;
  let app;
  const gatt = {
    connected: true,
    async connect() { this.connected = true; return this; },
    disconnect() { disconnects++; this.connected = false; app.onDisconnected(); },
  };
  const notifyChar = (uuid) => ({
    props: ['notify'],
    uuid,
    svcUuid: presets.initSequences.danhai.service,
    ch: {
      addEventListener(type, handler) { this.handler = handler; },
      removeEventListener() { this.handler = null; },
      async startNotifications() {
        assert.equal(typeof this.handler, 'function');
        subscriptions.push(uuid.slice(4, 8));
      },
      async stopNotifications() {},
    },
  });
  const context = vm.createContext({
    performance, setTimeout, clearTimeout, TextDecoder, Blob, Uint8Array,
    console: { warn() {} }, navigator: {}, location: { href: 'https://example.test/' },
    window: { confirm: () => true }, CSS: { escape: (value) => value },
    document: { getElementById: (id) => elements.get(id), querySelectorAll: () => [], querySelector: () => null },
    gatt, notifyChar, initConfig: presets.initSequences,
    writeEntry: {
      svcUuid: presets.initSequences.danhai.service, uuid: presets.initSequences.danhai.write, props: ['write'],
      ch: { writeValueWithResponse: write, writeValueWithoutResponse: () => assert.fail('AA13 must wait for write response') },
    },
  });
  app = vm.runInContext(source.replace(/\ninit\(\);\s*$/, '') + `
    device = { gatt };
    writeSession = { chain: Promise.resolve(), lastEnd: -Infinity, paused: false };
    const aa14 = notifyChar(DANHAI_NOTIFY);
    const aa15 = notifyChar(DANHAI_FILE);
    // Enumerate the file characteristic first to exercise ordered subscription.
    const available = [aa15, writeEntry, aa14];
    function discoverMock() { charEntries = available; result.detectedPath = detectPath([DANHAI_SERVICE]); }
    initSequences = initConfig;
    discoverMock();
    ({ buildDanhaiFrame, buildResult, collectInitNotifications, decodeFrame, discoverMock, onDisconnected,
      reconnect, runBatteryTest, runSafeInit, write: (bytes, command) => writeBytes(writeEntry, bytes, command),
      notify: (value, file = false) => {
        const entry = file ? aa15 : aa14;
        entry.ch.handler?.({ target: { value } });
      },
    });
  `, context);
  return {
    ...app, elements, subscriptions, disconnects: () => disconnects,
    notify(value, file) { app.notify(new DataView(bytes(value).buffer), file); },
    result: () => JSON.parse(app.buildResult()),
  };
}

test('DanHai command examples, checksum wraparound, and big-endian frame lengths', () => {
  const app = makeApp();
  const examples = new Map([
    ...initFrames.map((frame, index) => [frame, [Number.parseInt(frame.slice(8, 10), 16), index === 3 ? [] : [0]]]),
    ['AB550003170017', [0x17, [0]]], ['AB550003550055', [0x55, [0]]], ['AB550003710071', [0x71, [0]]],
    ['AB550003690069', [0x69, [0]]], ['AB550003400040', [0x40, [0]]], ['AB550003223052', [0x22, [0x30]]],
    ['AB550003223153', [0x22, [0x31]]], ['AB550003570057', [0x57, [0]]], ['AB550003560056', [0x56, [0]]],
    ['AB550003490049', [0x49, [0]]], ['AB550003393069', [0x39, [0x30]]], ['AB55000339316A', [0x39, [0x31]]],
    ['AB550008591A0C040C2238E9', [0x59, [0x1A, 12, 4, 12, 34, 56]]],
    ['AB55000361F051', [0x61, [0xF0]]],
  ]);
  for (const [frame, [cmd, payload]] of examples) assert.equal(hex(app.buildDanhaiFrame(cmd, payload)), frame);
  const longFrame = app.buildDanhaiFrame(0x48, new Uint8Array(254));
  assert.equal(hex(longFrame.slice(0, 5)), 'AB55010048');
  assert.equal(longFrame.length, 260);
  assert.equal(app.decodeFrame(presets.initSequences.danhai.write, longFrame, 'out').valid, true);
  for (const preset of presets.presets.filter((preset) => preset.path === 'danhai')) {
    const normalized = preset.hex.replaceAll(' ', '');
    assert.ok(examples.has(normalized), preset.name);
    const frame = bytes(normalized);
    assert.equal(hex(app.buildDanhaiFrame(frame[4], frame.slice(5, -1))), normalized);
  }
  assert.deepEqual(presets.initSequences.danhai.steps.map((step) => step.hex.replaceAll(' ', '')), initFrames);
  assert.ok(presets.initSequences.danhai.steps.every((step) => step.safe));
});

test('AC55 requires command and checksum in the declared length', () => {
  const app = makeApp();
  const notify = presets.initSequences.danhai.notify[0];
  const decode = (frame) => app.decodeFrame(notify, bytes(frame), 'in');
  assert.equal(decode('AC5500051708090129').note, '89% 충전 중');
  assert.equal(decode('AC55000453004D9F').note, undefined);
  assert.equal(decode('AC55000453004DA0').note, '77%');
  assert.equal(decode('AC5500031708090129').valid, false);
  assert.equal(decode('AC5500').valid, false);
  assert.equal(decode('AC55002A46' + '00'.repeat(40) + '46').valid, true);
  assert.equal(app.result().toolVersion, '1.3.0');
  assert.match(html, /app\.js\?v=1\.3\.0/);
});

test('safe initialization subscribes in order and records ATT, responses, and state events separately', async () => {
  const writes = [];
  const responses = { 0x95: 'AC550006950100000096', 0x45: 'AC550003450146', 0x64: 'AC5500036441A5' };
  const app = makeApp(async (frame) => {
    writes.push({ t: performance.now(), hex: hex(frame) });
    const response = responses[frame[4]];
    if (response) setTimeout(() => app.notify(response), 5);
  });
  const start = performance.now();
  await app.runSafeInit();
  assert.deepEqual(app.subscriptions, ['aa14', 'aa15']);
  assert.deepEqual(writes.map((write) => write.hex), initFrames);
  assert.ok(writes[0].t - start >= 199);
  assert.ok(writes.slice(1).every((write, i) => write.t - writes[i].t >= 198));
  const { initRuns: [run], signalLog } = app.result();
  assert.ok(run.steps.every((step) => step.ok && step.doneT >= step.t && step.doneAt));
  assert.deepEqual(run.responses.map((rec) => rec.decoded.cmd), [0x95, 0x64]);
  assert.deepEqual(run.stateEvents.map((rec) => rec.decoded.cmd), [0x45]);
  assert.equal(signalLog.filter((rec) => rec.type === 'write-complete' && rec.attResponse).length, 4);
});

test('battery button sends once per test and displays both battery formats', async () => {
  const writes = [];
  const app = makeApp(async (frame) => {
    writes.push(hex(frame));
    app.notify('AC5500031708090129');
    const response = writes.length === 1 ? 'AC5500051708090129' : 'AC55000453004DA0';
    setTimeout(() => app.notify(response), 5);
  });
  const first = app.runBatteryTest();
  await Promise.all([first, app.runBatteryTest()]);
  assert.match(app.elements.get('batteryStatus').textContent, /89% 충전 중/);
  await app.runBatteryTest();
  assert.match(app.elements.get('batteryStatus').textContent, /77%/);
  assert.deepEqual(writes, ['AB550003170017', 'AB550003170017']);
  assert.deepEqual(app.subscriptions, ['aa14']);
  assert.ok(app.result().batteryTests.every((entry) => entry.ok && entry.response.afterAtt));
  assert.equal(app.result().initRuns.length, 0);
});

test('write queue waits for ATT and gaps; timeout stops initialization until a real reconnect', async () => {
  const writes = [];
  let finishPending;
  let tellPending;
  const pending = new Promise((resolve) => { tellPending = resolve; });
  const app = makeApp(async (frame) => {
    const record = { start: performance.now(), cmd: frame[4] };
    writes.push(record);
    if (frame[4] === 0x95) {
      await new Promise((resolve) => { finishPending = resolve; tellPending(); });
    } else {
      await delay(15);
    }
    record.end = performance.now();
  });
  const battery = app.buildDanhaiFrame(0x17, [0]);
  await Promise.all([app.write(battery, { mode: 'without' }), app.write(battery, {})]);
  assert.ok(writes[1].start - writes[0].end >= 50);
  const initialization = assert.rejects(app.runSafeInit(), { name: 'WriteTimeout' });
  await pending;
  const queuedWrite = assert.rejects(app.write(battery, {}), /연결을 다시 하세요/);
  await Promise.all([initialization, queuedWrite]);
  assert.deepEqual(writes.map((write) => write.cmd), [0x17, 0x17, 0x48, 0x95]);
  const timedOut = app.result();
  assert.equal(timedOut.writeTimeouts.length, 1);
  assert.ok(timedOut.writeTimeouts[0].t - timedOut.initRuns[0].steps[1].t >= 2999);
  assert.equal(app.elements.get('btnBatteryTest').disabled, true);
  finishPending();
  await assert.rejects(app.write(battery, {}), /연결을 다시 하세요/);
  await app.reconnect();
  assert.equal(app.disconnects(), 1);
  app.discoverMock();
  await app.write(battery, {});
  assert.deepEqual(writes.map((write) => write.cmd), [0x17, 0x17, 0x48, 0x95, 0x17]);
});
