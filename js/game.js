'use strict';
/* =============================================================
   game.js — 게임 본체
   주인공 이동, 흑수 AI, 적 AI, 전투, 화면 그리기, 진행 흐름
   ============================================================= */

/* ---------- 1. 캔버스 준비 ---------- */
const canvas = document.getElementById('game');
canvas.width = W * SCALE;
canvas.height = H * SCALE;
const ctx = canvas.getContext('2d');
// 화면에 보이는 크기에 맞춰 캔버스의 실제 해상도를 바꿈 (크게 띄워도 글자가 뭉개지지 않게)
function fitCanvas() {
  const r = canvas.getBoundingClientRect();
  if (!r.width) return;
  const want = Math.max(2, Math.min(8, Math.ceil(r.width * (window.devicePixelRatio || 1) / W)));
  if (want !== SCALE) { SCALE = want; canvas.width = W * SCALE; canvas.height = H * SCALE; }
}
window.addEventListener('resize', fitCanvas);

/* ---------- 2. 작은 도우미 함수 ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
const cxOf = b => b.x + b.w / 2;
const cyOf = b => b.y + b.h / 2;
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// 타일 좌표로 만든 고정 난수 (타일 무늬용)
const hash2 = (x, y) => { let h = x * 374761393 + y * 668265263; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967296; };

/* ---------- 3. 그리기 도우미 ---------- */
function px(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function blob(x, y, w, h, c) {
  x = Math.round(x); y = Math.round(y); ctx.fillStyle = c;
  ctx.fillRect(x + 2, y, w - 4, h); ctx.fillRect(x + 1, y + 1, w - 2, h - 2); ctx.fillRect(x, y + 2, w, h - 4);
}
function tri(x, y, w, h, c) {
  ctx.fillStyle = c;
  for (let r = 0; r < h; r++) { const rw = Math.max(2, Math.round((r + 1) / h * w)); ctx.fillRect(Math.round(x + (w - rw) / 2), Math.round(y + r), rw, 1); }
}
function text(str, x, y, size = 8, color = '#fff', align = 'left', outline = '#120c18') {
  str = fmt(str);
  ctx.font = `${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'top';
  if (outline) { ctx.lineWidth = size * 0.16; ctx.lineJoin = 'round'; ctx.strokeStyle = outline; ctx.strokeText(str, x, y); }
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function wrapText(str, maxW, size) {
  str = fmt(str);
  ctx.font = `${size}px ${FONT}`;
  const lines = []; let line = '';
  for (const word of str.split(' ')) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width <= maxW) { line = test; continue; }
    if (line) lines.push(line);
    line = word;
    while (line.length > 1 && ctx.measureText(line).width > maxW) {
      let i = line.length; while (i > 1 && ctx.measureText(line.slice(0, i)).width > maxW) i--;
      lines.push(line.slice(0, i)); line = line.slice(i);
    }
  }
  if (line) lines.push(line);
  return lines;
}
function frame(x, y, w, h, fill, line) {
  px(x, y, w, h, fill);
  px(x, y, w, 1, line); px(x, y + h - 1, w, 1, line); px(x, y, 1, h, line); px(x + w - 1, y, 1, h, line);
}
function cuteEyes(cx, y, face, gap, blink, color = '#1a1420') {
  const ox = Math.round(cx + face * 1.5), h = blink ? 1 : 2, yy = Math.round(y + (blink ? 1 : 0));
  px(ox - gap, yy, 1, h, color); px(ox + gap - 1, yy, 1, h, color);
}
function enemyEyes(cx, y, look, gap, angry) {
  const ox = Math.round(cx + look);
  for (const ex of [ox - gap - 1, ox + gap - 1]) {
    px(ex, y, 2, 2, '#f4f0ff'); px(ex + (look > 0 ? 1 : 0), y + 1, 1, 1, '#140c18');
    if (angry) px(ex, y - 1, 2, 1, '#140c18');
  }
}

/* ---------- 4. 소리 (음악과 효과음) ----------
   외부 음원 파일 없이 브라우저의 소리 합성(Web Audio)으로 직접 연주함.
   음악과 효과음은 따로 켜고 끌 수 있고, 설정은 이 브라우저에 저장됨 */
const AUDIO_KEY = 'katsu-audio-v1';
const audio = {
  ctx: null, master: null, musicBus: null, sfxBus: null, noiseBuf: null,
  musicOn: true, sfxOn: true,
  load() { try { const a = JSON.parse(localStorage.getItem(AUDIO_KEY)); if (a) { this.musicOn = a.musicOn !== false; this.sfxOn = a.sfxOn !== false; } } catch (e) { /* 기본값 사용 */ } },
  saveCfg() { try { localStorage.setItem(AUDIO_KEY, JSON.stringify({ musicOn: this.musicOn, sfxOn: this.sfxOn })); } catch (e) { /* 저장 못 해도 계속 */ } },
  // 브라우저는 사용자가 키를 누르거나 화면을 눌러야 소리를 허락함
  unlock() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; return; }
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(c.destination);
      this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicOn ? 0.55 : 0; this.musicBus.connect(this.master);
      this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.sfxOn ? 1 : 0; this.sfxBus.connect(this.master);
      // 북·바람 소리에 쓰는 잡음
      this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  setMusic(on) { this.musicOn = on; if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.1); this.saveCfg(); },
  setSfx(on) { this.sfxOn = on; if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05); this.saveCfg(); },
  // 음 하나 (when: 시작 시각, bus: 음악/효과음)
  // 소리가 사라지지 않게 지키는 장치
  //  1) 효과음이 한꺼번에 너무 많이 겹치면(후반에 적 · 흑수 · 번개가 많을 때) 브라우저 소리 처리가 밀려 끊길 수 있어서
  //     동시에 울리는 효과음 수를 MAX_SFX개로 제한 (넘치면 새 효과음은 건너뜀). 음악은 제한하지 않음
  //  2) 숫자가 잘못된 소리(NaN 등)는 오류를 내지 않고 건너뜀
  //  3) 오류가 나도 게임은 멈추지 않고, 마지막 오류만 audio.lastError에 남김
  //  4) '지금 울리는 효과음 수'는 끝나는 시각 목록으로 셈 (끝났다는 신호가 안 와도 숫자가 꽉 찬 채 굳지 않게)
  ends: [], live: 0, MAX_SFX: 28, lastError: null,
  ok(bus, ...nums) {
    if (!this.ctx || this.ctx.state === 'closed') return false;
    if (!nums.every(Number.isFinite)) return false;
    if (bus !== 'music') {
      // 이미 끝난 소리는 목록에서 지움
      const now = this.ctx.currentTime;
      this.ends = this.ends.filter(t => t > now);
      this.live = this.ends.length;
      if (this.live >= this.MAX_SFX) return false;
    }
    return true;
  },
  track(endAt, bus) {
    if (bus === 'music') return;
    this.ends.push(endAt);
    this.live = this.ends.length;
  },
  tone(freq, dur, { type = 'triangle', vol = 0.05, slide = 0, when = 0, bus = 'sfx', attack = 0.005 } = {}) {
    if (!this.ok(bus, freq, dur, vol, slide)) return;
    vol = Math.max(0.0002, vol);
    try {
    const c = this.ctx, t = when || c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus === 'music' ? this.musicBus : this.sfxBus);
    o.start(t); o.stop(t + dur + 0.03);
    this.track(t + dur + 0.03, bus);
    } catch (err) { this.lastError = String(err); }
  },
  // 잡음 (북, 바람, 부서지는 소리)
  noise(dur, { vol = 0.06, freq = 1200, q = 0.8, filter = 'bandpass', when = 0, bus = 'sfx', sweep = 0 } = {}) {
    if (!this.ok(bus, dur, vol, freq, sweep)) return;
    vol = Math.max(0.0002, vol);
    try {
    const c = this.ctx, t = when || c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = filter; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq + sweep), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus === 'music' ? this.musicBus : this.sfxBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
    this.track(t + dur + 0.03, bus);
    } catch (err) { this.lastError = String(err); }
  },
  // 멈춘 소리 장치를 다시 깨움 (탭을 바꿨다 오거나, 휴대폰에서 다른 앱이 소리를 가져갔을 때)
  wake() { if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {}); },
  beep(freq, dur = 0.08, type = 'square', vol = 0.05, slide = 0) { this.tone(freq, dur, { type, vol, slide }); },
};
audio.load();
// 음 이름 → 진동수 (예: 'A4' → 440)
const NOTE_IDX = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
function noteFreq(n) {
  const m = /^([A-G])(#?)(\d)$/.exec(n);
  if (!m) return 0;
  return 440 * Math.pow(2, (NOTE_IDX[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) - 4) * 12) / 12);
}
const arp = (notes, gap, opt) => notes.forEach((n, i) => audio.tone(noteFreq(n), opt.dur || 0.18, Object.assign({}, opt, { when: audio.ctx ? audio.ctx.currentTime + i * gap : 0 })));

const sfx = {
  jump:   () => audio.tone(380, 0.09, { type: 'triangle', vol: 0.035, slide: 260 }),
  hit:    () => { audio.noise(0.07, { vol: 0.07, freq: 900 }); audio.tone(170, 0.06, { type: 'square', vol: 0.03, slide: -70 }); },
  weak:   () => { audio.noise(0.08, { vol: 0.08, freq: 1600 }); audio.tone(560, 0.08, { type: 'square', vol: 0.035, slide: -220 }); },
  hurt:   () => { audio.tone(150, 0.25, { type: 'sawtooth', vol: 0.06, slide: -90 }); audio.noise(0.15, { vol: 0.05, freq: 500 }); },
  kill:   () => { audio.tone(620, 0.12, { type: 'square', vol: 0.03, slide: -420 }); audio.noise(0.12, { vol: 0.04, freq: 2500, sweep: -2000 }); },
  pick:   () => arp(['E5', 'A5'], 0.07, { type: 'triangle', vol: 0.05, dur: 0.14 }),
  order:  () => arp(['A4', 'E5'], 0.06, { type: 'triangle', vol: 0.045, dur: 0.16 }),
  tick:   () => audio.tone(880, 0.035, { type: 'square', vol: 0.02 }),
  boom:   () => { audio.tone(95, 0.3, { type: 'sine', vol: 0.12, slide: -50 }); audio.noise(0.25, { vol: 0.08, freq: 300, filter: 'lowpass' }); },
  coin:   () => arp(['B5', 'E6'], 0.04, { type: 'triangle', vol: 0.035, dur: 0.1 }),
  // 새 효과음
  chat:   () => audio.tone(660, 0.05, { type: 'sine', vol: 0.04, slide: 200 }),
  menu:   () => audio.tone(520, 0.06, { type: 'sine', vol: 0.04 }),
  solve:  () => arp(['C5', 'E5', 'G5', 'C6'], 0.08, { type: 'triangle', vol: 0.06, dur: 0.3 }),
  gift:   () => { arp(['G5', 'B5', 'D6', 'G6'], 0.06, { type: 'sine', vol: 0.05, dur: 0.35 }); audio.noise(0.4, { vol: 0.02, freq: 6000, filter: 'highpass' }); },
  transform: () => { audio.noise(0.6, { vol: 0.07, freq: 300, sweep: 2500 }); audio.tone(110, 0.6, { type: 'sawtooth', vol: 0.05, slide: 220 }); },
  breath: () => audio.noise(0.45, { vol: 0.08, freq: 600, sweep: 1400, q: 0.6 }),
  shoot:  () => audio.tone(900, 0.06, { type: 'triangle', vol: 0.03, slide: -500 }),
  pet:    () => arp(['E5', 'G5'], 0.08, { type: 'sine', vol: 0.045, dur: 0.22 }),
  pinch:  () => audio.tone(900, 0.12, { type: 'square', vol: 0.03, slide: 500 }),
  stretch: (n = 1) => audio.tone(320 + n * 60, 0.06, { type: 'triangle', vol: 0.025, slide: 80 }),   // 볼이 늘어날 때 끼익
  boing:  (n = 1) => { audio.tone(220, 0.22 + n * 0.04, { type: 'sine', vol: 0.08, slide: 260 + n * 60 }); audio.tone(520, 0.12, { type: 'triangle', vol: 0.03, slide: -260 }); },  // 뽀잉
  clear:  () => arp(['A4', 'C5', 'E5', 'A5', 'E5', 'A5'], 0.09, { type: 'triangle', vol: 0.06, dur: 0.28 }),
  fail:   () => arp(['E4', 'D4', 'C4', 'A3'], 0.16, { type: 'triangle', vol: 0.06, dur: 0.4 }),
  whoosh: () => audio.noise(0.25, { vol: 0.05, freq: 800, sweep: 1600 }),
  hoof:   () => audio.noise(0.04, { vol: 0.03, freq: 500, filter: 'lowpass' }),   // 따각 (말발굽)
};

// 같은 효과음이 한 프레임(1/60초)에 여러 번 불리면 한 번만 울림 (적 10명을 한꺼번에 때려도 소리는 하나)
for (const name of Object.keys(sfx)) {
  const fn = sfx[name];
  let lastTick = -1;
  sfx[name] = (...args) => { if (lastTick === tick) return; lastTick = tick; fn(...args); };
}

/* ----- 배경 음악: 장면마다 다른 동양풍 5음계 곡을 반복 연주 -----
   한 칸 = 8분음표. '.'은 쉼, lead(가락)·bass(낮은 음)·drum(k 큰북, s 작은북, h 방울) */
const TRACKS = {
  title: { bpm: 66, lead: 'D5 . . . A4 . . . C5 . . . A4 . G4 . F4 . . . G4 . . . A4 . . . . . . .', bass: 'D2 . . . . . . . A1 . . . . . . . F2 . . . . . . . A1 . . . . . . .', drum: 'k . . . . . . . . . . . h . . . k . . . . . . . . . . . h . . .', leadType: 'triangle', leadVol: 0.05 },
  hub:   { bpm: 84, lead: 'G4 . B4 . D5 . B4 . A4 . G4 . E4 . . . D4 . E4 . G4 . A4 . B4 . A4 . G4 . . .', bass: 'G2 . . . D2 . . . E2 . . . D2 . . . C2 . . . G2 . . . D2 . . . G2 . . .', drum: 'k . . . h . . . k . . . h . . . k . . . h . . . k . . . h . h .', leadType: 'triangle', leadVol: 0.045 },
  stage: { bpm: 120, lead: 'A4 . C5 . D5 . E5 D5 C5 . A4 . G4 . A4 . E5 . G5 . E5 D5 C5 . D5 . C5 A4 G4 . A4 .', bass: 'A2 . . . A2 . E2 . G2 . . . G2 . D2 . F2 . . . F2 . C3 . E2 . . . E2 . E2 .', drum: 'k . h . s . h . k k h . s . h h k . h . s . h . k . h k s . s h', leadType: 'square', leadVol: 0.025 },
  boss:  { bpm: 150, lead: 'E5 . E5 G5 . E5 D5 . B4 . D5 . E5 . . . G5 . A5 . G5 E5 D5 . E5 . B4 . D5 E5 . .', bass: 'E2 E2 . E2 B1 . E2 . D2 D2 . D2 A1 . D2 . C2 C2 . C2 G1 . C2 . B1 B1 . B1 D2 . E2 .', drum: 'k . h k s . h . k k h . s . s s k . h k s . h . k k h . s s s s', leadType: 'sawtooth', leadVol: 0.022 },
  ending:{ bpm: 100, lead: 'C5 . E5 . G5 . A5 . G5 . E5 . D5 . C5 . E5 . G5 . A5 . C6 . A5 . G5 . E5 . G5 .', bass: 'C3 . . . G2 . . . A2 . . . G2 . . . F2 . . . C3 . . . G2 . . . C3 . . .', drum: 'k . h . s . h . k . h . s . h . k . h . s . h . k . h . s . s s', leadType: 'triangle', leadVol: 0.05 },
};
for (const t of Object.values(TRACKS)) { t.leadA = t.lead.split(' '); t.bassA = t.bass.split(' '); t.drumA = t.drum.split(' '); t.len = t.leadA.length; }
const music = {
  track: null, step: 0, nextTime: 0,
  play(name) {
    if (this.track === name) return;
    this.track = name; this.step = 0;
    if (audio.ctx) this.nextTime = audio.ctx.currentTime + 0.15;
  },
  // 매 프레임 호출: 앞으로 0.3초 동안 연주할 음을 미리 예약
  tick() {
    const c = audio.ctx;
    if (c && c.state !== 'running' && tick % 60 === 0) audio.wake();      // 멈춰 있으면 1초마다 다시 깨워 봄
    if (!c || c.state !== 'running' || !this.track) return;
    const T = TRACKS[this.track], spb = 60 / T.bpm / 2;
    if (this.nextTime < c.currentTime) this.nextTime = c.currentTime + 0.05;
    while (this.nextTime < c.currentTime + 0.3) {
      const i = this.step, t = this.nextTime;
      const ln = T.leadA[i], bn = T.bassA[i], dn = T.drumA[i];
      if (ln && ln !== '.') {
        audio.tone(noteFreq(ln), spb * 1.8, { type: T.leadType, vol: T.leadVol, when: t, bus: 'music', attack: 0.01 });
        audio.tone(noteFreq(ln) * 2, spb * 0.6, { type: 'sine', vol: T.leadVol * 0.25, when: t, bus: 'music' });   // 뜯는 듯한 배음
      }
      if (bn && bn !== '.') audio.tone(noteFreq(bn), spb * 3, { type: 'triangle', vol: 0.07, when: t, bus: 'music', attack: 0.02 });
      if (dn === 'k') { audio.tone(110, 0.18, { type: 'sine', vol: 0.12, slide: -70, when: t, bus: 'music' }); }
      else if (dn === 's') audio.noise(0.12, { vol: 0.05, freq: 900, when: t, bus: 'music' });
      else if (dn === 'h') audio.noise(0.04, { vol: 0.025, freq: 7000, filter: 'highpass', when: t, bus: 'music' });
      this.nextTime += spb;
      this.step = (this.step + 1) % T.len;
    }
  },
};
// 지금 장면에 맞는 곡
function sceneTrack() {
  switch (state) {
    case 'title': case 'naming': return 'title';
    case 'intro': case 'result': case 'hub': return 'hub';
    case 'play': return world && ((world.idx === STAGES.length - 1 && world.final) || (world.mb && !world.mb.dead)) ? 'boss' : 'stage';
    case 'ending': return 'ending';
    default: return null;            // 군주 실패 화면은 조용히
  }
}

/* ---------- 5. 입력 (키보드, 터치, 채팅창) ---------- */
const KEYMAP = {
  ArrowLeft: ['left'], KeyA: ['left'], ArrowRight: ['right'], KeyD: ['right'],
  ArrowUp: ['up', 'jump'], KeyW: ['up', 'jump'], Space: ['jump', 'ok'], ArrowDown: ['down'], KeyS: ['down'],
  KeyE: ['interact', 'ok'], KeyJ: ['ok'], KeyX: ['ok'], Enter: ['enter', 'ok'],
  ShiftLeft: ['dash'], ShiftRight: ['dash'], KeyL: ['dash'], KeyC: ['dash'],
  Escape: ['back'], KeyK: ['back'], KeyN: ['mute'], KeyP: ['pause'], KeyG: ['gift'], KeyB: ['box'],
};
const input = {
  down: {}, taps: new Set(),
  held(a) { return !!this.down[a]; },
  pressed(a) { return this.taps.has(a); },
  endFrame() { this.taps.clear(); },
};
const chatBox = document.getElementById('chat');
const chatInput = document.getElementById('chatInput');
const chatLogEl = document.getElementById('chatLog');
let chatOpen = false;

// 주인공 이름 정하기: 게임 속 대사와 페이지 왼쪽 위 제목에 함께 반영 (이름이 없으면 게임 제목 표시)
function setHero(name) {
  HERO = name || '주인공';
  document.getElementById('heroTitle').textContent = name || '대관원으로';
  document.getElementById('heroSub').textContent = name ? '흑수와 함께 대관원으로' : '흑수와 함께 군주가 되기까지';
}
/* ----- 메뉴 창 (계속하기, 소리, 처음 화면으로, 진행 초기화) ----- */
const gameMenuEl = document.getElementById('gameMenu');
const menuMainEl = document.getElementById('menuMain');
const menuConfirmEl = document.getElementById('menuConfirm');
let gameMenuOpen = false;
function openGameMenu() {
  if (gameMenuOpen) return;
  if (chatOpen) closeChat();
  gameMenuOpen = true;
  input.down = {};
  gameMenuEl.hidden = false; menuMainEl.hidden = false; menuConfirmEl.hidden = true;
  document.getElementById('mSound').textContent = `효과음: ${audio.sfxOn ? '켜짐' : '꺼짐'}`;
  document.getElementById('mMusic').textContent = `음악: ${audio.musicOn ? '켜짐' : '꺼짐'}`;
  sfx.menu();
  document.getElementById('mTitle').hidden = state === 'title' || state === 'naming';
  document.getElementById('mMsg').textContent = '';
  setTimeout(() => document.getElementById('mResume').focus(), 0);
}
function closeGameMenu() {
  gameMenuOpen = false;
  gameMenuEl.hidden = true; helpEl.hidden = true;
  const dv = document.getElementById('menuDev'); if (dv) dv.hidden = true;
  if (document.activeElement) document.activeElement.blur();
}
document.getElementById('menuBtn').addEventListener('click', () => { audio.unlock(); gameMenuOpen ? closeGameMenu() : openGameMenu(); });
document.getElementById('mResume').addEventListener('click', closeGameMenu);
document.getElementById('mSound').addEventListener('click', () => {
  audio.setSfx(!audio.sfxOn); sfx.menu();
  document.getElementById('mSound').textContent = `효과음: ${audio.sfxOn ? '켜짐' : '꺼짐'}`;
});
document.getElementById('mMusic').addEventListener('click', () => {
  audio.unlock(); audio.setMusic(!audio.musicOn);
  document.getElementById('mMusic').textContent = `음악: ${audio.musicOn ? '켜짐' : '꺼짐'}`;
});
document.getElementById('mTitle').addEventListener('click', () => {
  // 라운드 도중이면 그 라운드를 시작할 때의 상태로 저장해 두고 처음 화면으로
  if (state === 'play' && stageSave) save = JSON.parse(stageSave);
  if (state !== 'title' && state !== 'naming') writeSave();
  closeChat(); menu = null; world = null;
  state = 'title'; screenT = 0; titleMenu.sel = 0; titleMenu.confirmReset = false;
  hasSave = !!loadSave();
  closeGameMenu();
});
/* ----- 도움말 창 (메뉴 → 도움말): 탭으로 나눠 보기 ----- */
const helpEl = document.getElementById('helpPanel');
function showHelpTab(tab) {
  helpEl.querySelectorAll('.htabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  helpEl.querySelectorAll('[data-page]').forEach(sec => { sec.hidden = sec.dataset.page !== tab; });
  helpEl.querySelector('.hbody').scrollTop = 0;
}
function openHelp() {
  // 흑수 능력 목록은 데이터(UTILS)에서 바로 만듦. 아직 합류하지 않은 흑수는 흐리게
  const list = document.getElementById('helpSkills');
  list.textContent = '';
  for (const id of RECRUIT_ORDER) {
    const u = UTILS[id], d = HEUKSU[id];
    const li = document.createElement('li');
    li.style.setProperty('--c', d.accent);
    if (!save.team.includes(id)) li.className = 'locked';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = `${heuksuName(id)} · ${u.name}`;
    const cm = document.createElement('span'); cm.className = 'cm'; cm.textContent = `  "${u.cmd}"`;
    const ds = document.createElement('span'); ds.className = 'ds'; ds.textContent = fmt(u.desc) + (u.cd ? ` (대기 ${u.cd}초)` : '');
    li.append(nm, cm, ds); list.append(li);
  }
  helpEl.hidden = false; gameMenuEl.hidden = true;
  showHelpTab('basic');
  setTimeout(() => helpEl.querySelector('.htabs button').focus(), 0);
}
function closeHelp() {
  helpEl.hidden = true; gameMenuEl.hidden = false;
  setTimeout(() => document.getElementById('mHelp').focus(), 0);
}
document.getElementById('mHelp').addEventListener('click', openHelp);
document.getElementById('hClose').addEventListener('click', closeHelp);
helpEl.querySelectorAll('.htabs button').forEach(b => b.addEventListener('click', () => showHelpTab(b.dataset.tab)));
helpEl.addEventListener('click', e => { if (e.target === helpEl) closeHelp(); });   // 바깥 어두운 곳을 누르면 닫힘
document.getElementById('mReset').addEventListener('click', () => {
  menuMainEl.hidden = true; menuConfirmEl.hidden = false;
  setTimeout(() => document.getElementById('mResetNo').focus(), 0);
});
document.getElementById('mResetNo').addEventListener('click', () => {
  menuConfirmEl.hidden = true; menuMainEl.hidden = false;
  setTimeout(() => document.getElementById('mReset').focus(), 0);
});
document.getElementById('mResetYes').addEventListener('click', () => {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 저장소를 쓸 수 없어도 계속 */ }
  save = defaultSave(); setHero(''); hasSave = false; stageSave = null;
  closeChat(); menu = null; world = null; nameForm.hidden = true;
  chatLogEl.textContent = '';
  state = 'title'; screenT = 0; titleMenu.sel = 0; titleMenu.confirmReset = false; titleMenu.resetDone = 240;
  menuConfirmEl.hidden = true; menuMainEl.hidden = false;
  document.getElementById('mTitle').hidden = true;
  document.getElementById('mMsg').textContent = '진행 상황을 모두 지웠어요.';
  setTimeout(() => document.getElementById('mResume').focus(), 0);
});

// 어떤 키를 누르거나 화면을 눌러도, 탭으로 돌아와도: 멈춘 소리 장치를 다시 깨움 (채팅 입력 중 포함)
['pointerdown', 'keydown', 'focus'].forEach(ev => window.addEventListener(ev, () => audio.wake(), true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) audio.wake(); });
window.addEventListener('keydown', e => {
  // 메뉴 창이 열려 있으면: Esc로 닫기, 그 밖의 키는 게임에 전달하지 않음 (Tab·엔터는 버튼 조작용)
  if (gameMenuOpen) {
    if (e.code === 'Escape') { e.preventDefault(); if (!helpEl.hidden) closeHelp(); else if (!menuConfirmEl.hidden) document.getElementById('mResetNo').click(); else closeGameMenu(); }
    return;
  }
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;   // 채팅·이름 입력 중에는 게임 조작 안 함
  const acts = KEYMAP[e.code];
  if (!acts) return;
  e.preventDefault();
  for (const a of acts) { if (!e.repeat) input.taps.add(a); input.down[a] = true; }
  audio.unlock();
});
window.addEventListener('keyup', e => {
  const acts = KEYMAP[e.code];
  if (acts) for (const a of acts) input.down[a] = false;
});
window.addEventListener('blur', () => { input.down = {}; });

// 휴대폰 버튼
document.querySelectorAll('[data-act]').forEach(btn => {
  const acts = btn.dataset.act.split(' ');
  const on = e => {
    e.preventDefault();
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    for (const a of acts) { if (!input.down[a]) input.taps.add(a); input.down[a] = true; }
    btn.classList.add('on'); audio.unlock();
  };
  const off = () => { for (const a of acts) input.down[a] = false; btn.classList.remove('on'); };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointercancel', off);
  btn.addEventListener('lostpointercapture', off);
  btn.addEventListener('contextmenu', e => e.preventDefault());
});
document.getElementById('chatBtn').addEventListener('click', () => { audio.unlock(); if (state === 'play') openChat(); });

// 화면을 누르면 메뉴 선택
canvas.addEventListener('pointerdown', e => {
  audio.unlock();
  const r = canvas.getBoundingClientRect();
  handleTap((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H);
  if (state === 'hub' && world && world.jinView && world.jinView.pull) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } }
});
// 진의 볼을 잡고 끌기 / 놓기
canvas.addEventListener('pointermove', e => {
  const v = state === 'hub' && world && world.jinView;
  if (!v || !v.pull) return;
  const r = canvas.getBoundingClientRect();
  dragCheek((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H);
});
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { const v = state === 'hub' && world && world.jinView; if (v && v.pull) releaseCheek(); });

// 채팅창 열기/닫기
function openChat() {
  if (chatOpen) return;
  chatOpen = true;
  input.down = {};
  chatBox.hidden = false;
  sfx.chat();
  chatLogEl.classList.add('open');
  chatInput.value = '';
  updateGagLabel();
  setTimeout(() => chatInput.focus(), 0);
}
function closeChat() {
  chatOpen = false;
  chatBox.hidden = true;
  chatLogEl.classList.remove('open');
  chatInput.blur();
}
chatInput.addEventListener('keydown', e => {
  if (e.isComposing) return;               // 한글 조합 중인 엔터는 무시
  // 엔터: 입력한 명령 실행 (아무것도 안 썼으면 그냥 닫기). 이 엔터가 게임으로 전달되어 창이 다시 열리지 않게 막음
  if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const v = chatInput.value.trim(); closeChat(); if (v && state === 'play') executeCommand(v); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeChat(); }
});
document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => {
  closeChat();
  if (state === 'play') executeCommand(b.dataset.cmd);
}));
document.getElementById('chatClose').addEventListener('click', closeChat);
// 채팅창 오른쪽: 이번 라운드에 내린 명령 횟수
function updateGagLabel() { document.getElementById('gagLeft').textContent = `이번 라운드 명령 ${save.roundCmd || 0}번`; }

// 채팅 기록에 한 줄 추가
function chatLog(who, msg, color = '#fff') {
  who = fmt(who); msg = fmt(msg);
  const row = document.createElement('div');
  row.className = 'line';
  const b = document.createElement('b');
  b.textContent = who + ': ';
  b.style.color = color;
  const s = document.createElement('span');
  s.textContent = msg;
  row.append(b, s);
  chatLogEl.append(row);
  while (chatLogEl.children.length > 40) chatLogEl.firstChild.remove();
  chatLogEl.scrollTop = chatLogEl.scrollHeight;
  setTimeout(() => row.classList.add('old'), 9000);
}

/* ---------- 6. 저장 ---------- */
const SAVE_KEY = 'katsu-save-v2';
function defaultSave() {
  return {
    name: '', stage: 0, area: 0, inHub: false, rank: 0, roundCmd: 0, hwan: 4, gold: 30, armor: {}, htonic: {},
    team: ['jin'], lv: { jin: { hp: 0, atk: 0, spd: 0 } }, equip: {}, items: [], gifts: {}, keepsakes: [],
    jin: { aff: 10 }, xp: {}, skill: {}, relics: [], tonic: 0, cmdCount: 0, kills: 0, time: 0, wins: 0,
  };
}
let save = defaultSave();
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && s.team ? Object.assign(defaultSave(), s) : null; } catch (e) { return null; } }
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 저장이 막혀 있어도 게임은 계속 */ } }
let hasSave = !!loadSave();
{ const s0 = loadSave(); if (s0 && s0.name) { HERO = s0.name; document.getElementById('heroTitle').textContent = s0.name; document.getElementById('heroSub').textContent = '흑수와 함께 대관원으로'; } }
const hasItem = id => save.items.includes(id);
const hasRelic = id => (save.relics || []).includes(id);
// 흑수 레벨 (처치 경험치로 오름)
function heuksuLevel(id) { const xp = (save.xp || {})[id] || 0; return XP_LEVELS.filter(v => xp >= v).length; }
const skillLv = id => (save.skill || {})[id] || 0;

/* ---------- 7. 상점 물건 ---------- */
const SHOP_ITEMS = [
  { id: 'coat',   kind: 'katsu',  name: '낡은 외투',       desc: '{이름} 최대 체력 +4', price: 60 },
  { id: 'sandal', kind: 'katsu',  name: '가벼운 짚신',     desc: '{이름} 이동 속도 +12%', price: 50 },
  { id: 'pouch',  kind: 'katsu',  name: '돈주머니',       desc: '라운드를 깰 때 골드 +20', price: 70 },
  { id: 'seal',   kind: 'katsu',  name: '주인의 인장',     desc: '모든 흑수 공격력 +10%', price: 120 },
  { id: 'bell',   kind: 'katsu',  name: '은방울',          desc: '명령을 받은 흑수가 5초 동안 빨라짐', price: 80 },
  { id: 'charm',  kind: 'katsu',  name: '호신 부적',       desc: '{이름가} 공격을 30% 확률로 막아냄', price: 90 },
  // 흑수 무기 (흑수마다 무기 칸 1개) — gear: atk 공격력 +, spd 공격 속도 배율(작을수록 빠름), weak 상성 배율
  { id: 'claw',   kind: 'weapon', name: '날 세운 쇠발톱',  desc: '공격력 +2', price: 70,  gear: { atk: 2 } },
  { id: 'cord',   kind: 'weapon', name: '붉은 매듭 끈',    desc: '공격 속도 +25%', price: 70, gear: { cd: 0.8 } },
  { id: 'mask',   kind: 'weapon', name: '검은 탈',         desc: '상성 좋은 적에게 피해 3배', price: 100, gear: { weak: 3 } },
  { id: 'blade',  kind: 'weapon', name: '흑철 비수',       desc: '공격력 +4', price: 160, gear: { atk: 4 } },
  { id: 'sickle', kind: 'weapon', name: '사슬 낫',         desc: '공격력 +3, 공격 속도 +15%', price: 230, gear: { atk: 3, cd: 0.87 } },
  { id: 'fang',   kind: 'weapon', name: '용니 칼날',       desc: '공격력 +6, 공격 속도 +10%', price: 380, gear: { atk: 6, cd: 0.9 } },
  // 흑수 방어구 (흑수마다 방어구 칸 1개) — gear: hp 체력 +, def 받는 피해 배율, move 이동 속도 배율, regen 회복 배율
  { id: 'ring',   kind: 'armor',  name: '묵직한 쇠고리',   desc: '체력 +10', price: 60, gear: { hp: 10 } },
  { id: 'quilt',  kind: 'armor',  name: '누빈 흑포',       desc: '받는 피해 -15%', price: 90, gear: { def: 0.85 } },
  { id: 'cloak',  kind: 'armor',  name: '그림자 망토',     desc: '이동 속도 +15%', price: 90, gear: { move: 1.15 } },
  { id: 'herb',   kind: 'armor',  name: '약초 주머니',     desc: '체력 자동 회복 3배 빠름', price: 110, gear: { regen: 3 } },
  { id: 'mail',   kind: 'armor',  name: '사슬 속갑',       desc: '체력 +18, 받는 피해 -10%', price: 210, gear: { hp: 18, def: 0.9 } },
  { id: 'lamellar', kind: 'armor', name: '흑철 찰갑',      desc: '체력 +28, 받는 피해 -20%', price: 400, gear: { hp: 28, def: 0.8 } },
  // 흑수 수련 (여러 번 살 수 있음)
  { id: 'book',   kind: 'xp',     name: '흑수 수련서',     desc: '고른 흑수 경험치 +8', price: 60 },
  { id: 'htonic', kind: 'htonic', name: '흑수 보약',       desc: '고른 흑수 최대 체력 +3 (흑수마다 3번)', price: 80 },
  { id: 'hwanpack', kind: 'hwan', name: '흑수환 꾸러미',   desc: '흑수환 3개', price: 150 },
  { id: 'jerky',  kind: 'gift',   name: '말린 고기',       desc: '진에게 주는 선물 · 호감도 +6', price: 15, aff: 6 },
  { id: 'tea',    kind: 'gift',   name: '따뜻한 보리차',   desc: '진에게 주는 선물 · 호감도 +8', price: 20, aff: 8 },
  { id: 'whet',   kind: 'gift',   name: '좋은 숫돌',       desc: '진에게 주는 선물 · 호감도 +12', price: 35, aff: 12 },
  { id: 'tonic',  kind: 'tonic',  name: '보약',            desc: '주인공 최대 체력 +2 (최대 3번)', price: 45 },
];
const itemById = id => SHOP_ITEMS.find(i => i.id === id);

/* ---------- 8. 게임 상태 ---------- */
let state = 'title';        // title / intro / play / result / hub / gameover / ending
let paused = false;
let tick = 0;
let world = null;           // 지금 라운드(또는 휴식처)의 모든 것
let katsu = null;           // 주인공 몸체
let stageSave = null;       // 라운드 시작 때의 저장 (다시 도전용)
let screenT = 0;            // 지금 화면이 보인 시간
let result = null;          // 라운드 결과 정보
let menu = null;            // 휴식처 메뉴
let nextId = 1;
const titleMenu = { sel: 0 };

/* ---------- 9. 흑수 능력치 계산 ---------- */
// 흑수 한 명의 장비 (무기 칸, 방어구 칸). 예전 저장의 '쇠고리'는 무기 칸 → 방어구 칸으로 옮김
function gearOf(id) {
  if (!save.armor) save.armor = {};
  const w = itemById(save.equip[id]);
  if (w && w.kind === 'armor') { if (!save.armor[id]) save.armor[id] = w.id; delete save.equip[id]; }
  return [itemById(save.equip[id]), itemById(save.armor[id])].filter(Boolean);
}
function heuksuStats(id) {
  const d = HEUKSU[id];
  const lv = save.lv[id] || { hp: 0, atk: 0, spd: 0 };
  const L = heuksuLevel(id), SK = skillLv(id);
  // 장비 효과 합치기
  const g = { atk: 0, cd: 1, weak: 2, hp: 0, def: 1, move: 1, regen: 1 };
  for (const it of gearOf(id)) {
    const e = it.gear || {};
    g.atk += e.atk || 0; g.hp += e.hp || 0;
    g.cd *= e.cd || 1; g.def *= e.def || 1; g.move *= e.move || 1; g.regen *= e.regen || 1;
    if (e.weak) g.weak = Math.max(g.weak, e.weak);
  }
  const dmgMul = (1 + lv.atk * 0.25) * (1 + save.rank * 0.05) * (hasItem('seal') ? 1.1 : 1) * (1 + L * 0.06) * (1 + SK * 0.06);
  return boonStats({                                // 축복(라운드 한정) 반영 — rogue.js
    maxHp: d.hp + lv.hp * 4 + g.hp + L * 2 + ((save.htonic || {})[id] || 0) * 3,
    dmg: d.dmg * dmgMul + g.atk,
    speed: d.speed * (1 + lv.spd * 0.08) * g.move,
    cd: Math.round(d.cd * g.cd * (hasRelic('cord2') ? 0.88 : 1)),
    weakMul: g.weak,
    regen: g.regen,
    armor: d.armor * (hasRelic('scale') ? 0.85 : 1) * g.def,
    skillCd: 1 - SK * 0.18,                       // 비전 수련: 기술 대기시간 감소
  });
}
function katsuMaxHp() { return 10 + save.rank * 2 + (hasItem('coat') ? 4 : 0) + (save.tonic || 0) * 2 + (hasRelic('jade') ? 3 : 0) + boonHeroHp(); }

/* ---------- 10. 맵과 물리 ---------- */
function tileAt(tx, ty) {
  const m = world.map;
  if (tx < 0 || tx >= m.w || ty < 0) return 1;
  if (ty >= m.h) return 1;
  return m.g[ty * m.w + tx];
}
const solidAt = (tx, ty) => tileAt(tx, ty) === 1;

// 몸체를 속도만큼 움직이고 벽·바닥·발판과 부딪히게 함
function moveBody(b, drop) {
  b.hitWall = 0;
  b.x += b.vx;
  const top = Math.floor(b.y / T), bot = Math.floor((b.y + b.h - 0.01) / T);
  if (b.vx > 0) {
    const tx = Math.floor((b.x + b.w - 0.01) / T);
    for (let ty = top; ty <= bot; ty++) if (solidAt(tx, ty)) { b.x = tx * T - b.w; b.vx = 0; b.hitWall = 1; break; }
  } else if (b.vx < 0) {
    const tx = Math.floor(b.x / T);
    for (let ty = top; ty <= bot; ty++) if (solidAt(tx, ty)) { b.x = (tx + 1) * T; b.vx = 0; b.hitWall = -1; break; }
  }
  const prevBottom = b.y + b.h;
  b.y += b.vy;
  b.onGround = false; b.onOneWay = false;
  const left = Math.floor(b.x / T), right = Math.floor((b.x + b.w - 0.01) / T);
  if (b.vy > 0) {
    const ty = Math.floor((b.y + b.h - 0.01) / T);
    for (let tx = left; tx <= right; tx++) {
      const t = tileAt(tx, ty);
      if (t === 1 || (t === 2 && !drop && prevBottom <= ty * T + 0.5)) {
        b.y = ty * T - b.h; b.vy = 0; b.onGround = true; b.onOneWay = t === 2; break;
      }
    }
  } else if (b.vy < 0) {
    const ty = Math.floor(b.y / T);
    for (let tx = left; tx <= right; tx++) if (solidAt(tx, ty)) { b.y = (ty + 1) * T; b.vy = 0; break; }
  }
}
// 두 지점 사이에 벽이 없는지 (화살이 지나갈 수 있는지)
function lineClear(x0, y0, x1, y1) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6);
  for (let i = 1; i < steps; i++) {
    const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
    if (solidAt(Math.floor(x / T), Math.floor(y / T))) return false;
  }
  return true;
}

/* ---------- 11. 라운드 만들기 ---------- */
function makeDeco(theme, mapW, seed) {
  const rnd = mulberry32(seed);
  const layer = (factor, minW, maxW, minH, maxH, gapMin, gapMax) => {
    const arr = []; let x = -30; const end = mapW * factor + W + 40;
    while (x < end) {
      const w = Math.round(minW + rnd() * (maxW - minW)), h = Math.round(minH + rnd() * (maxH - minH));
      arr.push({ x, w, h, lit: rnd() }); x += w + gapMin + rnd() * (gapMax - gapMin);
    }
    return arr;
  };
  const stars = []; for (let i = 0; i < 50; i++) stars.push({ x: rnd() * W, y: rnd() * 90, b: rnd() });
  return { far: layer(0.15, 18, 36, 30, 70, 0, 10), near: layer(0.35, 20, 40, 18, 44, 6, 30), stars };
}

// 라운드 = 탐험 구역(자동 생성) 1~2곳 + 핵심 전장(손으로 만든 맵)
function buildStage(idx, area = 0) {
  const S0 = STAGES[idx];
  const nGen = areaCount(idx);
  const isGen = area < nGen;
  let map, info, S = S0, OB = null;
  if (isGen) {
    const g = generateArea(idx, area, Math.floor(Math.random() * 1e9));     // 들어갈 때마다 새 지형
    map = g.map; info = g.info;
    S = Object.assign({}, S0, { req: 'none', name: `${S0.name} · ${g.name}` });     // 탐험 구역은 출구까지 가면 통과
  } else {
    // 맵 크기는 build 안에서 쓰는 크기에 맞춰 미리 정해 둠
    const sizes = [[110, 30], [140, 36], [160, 22], [64, 90], [100, 40], [190, 34], [60, 100], [150, 32], [48, 104], [140, 34], [220, 44], [150, 46], [80, 34]];
    map = makeMap(sizes[idx][0], sizes[idx][1]);
    info = S0.build(map);
    OB = OBSTACLES[idx];
    if (OB) OB.blocks.forEach(b => map.fill(b[0], b[1], b[2], b[3], 1));   // 관문이 길을 막음
  }
  world = {
    kind: 'stage', idx, area, areaTotal: nGen + 1, final: !isGen, map, theme: THEMES[S.theme], stage: S, info,
    enemies: [], heuksu: [], projs: [], parts: [], texts: [], pickups: [], chests: [], clones: [],
    zones: info.zones || [], time: 0, cam: { x: 0, y: 0 }, shake: 0, banner: null,
    dying: 0, won: 0, survive: 0, waveIdx: 0, trapsDone: [], endlessT: 0, killsBy: {},
    exit: info.exit ? { x: info.exit[0] * T, y: (info.exit[1] + 1) * T - 24, w: 14, h: 24 } : null,
    deco: makeDeco(S.theme, map.w * T, idx * 97 + 5 + area * 13),
  };
  katsu = createKatsu(info.start[0] * T, (info.start[1] + 1) * T - 12);
  // 흑수 배치 (주인공 근처)
  save.team.forEach((id, i) => {
    const side = i % 2 ? 1 : -1;
    let x = katsu.x + side * (10 + Math.floor(i / 2) * 7);
    if (solidAt(Math.floor(x / T), Math.floor((katsu.y + 6) / T)) || solidAt(Math.floor((x + HEUKSU[id].w) / T), Math.floor((katsu.y + 6) / T))) x = katsu.x;
    world.heuksu.push(createHeuksu(id, x, katsu.y));
  });
  // 적 무리 배치
  (info.groups || []).forEach((g, gi) => {
    g.list.forEach((type, k) => {
      const d = ENEMY[type];
      const x = g.at[0] * T + (k - (g.list.length - 1) / 2) * 12;
      const y = d.fly ? g.at[1] * T - 20 - k * 4 : (g.at[1] + 1) * T - d.h;
      const e = createEnemy(type, x, y);
      e.group = gi; e.aggro = false; e.spawnT = 0;
      placeSafely(e);
      world.enemies.push(e);
    });
  });
  (info.chests || []).forEach(([tx, ty]) => world.chests.push({ x: tx * T, y: (ty + 1) * T - 8, w: 9, h: 8, open: false }));
  world.marks = (info.marks || []).map(([x, y, who, cmd]) => ({ x: x * T + T / 2, y: y * T, who, cmd, done: false }));
  world.waves = (info.waves || []).slice().sort((a, b) => a.t - b.t);
  world.cam.x = clamp(cxOf(katsu) - W / 2, 0, map.w * T - W);
  world.cam.y = clamp(cyOf(katsu) - H / 2, 0, map.h * T - H);
  world.mini = makeMinimap();
  world.nav = buildNav(map);
  world.ob = OB ? Object.assign({}, OB, { solved: false }) : null;
  banner(`ROUND ${idx + 1} · ${S.name} (${area + 1}/${nGen + 1})`);
  rogueAfterBuild();                                          // 갈림길 효과 · 정예 · 보물 도깨비 · 기연 (rogue.js)
}

function createKatsu(x, y) {
  return { x, y: y + 1, w: 11, h: 11, vx: 0, vy: 0, face: 1, onGround: false, hp: katsuMaxHp(), maxHp: katsuMaxHp(), inv: 0, coyote: 0, jumpBuf: 0, dropT: 0 };
}
function createHeuksu(id, x, y) {
  const d = HEUKSU[id], st = heuksuStats(id);
  return {
    id, x, y: y + 12 - d.h, w: d.w, h: d.h, vx: 0, vy: 0, face: 1, onGround: false,
    hp: st.maxHp, maxHp: st.maxHp, st, cd: rand(10, 30), specCd: rand(60, 120), down: 0, hurtT: 0,
    order: id === 'sul' ? { type: 'guard', label: ORDER_LABEL.guard } : { type: 'follow', label: ORDER_LABEL.follow },
    target: null, stuckT: 0, lastDist: 0, atkFx: 0, chargeT: 0, hitSet: null, dropT: 0, kills: 0, hasteT: 0, say: null,
    orbT: 600, transT: 0, transCd: 0, burnT: 0, retreatT: 0, hungry: false, pounce: false, staff: null, lashes: null,
  };
}
// 적이 벽 속에 박히거나 허공에 뜨지 않게, 가장 가까운 빈 자리로 옮김
function bodyFree(x, y, w, h) {
  for (let ty = Math.floor(y / T); ty <= Math.floor((y + h - 1) / T); ty++)
    for (let tx = Math.floor(x / T); tx <= Math.floor((x + w - 1) / T); tx++) if (tileAt(tx, ty) === 1) return false;
  return true;
}
function supported(x, y, w, h) {
  const ty = Math.floor((y + h + 1) / T);
  for (let tx = Math.floor(x / T); tx <= Math.floor((x + w - 1) / T); tx++) if (tileAt(tx, ty) !== 0) return true;
  return false;
}
// 양옆 3칸 안이 모두 2칸 넘는 벽으로 막힌 좁은 틈인지 (갇히는 자리)
function pocketed(x, y, w, h) {
  const l = Math.floor(x / T), r = Math.floor((x + w - 1) / T), ty = Math.floor((y + h - 1) / T);
  const wall = (tx) => tileAt(tx, ty) === 1 && tileAt(tx, ty - 1) === 1;
  let L = false, R = false;
  for (let d = 1; d <= 3; d++) { if (wall(l - d)) L = true; if (wall(r + d)) R = true; }
  return L && R;
}
// 적이 서 있어도 되는 자리: 벽과 겹치지 않고, 발밑이 있고, 좁은 틈이 아님
function goodSpot(e, x, y, fly) {
  return bodyFree(x, y, e.w, e.h) && (fly || (supported(x, y, e.w, e.h) && !pocketed(x, y, e.w, e.h)));
}
function placeSafely(e) {
  const fly = ENEMY[e.type].fly;
  if (goodSpot(e, e.x, e.y, fly)) return;
  const baseRow = Math.floor((e.y + e.h - 1) / T);
  let best = null, bestCost = 1e9;
  for (let dx = -96; dx <= 96; dx += 4) {
    const x = clamp(e.x + dx, T, world.map.w * T - T - e.w);
    for (let r = baseRow - 8; r <= baseRow + 10; r++) {
      const y = fly ? e.y + (r - baseRow) * T : (r + 1) * T - e.h;
      if (!goodSpot(e, x, y, fly)) continue;
      const cost = Math.abs(dx) + Math.abs(r - baseRow) * 10;
      if (cost < bestCost) { bestCost = cost; best = { x, y }; }
    }
  }
  if (best) { e.x = best.x; e.y = best.y; }
}
// 라운드 난이도: 라운드가 오를수록 적이 강해짐 (idx = 0~12)
//   체력 +10%씩, 이동 속도 +2.5%씩, 공격 빈도(쿨타임 줄어드는 속도) +3%씩, 9라운드부터 공격력 +1
function enemyLevel() { return world.kind === 'stage' ? world.idx : 0; }
function scaledStats(type, idx) {
  const d = ENEMY[type];
  if (!idx || type === 'boss') return null;
  return Object.assign({}, d, { speed: d.speed * (1 + idx * 0.025), dmg: d.dmg + (idx >= 8 ? 1 : 0) });
}
function createEnemy(type, x, y) {
  const d = ENEMY[type];
  const idx = enemyLevel();
  const scale = 1 + idx * 0.1;
  const hp = Math.round(d.hp * (type === 'boss' ? 1 : scale));
  return {
    stats: scaledStats(type, idx), tempo: type === 'boss' ? 1 : 1 + idx * 0.03,
    id: nextId++, type, x, y, w: d.w, h: d.h, vx: 0, vy: 0, hp, maxHp: hp, face: -1, onGround: false,
    hurtT: 0, spawnT: 30, state: 'idle', t: rand(20, 60), cd: rand(30, 90), atkCd: rand(20, 50), wind: 0,
    dead: false, aggro: true, group: -1, poisonT: 0, poisonDmg: 0, dropT: 0, tagsNow: null, phase: 1,
  };
}
function spawnAt(p, list) {
  const [tx, ty] = p;
  list.forEach((type, k) => {
    const d = ENEMY[type];
    const x = clamp(tx * T + (k % 3) * 10 - 10, T, world.map.w * T - T - d.w);
    const y = d.fly ? ty * T - k * 6 : (ty + 1) * T - d.h;
    const e = createEnemy(type, x, y);
    e.spawnT = 30 + k * 6;
    e.fromWave = true;
    rogueOnSpawn(e);                                           // 정예 변이 · 광기의 길
    placeSafely(e);
    world.enemies.push(e);
  });
}

// 미니맵 그림을 미리 만들어 둠 (맵 한 칸 = 1픽셀)
function makeMinimap() {
  const m = world.map;
  const c = document.createElement('canvas');
  c.width = m.w; c.height = m.h;
  const g = c.getContext('2d');
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const t = m.g[y * m.w + x];
    if (t) { g.fillStyle = t === 1 ? 'rgba(200,190,220,0.55)' : 'rgba(220,190,120,0.8)'; g.fillRect(x, y, 1, 1); }
  }
  return c;
}

/* ---------- 12. 효과 ---------- */
function burst(x, y, color, n, spd) {
  for (let i = 0; i < n; i++) world.parts.push({ x, y, vx: rand(-spd, spd), vy: rand(-spd * 1.2, spd * 0.4), life: rand(18, 32), max: 32, color, size: Math.random() < 0.5 ? 1 : 2, grav: 0.12 });
}
// 발밑에서 피어오르는 흙먼지 (착지, 말발굽)
function dust(x, y, n = 6) { for (let i = 0; i < n; i++) world.parts.push({ x: x + rand(-3, 3), y: y - rand(0, 2), vx: rand(-0.7, 0.7), vy: rand(-0.6, -0.1), life: rand(12, 22), max: 22, color: '#8a7e6c', size: 1.5, grav: 0.02 }); }
function smoke(x, y) { for (let i = 0; i < 10; i++) world.parts.push({ x: x + rand(-5, 5), y: y + rand(-6, 4), vx: rand(-0.4, 0.4), vy: rand(-0.6, -0.1), life: rand(20, 34), max: 34, color: '#2a2234', size: 2, grav: 0 }); }
function popText(x, y, str, color, size = 7) { world.texts.push({ x, y, str, color, life: 40, size }); }
function banner(str) { world.banner = { text: str, t: 160 }; }
function say(h, str) { h.say = { text: str, t: 150 }; }

/* ---------- 13. 피해 계산 ---------- */
// 흑수(h)가 적(e)을 공격. 상성·갑옷·방패를 따져 피해를 정함
function heuksuHit(h, e, base, opt = {}) {
  if (e.dead || e.spawnT > 0) return;
  const d = HEUKSU[h.id];
  const tags = enemyTags(e);
  let dmg = base;
  const weak = d.good.some(t => tags.includes(t));
  if (weak) dmg *= h.st.weakMul;
  if (tags.includes('armored') && !opt.pierce && !d.good.includes('armored')) dmg *= 0.5;
  if (tags.includes('shield') && !opt.pierce && !d.good.includes('shield')) {
    const fromFront = Math.sign(cxOf(h) - cxOf(e)) === e.face;
    if (fromFront) dmg *= 0.3;
  }
  dmg = Math.max(1, Math.round(dmg));
  hurtEnemy(e, dmg, Math.sign(cxOf(e) - cxOf(h)) || 1, weak, h, opt.knock || 1);
}
function hurtEnemy(e, dmg, dir, weak, by, knock = 1) {
  if (e.hidden || e.dead) return;
  // 미니보스: 평소엔 단단하고(피해 40%), 기를 모으는 동안엔 거의 안 통하며(25%), 파훼당해 휘청이면 크게 들어감(200%)
  dmg = boonDamage(e, dmg, by);                                // 축복: 탐욕 · 암습 · 독 공명
  if (e.mb) dmg = Math.max(1, Math.round(dmg * MB_TAKEN[e.mb.state]));
  e.hp -= dmg; e.hurtT = 8;
  boonOnHit(e, dmg, by);                                       // 축복: 화상 · 독 · 번개, 정예: 가시
  const heavy = ['knight', 'boss', 'captain'].includes(e.type) || !!e.mb;
  e.vx = dir * (heavy ? 0.6 : 1.8) * knock;
  if (!ENEMY[e.type].fly && !heavy) e.vy = Math.min(e.vy, -1.2);
  if (!e.aggro) aggroGroup(e);
  const crit = e.critHit; e.critHit = false;                   // 축복 「급소 찌르기」 치명타
  if (crit) { popText(cxOf(e), e.y - 8, `치명 ${dmg}!`, '#ff6a5a', 9); world.hitStop = Math.max(world.hitStop || 0, 3); burst(cxOf(e), cyOf(e), '#ff6a5a', 6, 2); }
  else popText(cxOf(e), e.y - 4, weak ? `${dmg}!` : String(dmg), weak ? '#ffb04a' : '#ffe9a8', weak ? 8 : 7);
  burst(cxOf(e), cyOf(e), weak ? '#ffb04a' : '#fff6d8', 4, 1.5);
  weak ? sfx.weak() : sfx.hit();
  if (e.hp <= 0) killEnemy(e, by);
}
function killEnemy(e, by) {
  if (e.dead) return;
  e.dead = true;
  burst(cxOf(e), cyOf(e), ENEMY[e.type].color, 14, 2.2);
  burst(cxOf(e), cyOf(e), '#ffffff', 5, 1.2);
  sfx.kill();
  save.kills++;
  world.shake = Math.max(world.shake, 3);
  const elite = enemyTags(e).includes('elite');
  if (elite || e.elite) world.hitStop = Math.max(world.hitStop || 0, 6);    // 강한 적을 쓰러뜨리면 잠깐 멈칫 (타격감)
  if (by) {
    by.kills++; world.killsBy[by.id] = (world.killsBy[by.id] || 0) + 1;
    gainXp(by, elite ? 5 : 1);
    if (hasRelic('incense') && Math.random() < 0.1 && katsu.hp < katsu.maxHp) { katsu.hp++; popText(cxOf(katsu), katsu.y - 8, '+1', '#7dffa0', 6); }
  }
  // 흑수환 떨어뜨리기
  const n = elite ? 4 : (Math.random() < (hasRelic('pouchH') ? 0.3 : 0.15) ? 1 : 0);
  for (let i = 0; i < n; i++) world.pickups.push({ kind: 'hwan', x: cxOf(e) + rand(-6, 6), y: cyOf(e), vx: rand(-1, 1), vy: rand(-2.5, -1), w: 5, h: 5, onGround: false, life: 1200 });
  const gc = elite ? 6 : (Math.random() < 0.6 ? 1 + Math.floor(Math.random() * 2) : 0);
  for (let i = 0; i < gc; i++) world.pickups.push({ kind: 'gold', amount: elite ? 5 : 2 + Math.floor(Math.random() * 3), x: cxOf(e) + rand(-6, 6), y: cyOf(e), vx: rand(-1.2, 1.2), vy: rand(-2.8, -1), w: 5, h: 5, onGround: false, life: 1200 });
  rogueOnKill(e, by);                                          // 축복 · 정예 변이 · 보물 도깨비
  if (e.type === 'boss') winStage();
  if (e.mb) {                                                  // 미니보스를 쓰러뜨리면 라운드 클리어
    world.mbDone = true;
    chatLog('안내', `미니보스 「${e.mb.def.name}」을(를) 쓰러뜨렸어요!`, '#ffe066');
    world.hitStop = 14; world.slowmo = 50; world.shake = 8;
    winStage();
    offerBoons('미니보스 격파 보상 — 축복을 하나 고르세요');      // 보상 축복 (고른 뒤 남은 보상을 주움)
  }
}
// 흑수 경험치: 레벨이 오르면 능력치를 다시 계산
function gainXp(h, n) {
  if (!save.xp) save.xp = {};
  const before = heuksuLevel(h.id);
  save.xp[h.id] = (save.xp[h.id] || 0) + n;
  const after = heuksuLevel(h.id);
  if (after > before) {
    h.st = heuksuStats(h.id);
    h.maxHp = h.st.maxHp; h.hp = Math.min(h.maxHp, h.hp + 4);
    popText(cxOf(h), h.y - 12, `Lv ${after}!`, '#ffe066', 8);
    burst(cxOf(h), cyOf(h), HEUKSU[h.id].accent, 12, 1.6);
    chatLog('안내', `${heuksuName(h.id)} 레벨 ${after}! (공격력·체력 상승)`, '#ffe066');
    sfx.pick();
  }
}
function aggroGroup(e) {
  e.aggro = true;
  if (e.group >= 0) world.enemies.forEach(o => { if (o.group === e.group) o.aggro = true; });
}
// 주인공이 피해를 받음
// src: 근접 공격을 한 적 (있으면 곁의 흑수가 「합」으로 막을 수 있음)
function hurtKatsu(dmg, dir, src) {
  const K = katsu;
  if (DEV.god && !(K.dodge > 0)) { if (src && DEV.clash) tryClash(src, dir); return; }   // 개발자 모드: 무적
  if (K.dodge > 0 && !world.dying && !world.won) {               // 회피 중: 피해 없음
    if (!K.dodgeShown) { K.dodgeShown = 20; popText(cxOf(K), K.y - 6, '회피!', '#c8b8ff', 7); onHeroDodge(); }
    return;
  }
  if (K.inv > 0 || world.dying || world.won) return;
  if (src && tryClash(src, dir)) return;                         // 곁의 흑수가 적의 공격을 받아침 (합)
  if (rogueBlockHit()) { K.inv = 30; popText(cxOf(K), K.y - 6, '막았다!', '#7ad86a'); return; }
  if (hasItem('charm') && Math.random() < 0.3) { popText(cxOf(K), K.y - 6, '막았다!', '#9ad8ff'); K.inv = 30; return; }
  if (K.shield) { K.shield = false; K.inv = 40; popText(cxOf(K), K.y - 6, '여의주가 막았다!', '#ffd84a'); burst(cxOf(K), cyOf(K), '#ffd84a', 10, 1.4); return; }
  const sul = world.heuksu.find(h => h.id === 'sul' && h.down <= 0 && Math.hypot(cxOf(h) - cxOf(K), cyOf(h) - cyOf(K)) < 30);
  if (sul && Math.random() < 0.6) { K.inv = 40; hurtHeuksu(sul, dmg, dir); say(sul, '컹! 제가 맞을게요!'); return; }
  K.hp -= dmg; K.inv = 60;
  breakCombo();                                                  // 맞으면 연속 처치가 끊김
  K.vx = dir * 2.2; K.vy = -2;
  world.shake = 6;
  sfx.hurt();
  popText(cxOf(K), K.y - 4, '-' + dmg, '#ff7b7b');
  burst(cxOf(K), cyOf(K), '#ff6a6a', 8, 1.8);
  if (K.hp <= 0) { K.hp = 0; world.dying = 90; chatLog('안내', '{이름가} 쓰러졌습니다...', '#ff9a9a'); }
}
function hurtHeuksu(h, dmg, dir) {
  if (h.down > 0 || h.clashT > 0 || DEV.god) return;                // 개발자 모드 무적이면 흑수도 안 다침                        // 합을 겨루는 순간에는 안 맞음
  dmg = Math.max(1, Math.round(dmg * h.st.armor));
  h.hp -= dmg; h.hurtT = 8;
  h.vx = dir * 1.6; h.vy = -1.5;
  popText(cxOf(h), h.y - 4, '-' + dmg, '#ff9a9a', 6);
  if (h.hp <= 0 && rogueRevive(h)) return;                      // 불사조 깃털
  if (h.hp <= 0) {
    h.hp = 0; h.down = hasRelic('feather') ? 300 : 600;     // 10초(깃털이 있으면 5초) 동안 쓰러져 있다가 다시 일어남
    smoke(cxOf(h), cyOf(h));
    chatLog('안내', `${heuksuName(h.id)}이(가) 쓰러졌어요. 10초 뒤에 일어나요.`, '#ff9a9a');
  }
}

/* ---------- 14. 주인공 조작 ---------- */
// 묘가 주인공을 업고 벽을 뛰어넘을 곳 찾기 (dir: -1 왼쪽, 1 오른쪽, 'up' 위층)
function carryTarget(dir) {
  const K = katsu, kx = Math.floor(cxOf(K) / T), ky = Math.floor((K.y + K.h - 0.5) / T);
  if (dir === 'up') { const s = findStandAbove(cxOf(K), K.y + K.h); return s ? (crossesObstacle(cxOf(K), K.y + K.h, s.x, s.y) ? { blocked: true } : { x: s.x, y: s.y }) : null; }
  // 앞쪽 26칸 안에 몸을 막는 벽이 있으면 그 너머부터, 없으면 8칸 앞부터 내려설 곳을 찾음
  let start = 8;
  for (let d = 1; d <= 26; d++) {
    const tx = kx + dir * d;
    if (tx <= 0 || tx >= world.map.w - 1) break;
    if (tileAt(tx, ky) === 1 || tileAt(tx, ky - 1) === 1) { start = d + 1; break; }
  }
  for (let d = start; d <= start + 18; d++) {
    const tx = kx + dir * d;
    if (tx <= 0 || tx >= world.map.w - 1) break;
    if (tileAt(tx, ky) === 1 || tileAt(tx, ky - 1) === 1) continue;                     // 아직 벽 속 (두꺼운 벽)
    for (const dy of [0, -1, 1, -2, 2, -3, 3, 4, 5, 6]) if (navStand(tx, ky + dy) && navStand(tx + dir, ky + dy)) {
      const t = { x: (tx + dir) * T + T / 2, y: (ky + dy + 1) * T };
      return crossesObstacle(cxOf(K), K.y + K.h, t.x, t.y) ? { blocked: true } : t;
    }
  }
  return null;
}
// 업어 넘기기 시작: 묘가 주인공 곁으로 순간 이동해 업고, 포물선을 그리며 뛰어넘음
function startCarry(h, target) {
  const K = katsu;
  if (world.ride) dismount();
  smoke(cxOf(h), cyOf(h));
  h.x = cxOf(K) - h.w / 2; h.y = K.y - h.h + 2;
  const x0 = cxOf(K), y0 = K.y + K.h;
  // 지나가는 길에서 가장 높은 벽보다 높이 뛰도록 높이를 정함
  let topY = Math.min(y0, target.y);
  for (let x = Math.min(x0, target.x); x <= Math.max(x0, target.x); x += T) {
    for (let ty = Math.floor(Math.min(y0, target.y) / T) - 1; ty > 0; ty--) { if (tileAt(Math.floor(x / T), ty) !== 1) { topY = Math.min(topY, (ty + 1) * T); break; } }
  }
  world.carry = { h, t: 0, dur: 54, x0, y0, x1: target.x, y1: target.y, peak: Math.max(20, Math.min(y0, target.y) - topY + 18) };
  K.inv = Math.max(K.inv, 70);
  sfx.jump();
}
function updateCarry() {
  const c = world.carry, K = katsu, h = c.h;
  c.t++;
  const p = Math.min(1, c.t / c.dur);
  const fx = c.x0 + (c.x1 - c.x0) * p;
  const fy = c.y0 + (c.y1 - c.y0) * p - 4 * c.peak * p * (1 - p);     // 포물선
  K.x = fx - K.w / 2; K.y = fy - K.h; K.vx = 0; K.vy = 0;
  h.x = fx - h.w / 2; h.y = K.y - h.h + 3; h.face = Math.sign(c.x1 - c.x0) || 1;
  if (c.t % 3 === 0) world.parts.push({ ghost: 'myo', x: h.x, y: h.y, face: h.face, life: 12, max: 12, vx: 0, vy: 0, grav: 0 });
  if (p >= 1) {
    world.carry = null;
    K.onGround = true;
    h.x = cxOf(K) + h.face * 10 - h.w / 2; h.y = K.y + K.h - h.h; h.path = null; h.wp = null;
    dust(cxOf(K), K.y + K.h); say(h, '착지 완료!');
    for (const m of world.marks || []) if (Math.abs(m.x - (c.x0 + c.x1) / 2) < 70 && Math.abs(m.y - Math.min(c.y0, c.y1)) < 90) m.done = true;
  }
}

function updateKatsu() {
  const K = katsu;
  const dir = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
  // 높은 벽에 막혀 계속 밀고 있으면 묘에게 부탁하라는 안내 (라운드마다 한 번)
  if (K.hitWall && dir && K.onGround) K.wallT = (K.wallT || 0) + 1; else K.wallT = 0;
  if (K.wallT > 90 && !world.wallTip && world.kind === 'stage') {
    world.wallTip = true;
    const hasMyo = save.team.includes('myo');
    banner(hasMyo ? '벽이 높아요! 엔터 → "묘, 나를 벽 너머로 데려다 줘"' : '벽이 높아요. 다른 길을 찾아보세요.');
    if (hasMyo) chatLog('팁', '점프로 넘을 수 없는 벽은 묘가 업고 뛰어넘어 줘요. "묘, 나를 벽 너머로 데려다 줘" / "묘, 위로 데려다 줘"', '#ffe066');
  }
  if (K.inv > 0) K.inv--;
  if (K.dropT > 0) K.dropT--;
  if (K.hideT > 0) K.hideT--;
  // 회피(대시): Shift / C / L. 짧게 빠르게 미끄러지며 그동안 어떤 공격도 맞지 않음
  if (K.dashCd > 0) K.dashCd--;
  if (K.dodgeShown > 0) K.dodgeShown--;
  if (K.dodge > 0) K.dodge--;
  if (input.pressed('dash') && K.dashCd <= 0 && !world.ride && world.kind === 'stage') {
    K.dashT = 10; K.dashDir = dir || K.face; K.face = K.dashDir;
    K.dashCd = Math.round(42 * dashCdMul());
    K.dodge = 10 + dodgeBonus();
    sfx.jump(); dust(cxOf(K), K.y + K.h, 4);
    onHeroDash();
  }
  if (K.dashT > 0) {
    K.dashT--;
    K.vx = K.dashDir * 4; K.vy = 0;
    if (tick % 2 === 0) world.parts.push({ x: cxOf(K) + rand(-3, 3), y: cyOf(K) + rand(-3, 3), vx: -K.dashDir * 0.4, vy: 0, life: 12, max: 12, color: '#6a5a8a', size: 2, grav: 0 });
    moveBody(K, false);
    return;
  }
  const spd = 1.4 * (hasItem('sandal') ? 1.12 : 1) * (world.ride ? 2.3 : 1) * heroSpeedMul();   // 오를 타면 2.3배
  if (K.boostT > 0) K.boostT--;                                                  // 장대 뛰기: 날아가는 동안 속도 유지
  else K.vx += (dir * spd - K.vx) * (K.onGround ? 0.35 : 0.2);
  if (dir) K.face = dir;
  if (K.flyT > 0 && K.vy >= 0) K.flyT = 0;                                     // 천장에 막히거나 다 오르면 던져진 상태 끝
  if (K.flyT > 0) { K.flyT--; if (tick % 2 === 0) world.parts.push({ x: cxOf(K) + rand(-3, 3), y: K.y + K.h, vx: 0, vy: 0.4, life: 14, max: 14, color: '#e8d8b0', size: 1, grav: 0 }); }
  const g = K.flyT > 0 ? GRAVITY * 0.2                                            // 축이 던져 올린 동안: 중력이 약해 높이 솟음
    : (!input.held('jump') && K.vy < -1) ? GRAVITY * 2.2 : GRAVITY;               // 점프 키를 빨리 떼면 낮게 뜀
  K.vy = Math.min(K.vy + g, 6);
  if (K.onGround) K.coyote = 6; else if (K.coyote > 0) K.coyote--;
  if (input.pressed('jump')) K.jumpBuf = 7; else if (K.jumpBuf > 0) K.jumpBuf--;
  if (K.jumpBuf > 0) {
    if (input.held('down') && K.onOneWay) { K.dropT = 12; K.jumpBuf = 0; }     // 아래+점프: 발판 아래로
    else if (K.coyote > 0) { K.vy = -4.4; K.coyote = 0; K.jumpBuf = 0; sfx.jump(); }
  }
  moveBody(K, K.dropT > 0);
}

/* ---------- 흑수의 이동·보조 능력 (UTILS) ---------- */
function sayLog(h, line) { say(h, line); chatLog(heuksuName(h.id), line, HEUKSU[h.id].accent); }
// 흑수를 주인공 옆으로 불러옴 (그림자 도약)
function summonBeside(h) {
  smoke(cxOf(h), cyOf(h));
  h.x = cxOf(katsu) - katsu.face * 12 - h.w / 2; h.y = katsu.y + katsu.h - h.h; h.vx = 0; h.vy = 0; h.path = null; h.wp = null;
  smoke(cxOf(h), cyOf(h));
}
// 능력 사용. 쓸 수 없으면 이유(문장)를 돌려줌
function useUtil(h) {
  const K = katsu;
  switch (h.id) {
    case 'jin': K.shield = true; burst(cxOf(K), cyOf(K), '#bfe2f2', 14, 1.4); sayLog(h, '...지켜 주마.'); break;
    case 'chuk':
      if (!K.onGround) return '땅에 서 있을 때만 던져 올릴 수 있어요.';
      // 던져 올리기: 0.57초(34프레임) 동안 중력이 1/5로 줄어 약 29칸 높이까지 솟구침 (위로 긴 통로를 빠르게 오름)
      summonBeside(h); K.vy = -7.2; K.flyT = 34; K.coyote = 0; K.jumpBuf = 0; world.shake = 3; sfx.boom(); sayLog(h, '...날아라.'); break;
    case 'ja': {   // 정찰: 20초 동안 미니맵에 모든 적 표시 + 자가 남은 적을 찾아다니며 처치
      world.scoutT = 1200;
      const left = world.enemies.filter(e => !e.dead).length;
      banner(`정찰: 이 구역의 적 ${left}명`);
      if (left) {
        giveOrder(h, { type: 'hunt', filter: { pivot: { x: 0, y: 0 }, pick: 'nearest', range: 1e9 }, label: '정찰한 남은 적 사냥' });
        sayLog(h, `찍찍, 다 보인다~ 남은 ${left}명, 내가 찾아가서 처리할게!`);
      } else sayLog(h, '찍찍, 이 구역엔 적이 없어~');
      break;
    }
    case 'yu': world.cryT = 600; world.heuksu.forEach(m => burst(cxOf(m), cyOf(m), '#ff6a4a', 6, 1.2)); sfx.transform(); sayLog(h, '싸우자아아! 더 싸우자!'); break;
    case 'mi':
      if (K.hp >= K.maxHp) return '이미 체력이 가득해요.';
      K.hp = Math.min(K.maxHp, K.hp + 4); burst(cxOf(K), cyOf(K), '#f2e8b0', 12, 1.2); sfx.pet(); sayLog(h, '따, 따뜻하죠...?'); break;
    case 'sa': K.hideT = 480; smoke(cxOf(K), cyOf(K)); sayLog(h, '스으... 그림자 속으로.'); break;
    case 'hae':
      world.heuksu.forEach(m => { if (m.down > 0) { m.down = 0; m.hp = Math.ceil(m.maxHp * 0.4); } else m.hp = Math.min(m.maxHp, m.hp + Math.ceil(m.maxHp * 0.4)); burst(cxOf(m), cyOf(m), '#ffb0a0', 6, 1); });
      sfx.pick(); sayLog(h, '꿀꿀, 다 같이 먹어요!'); break;
    case 'in': {
      let n = 0;
      for (const e of world.enemies) if (!e.dead && e.type !== 'boss' && Math.min(Math.hypot(cxOf(e) - cxOf(h), cyOf(e) - cyOf(h)), Math.hypot(cxOf(e) - cxOf(K), cyOf(e) - cyOf(K))) < 130) { e.stunT = 150; n++; }
      world.shake = 6; sfx.boom(); sayLog(h, n ? '크아앙!' : '크아앙! ...근처에 적이 없군.'); break;
    }
    case 'sin':
      if (!K.onGround) return '땅에 서 있을 때만 장대 뛰기를 할 수 있어요.';
      summonBeside(h); K.vy = -5.6; K.vx = K.face * 4; K.boostT = 40; K.coyote = 0; sfx.whoosh(); sayLog(h, '끼끼, 날아라!'); break;
    default: return '이 흑수는 그런 능력이 없어요.';
  }
  h.utilCd = Math.round(UTILS[h.id].cd * 60 * (hasRelic('silvergag') ? 0.75 : 1));   // 은 피리: 대기시간 25% 감소
  return null;
}
// 오 타기: 오의 등에 타면 이동 속도 2.3배
function startRide(o) {
  if (world.carry) return;
  summonBeside(o);
  world.ride = { h: o, rearT: RIDE_REAR, trail: [], eye: [], lines: [], air: false };   // rearT: 앞발 들고 일어서는 시간
  o.order = { type: 'follow', label: '주인공을 태움' };
  dust(cxOf(o) - 4, o.y + o.h, 10); world.shake = Math.max(world.shake, 2);
  sfx.whoosh();
  sayLog(o, '타라. 달린다!');
}
function dismount() {
  const o = world.ride && world.ride.h;
  world.ride = null;
  if (!o) return;
  o.x = cxOf(katsu) - katsu.face * 14 - o.w / 2; o.y = katsu.y + katsu.h - o.h; o.path = null; o.wp = null;
  o.order = { type: 'follow', label: ORDER_LABEL.follow };
  sayLog(o, '내렸다.');
}
// 타고 있는 동안 오는 주인공 밑에 붙어 다님
function syncRide() {
  const o = world.ride.h;
  if (o.say && --o.say.t <= 0) o.say = null;               // 타는 동안엔 평소 갱신이 멈추므로 말풍선 시간을 여기서 줄임
  if (o.down > 0 || world.carry) { dismount(); return; }
  o.x = cxOf(katsu) - o.w / 2; o.y = katsu.y + katsu.h - o.h; o.vx = katsu.vx; o.vy = 0; o.face = katsu.face;
  // 달리는 박자: 빠를수록 다리가 빨리 움직임
  const sp = Math.abs(katsu.vx);
  o.gallop = (o.gallop || 0) + (sp > 0.25 ? 0.1 + sp * 0.06 : 0);
  o.galloping = sp > 0.25 && katsu.onGround;
  const beat = Math.floor(o.gallop / Math.PI);                       // 다리가 한 바퀴 돌 때마다 발굽이 땅을 침
  // 달리는 말에 부딪힌 적은 작은 피해를 입고 튕겨 나감 (같은 적은 0.6초에 한 번)
  if (sp > 1.2) {
    const hx = cxOf(o) + o.face * 6, hy = o.y + o.h - 10;
    for (const e of world.enemies) {
      if (e.dead || e.spawnT > 0 || (e.rideHitT || 0) > tick) continue;
      if (Math.abs(cxOf(e) - hx) < 12 + e.w / 2 && Math.abs(cyOf(e) - hy) < 10 + e.h / 2) {
        e.rideHitT = tick + 36;
        hurtEnemy(e, Math.max(1, Math.round(1 + sp * 0.4)), o.face, false, o, 1.6);   // 속도에 따라 1~2 피해
      }
    }
  }
  if (o.galloping && beat !== o.lastBeat) {
    o.lastBeat = beat; dust(cxOf(o) - o.face * 9, o.y + o.h, sp > 2 ? 4 : 2); if (beat % 2 === 0) sfx.hoof();
    if (sp > 2.2) for (let i = 0; i < 2; i++) world.parts.push({ x: cxOf(o) - o.face * rand(4, 9), y: o.y + o.h - 1, vx: -o.face * rand(0.6, 1.6), vy: -rand(0.6, 1.6), life: 10, max: 10, color: pick(['#ffd84a', '#fff6c8']), size: 1, grav: 0.12 });   // 빠르면 발굽에서 불티
  }
  updateRideFx(o, sp);
}
// 멋 효과: 일어서기 시간, 착지 먼지, 잔상 · 외눈 빛 꼬리 · 바람 줄 기록
const RIDE_REAR = 26;            // 올라탈 때 앞발 들고 일어서는 시간 (프레임)
const RIDE_FAST = 1.6;           // 이 속도보다 빠르면 잔상 · 바람 줄이 생김
function updateRideFx(o, sp) {
  const R = world.ride;
  if (R.rearT > 0) R.rearT--;
  // 공중에서 땅에 닿는 순간: 먼지가 크게 일고 화면이 살짝 흔들림
  if (!katsu.onGround) R.air = true;
  else if (R.air) { R.air = false; dust(cxOf(o), o.y + o.h, 10); world.shake = Math.max(world.shake, 1.5); sfx.hoof(); }
  // 잔상: 빠를 때 3프레임마다 지금 모습을 기록 (최대 3개). 느려지면 하나씩 사라짐
  if (sp > RIDE_FAST && tick % 3 === 0) R.trail.unshift({ x: o.x, y: o.y, w: o.w, h: o.h, kx: katsu.x, ky: katsu.y, face: o.face, gallop: o.gallop, galloping: o.galloping });
  if (R.trail.length > 3 || (sp <= RIDE_FAST && R.trail.length && tick % 3 === 0)) R.trail.pop();
  // 외눈 빛 꼬리: 눈 위치를 매 프레임 기록 (최대 10개)
  const bob = o.galloping ? -Math.abs(Math.sin(o.gallop)) * 0.9 : 0;
  R.eye.unshift({ x: cxOf(o) + o.face * 7.5 * HORSE_S, y: o.y + o.h + (-14.6 + bob) * HORSE_S });
  if (R.eye.length > (sp > RIDE_FAST ? 10 : 2)) R.eye.length = sp > RIDE_FAST ? 10 : 2;
  // 바람 줄: 몸 뒤로 흘러가는 가는 흰 줄
  if (sp > 1.8 && tick % 2 === 0) R.lines.push({ x: cxOf(o) - o.face * rand(6, 16), y: o.y + o.h - rand(3, 20), len: rand(6, 12) * sp / 2, face: o.face, life: 10 });
  for (const l of R.lines) { l.life--; l.x -= l.face * 1.2; }
  R.lines = R.lines.filter(l => l.life > 0);
}
// 말 뒤쪽 효과 그리기 (말보다 먼저): 바람 줄 → 잔상 → 외눈 빛 꼬리
function drawRideFx(h) {
  const R = world.ride;
  for (const l of R.lines) { ctx.globalAlpha = l.life / 10 * 0.6; vLine('#e8eaf6', 0.6, [l.x, l.y, l.x - l.face * l.len, l.y]); }
  R.trail.forEach((g, i) => {
    ctx.globalAlpha = 0.26 - i * 0.07;
    drawRideHorse(Object.assign({}, h, { x: g.x, y: g.y, face: g.face, gallop: g.gallop, galloping: g.galloping }), { ghost: true });
    drawKatsu(g.kx, g.ky - RIDE_LIFT, g.face, save.rank);
  });
  ctx.globalAlpha = 1;
  if (R.eye.length > 2) {
    const A = HEUKSU.o.accent;
    ctx.save(); ctx.shadowColor = A; ctx.shadowBlur = 5; ctx.lineCap = 'round';
    for (let i = 1; i < R.eye.length; i++) {
      ctx.globalAlpha = (1 - i / R.eye.length) * 0.85;
      vLine(A, 2 * (1 - i / R.eye.length) + 0.4, [R.eye[i - 1].x, R.eye[i - 1].y, R.eye[i].x, R.eye[i].y]);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
/* ---------- 말이 된 오 그리기 (태우고 있을 때) ----------
   평소 오의 귀여운 모습(검은 네모 얼굴, 삿갓과 귀, 두꺼운 목도리)을 살리고 눈은 묘처럼 하나로,
   짧고 통통한 다리 4개로 달리는 작은 조랑말 모습. 목은 길게 빼지 않고 머리를 몸에 바로 붙임.
   좌표: (0, 0) = 두 발 사이 땅, 앞쪽이 +x */
const HORSE_S = 1;              // 말이 된 오의 크기 배율 (평소 흑수와 비슷한 크기)
const RIDE_LIFT = 10;           // 주인공이 말 등에 앉는 높이
// opt.ghost: 잔상으로 그릴 때 (일어서기 · 공중 자세 · 기록은 건너뜀)
function drawRideHorse(h, opt = {}) {
  const A = HEUKSU.o.accent, st = HK_STYLE.o, R = world.ride || {};
  const run = h.galloping, ph = h.gallop || 0;
  const rear = opt.ghost ? 0 : (R.rearT || 0) / RIDE_REAR;                       // 1 → 0: 앞발 들고 일어섬
  const air = !opt.ghost && !katsu.onGround && rear <= 0;                          // 점프 중: 도약 자세
  const sp = Math.abs(katsu.vx);
  const bob = run ? -Math.abs(Math.sin(ph)) * 0.9 : Math.sin(tick * 0.05) * 0.25;   // 달리면 몸이 통통 들썩임
  const wind = run || air ? 1 + Math.min(1, sp * 0.3) : 0.3, wv = Math.sin(tick * 0.3) * wind;
  ctx.save();
  ctx.translate(cxOf(h), h.y + h.h);
  ctx.scale((h.face || 1) * HORSE_S, HORSE_S);
  // 몸 기울기: 일어설 땐 뒷발을 축으로 크게 뒤로 젖힘, 달릴 땐 앞뒤로 흔들, 공중에선 오를 때 고개를 들고 내려올 때 숙임
  let rot = 0, pvx = 0, pvy = -8;
  if (rear > 0) { rot = -Math.sin(rear * Math.PI) * 0.6; pvx = -6; pvy = 0; }
  else if (air) rot = clamp(katsu.vy * 0.05, -0.28, 0.28);
  else if (run) rot = Math.sin(ph * 2) * 0.045 * Math.min(1, sp / 2);
  if (rot) { ctx.translate(pvx, pvy); ctx.rotate(rot); ctx.translate(-pvx, -pvy); }
  if (!opt.ghost) h.rideXf = { rot, px: pvx, py: pvy };                          // 주인공도 같은 각도로 기울게
  const legTop = -5.5 + bob;
  // 다리 하나: 짧고 통통한 허벅지 + 정강이. off = 다리마다 박자 차이
  const leg = (hx, off, col) => {
    const t = ph + off, front = hx > 0;
    let a1 = run ? Math.sin(t) * 0.7 : 0.04;                                     // 앞뒤로 휘두름
    let bend = run ? Math.max(0, Math.sin(t + 1.2)) * 1.1 : 0.1;                // 무릎 굽힘
    if (air) { a1 = front ? 0.95 : -0.85; bend = front ? 1.2 : 0.25; }           // 공중: 앞발은 접어 앞으로, 뒷발은 뒤로 쭉
    if (rear > 0 && front) { a1 = 0.6 + Math.sin(tick * 0.6 + off * 3) * 0.6; bend = 1.1; }   // 일어설 때 앞발을 허공에 휘저음
    const kx = hx + Math.sin(a1) * 2.7, ky = legTop + Math.cos(a1) * 2.7;
    const a2 = a1 - bend * (hx > 0 ? -1 : 1) * 0.8;
    const fx = kx + Math.sin(a2) * 2.7, fy = Math.min(ky + Math.cos(a2) * 2.7, 0);
    vLine(col, 2.3, [hx, legTop - 1, kx, ky]);
    vLine(col, 1.9, [kx, ky, fx, fy]);
    vRound('#141218', fx - 1.1, fy - 1, 2.2, 1.3, 0.5);                         // 발굽
  };
  // 뒤쪽(먼 쪽) 다리 2개는 몸 뒤에 어둡게
  leg(-5.5, Math.PI * 0.15, HK.shade); leg(4.5, Math.PI * 0.85, HK.shade);
  // 꼬리: 짧은 털 뭉치가 바람에 날림
  for (let k = 0; k < 3; k++) vCurve(k % 2 ? '#b4b4c0' : A, 0.65 - k * 0.1, -8, -10 + bob + k * 0.5, -9.6 - wind * 0.6, -9.6 + bob + wv * 0.6 + k * 0.5, -10.6 - wind, -8 + bob - wv * 0.6 + k * 0.8);
  // 목도리 끝자락: 등 뒤로 날림
  vRibbon(st.scarf, 3.5, -10.2 + bob, -1.5, -12 + bob + wv, -6 - wind * 2.5, -11.5 + bob - wv * 1.2, 1.9, 0.8);
  // 몸통: 둥근 네모 (평소 흑수처럼 통통하게)
  vRound(HK.body, -8.5, -11.5 + bob, 16, 7, 3);
  vRound(HK.shade, -8.5, -11.5 + bob, 2, 7, 1.6);                               // 엉덩이 쪽 그늘
  vLine(HK.rim, 0.35, [-6, -11.1 + bob, 3, -11.1 + bob]);                       // 등 위쪽 빛
  vLine('rgba(0,0,0,0.25)', 0.45, [-6.5, -5.2 + bob, 5, -5.2 + bob]);           // 배 아래 그늘
  // 안장 깔개 (주인공이 앉는 곳)
  vRound('#3b2a30', -4.5, -12.2 + bob, 7.5, 2.6, 1);
  vLine(A, 0.35, [-4, -10.3 + bob, 2.5, -10.3 + bob]);
  vLine('#2a1e24', 0.5, [1.2, -10 + bob, 1.2, -7 + bob]);                       // 등자 끈
  vRound('#8d8f98', 0.4, -7.4 + bob, 1.6, 0.9, 0.3);                            // 등자
  // 머리: 평소 오의 네모 얼굴을 몸 앞쪽 위에 바로 붙임 (긴 목 없음) + 작은 주둥이
  vRound(HK.body, 3, -18.5 + bob, 9, 8.5, 2.2);
  vRound(HK.body, 10, -14 + bob, 3.8, 3.6, 1.3);
  vLine(HK.rim, 0.3, [4.5, -18.1 + bob, 10.5, -18.1 + bob]);
  vCircle('#141218', 13, -12.2 + bob, 0.35);                                    // 콧구멍
  // 갈기: 머리 뒤쪽에 짧은 털 몇 가닥
  for (let k = 0; k < 3; k++) { const my = -17 + bob + k * 1.8; vCurve(k % 2 ? '#b4b4c0' : A, 0.6, 3.2, my, 1.8 - wind * 0.6, my + 0.4 + wv * 0.3, 0.8 - wind, my + 1.4 - wv * 0.4); }
  // 목도리: 머리와 몸이 만나는 곳을 두껍게 감쌈
  vRound(st.scarf, 2.4, -11.8 + bob, 8.8, 3, 1.4);
  vLine('rgba(255,255,255,0.14)', 0.3, [3, -11.3 + bob, 10.6, -11.3 + bob]);
  vLine('rgba(0,0,0,0.22)', 0.4, [3, -9.8 + bob, 10.6, -9.9 + bob]);
  // 얼굴: 삿갓 그늘 + 빛나는 외눈 (묘처럼 얼굴 가운데에 눈 하나, 가끔 깜빡임)
  vRound('rgba(0,0,0,0.3)', 3.5, -17.6 + bob, 8, 1.3, 0.6);
  const blink = ((tick + 41) % 230) < 6;
  ctx.save(); ctx.shadowColor = A; ctx.shadowBlur = 4;
  vPath(A, () => ctx.ellipse(7.5, -14.6 + bob, 0.65, blink ? 0.25 : 0.9, 0, 0, Math.PI * 2));
  ctx.restore();
  // 귀 + 삿갓 (평소 오처럼)
  const hx0 = 7.5, hy0 = -18 + bob;
  for (const s of [-1, 1]) vPath(HK.body, () => { ctx.moveTo(hx0 + s * 1.6, hy0 - 2.2); ctx.lineTo(hx0 + s * 2.5, hy0 - 4.8); ctx.lineTo(hx0 + s * 3.6, hy0 - 1.8); ctx.closePath(); });
  vPath(HK.hat, () => { ctx.moveTo(hx0 - 6.2, hy0); ctx.lineTo(hx0 + 6.2, hy0); ctx.lineTo(hx0, hy0 - 3.2); ctx.closePath(); });
  vLine(HK.straw, 0.3, [hx0, hy0 - 3.2, hx0 - 3, hy0]); vLine(HK.straw, 0.3, [hx0, hy0 - 3.2, hx0 + 3, hy0]);
  vLine(HK.hatDark, 0.5, [hx0 - 6.2, hy0, hx0 + 6.2, hy0]);
  // 고삐: 주둥이에서 주인공 손 쪽으로
  vCurve('#5a4634', 0.35, 12, -12.5 + bob, 7, -11 + bob, 1.5, -RIDE_LIFT - 4 + bob);
  // 앞쪽(가까운 쪽) 다리 2개는 몸 앞에
  leg(-6.5, 0, HK.body); leg(3.5, Math.PI * 0.7, HK.body);
  ctx.restore();
  h.rideBob = bob * HORSE_S;
}

// 말 위의 주인공: 말과 같은 각도로 기울고(일어서기 · 도약), 빠를수록 앞으로 숙임
function drawRider() {
  const o = world.ride.h, X = o.rideXf || { rot: 0, px: 0, py: 0 }, f = o.face || 1;
  const lean = Math.min(0.24, Math.abs(katsu.vx) * 0.07) * (katsu.onGround ? 1 : 0.6);
  const seatX = -1, seatY = -RIDE_LIFT + (o.rideBob || 0);                     // 안장 자리 (말 좌표)
  ctx.save();
  ctx.translate(cxOf(o), o.y + o.h); ctx.scale(f, 1);
  ctx.translate(X.px, X.py); ctx.rotate(X.rot); ctx.translate(-X.px, -X.py);   // 말의 기울기
  ctx.translate(seatX, seatY); ctx.rotate(lean); ctx.translate(-seatX, -seatY); // 앞으로 숙이기
  ctx.scale(f, 1); ctx.translate(-(cxOf(o)), -(o.y + o.h));
  drawKatsu(katsu.x, katsu.y - RIDE_LIFT + (o.rideBob || 0), katsu.face, save.rank);
  ctx.restore();
}

/* ---------- 15-0. 길 찾기 (흑수가 막힌 바닥 아래에서 뛰지 않고 돌아서 오게) ----------
   맵의 "서 있을 수 있는 칸"을 점으로, 걷기·오르기·떨어지기·점프를 선으로 이은 길 지도를 만들고
   그 위에서 가장 짧은 길을 찾음 (너비 우선 탐색) */
const NAV_JUMP_UP = 6;    // 점프로 오를 수 있는 높이 (칸)
const NAV_JUMP_X = 4;     // 점프하며 옆으로 갈 수 있는 거리 (칸)
// 서 있을 수 있는 칸: 비어 있고, 머리 위가 벽이 아니고, 발밑이 땅이나 발판
const navStand = (x, y) => tileAt(x, y) === 0 && tileAt(x, y - 1) !== 1 && tileAt(x, y + 1) !== 0;
function buildNav(m) {
  const edges = new Map(), id = (x, y) => y * m.w + x;
  // (x, y)에서 아래로 떨어지면 처음 서게 되는 칸
  const fallTo = (x, y) => { for (let yy = y; yy < m.h - 1; yy++) { if (tileAt(x, yy) === 1) return -1; if (navStand(x, yy)) return yy; } return -1; };
  for (let y = 1; y < m.h - 1; y++) for (let x = 1; x < m.w - 1; x++) {
    if (!navStand(x, y)) continue;
    const out = [];
    for (const s of [-1, 1]) {
      const nx = x + s;
      if (navStand(nx, y)) out.push(id(nx, y));                                         // 옆으로 걷기
      else if (tileAt(nx, y) !== 1 && tileAt(nx, y - 1) !== 1) {                        // 낭떠러지에서 떨어지기
        const fy = fallTo(nx, y + 1); if (fy > 0) out.push(id(nx, fy));
      }
      if (navStand(nx, y - 1) && tileAt(x, y - 2) !== 1) out.push(id(nx, y - 1));       // 한 칸 오르기
    }
    if (tileAt(x, y + 1) === 2) { const fy = fallTo(x, y + 2); if (fy > 0) out.push(id(x, fy)); }   // 발판 아래로 내려가기
    // 점프로 위쪽 칸에 오르기 (머리 위가 벽으로 막히면 그 높이까지만)
    for (let dy = 1; dy <= NAV_JUMP_UP; dy++) {
      if (tileAt(x, y - dy - 1) === 1) break;
      for (let dx = -NAV_JUMP_X; dx <= NAV_JUMP_X; dx++) {
        const tx = x + dx, ty = y - dy;
        if (!navStand(tx, ty)) continue;
        let ok = true;
        for (let xx = Math.min(x, tx); xx <= Math.max(x, tx); xx++) if (tileAt(xx, ty - 1) === 1 || (xx !== tx && tileAt(xx, ty) === 1)) { ok = false; break; }
        if (ok) out.push(id(tx, ty));
      }
    }
    // 틈 건너뛰기 (같은 높이이거나 조금 낮은 곳)
    for (const s of [-1, 1]) for (let dx = 2; dx <= 5; dx++) {
      const tx = x + s * dx;
      let ok = true;
      for (let k = 1; k < dx; k++) if (tileAt(x + s * k, y) === 1 || tileAt(x + s * k, y - 1) === 1) { ok = false; break; }
      if (!ok) break;
      for (let dy = 0; dy <= 3; dy++) if (navStand(tx, y + dy)) { out.push(id(tx, y + dy)); break; }
    }
    edges.set(id(x, y), out);
  }
  return { edges, w: m.w };
}
// 몸(가운데 px, 폭 w, 키 bh)이 발 높이 fromFeet에서 toFeet까지 곧게 올라갈 때 머리 위가 뚫려 있는지
function clearAbove(px, w, fromFeet, toFeet, bh) {
  const c0 = Math.floor((px - w / 2) / T), c1 = Math.floor((px + w / 2 - 0.01) / T);
  const r0 = Math.floor((toFeet - bh - 2) / T), r1 = Math.floor((fromFeet - bh) / T);
  for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) if (tileAt(c, r) === 1) return false;
  return true;
}
// 위치(가운데 x, 발 y)에 해당하는 길 지도의 칸 번호 (없으면 -1)
function navNodeAt(px, feetY) {
  const N = world.nav, tx = Math.floor(px / T), ty = Math.floor((feetY - 0.5) / T);
  for (let dy = 0; dy < 5; dy++) for (const dx of [0, -1, 1]) { const k = (ty + dy) * N.w + tx + dx; if (N.edges.has(k)) return k; }
  return -1;
}
// 너비 우선 탐색으로 가장 짧은 길 찾기
function navPath(from, to) {
  if (from === to) return [from];
  const prev = new Map([[from, -1]]), q = [from];
  for (let i = 0; i < q.length && q.length < 8000; i++) {
    const n = q[i];
    if (n === to) break;
    for (const m of world.nav.edges.get(n) || []) if (!prev.has(m)) { prev.set(m, n); q.push(m); }
  }
  if (!prev.has(to)) return null;
  const path = [];
  for (let n = to; n !== -1; n = prev.get(n)) path.push(n);
  return path.reverse();
}

/* ---------- 15. 흑수 AI ---------- */
// 목표 지점(tx, ty: 발 위치)으로 걷고, 뛰고, 벽을 타고, 막히면 그림자 도약
function moveTo(h, tx, ty, arrive = 5) {
  const id = h.id;
  // 길 찾기: 목표가 멀거나 높이가 다르면, 길 지도에서 찾은 경로의 다음 칸으로 감
  const feet = h.y + h.h;
  let routed = false, curNode = -1;
  if (world.nav && h.onGround && (Math.abs(ty - feet) > 10 || Math.abs(tx - cxOf(h)) > 40)) {
    const cur = navNodeAt(cxOf(h), feet), goal = navNodeAt(tx, ty);
    curNode = cur;
    if (cur >= 0 && goal >= 0 && cur !== goal) {
      if (!h.path || h.pathGoal !== goal || --h.pathT <= 0 || h.path.indexOf(cur) < 0) { h.path = navPath(cur, goal); h.pathGoal = goal; h.pathT = 45; }
      if (h.path) {
        const nxt = h.path[h.path.indexOf(cur) + 1];
        if (nxt !== undefined) { h.wp = { x: (nxt % world.nav.w) * T + T / 2, y: (Math.floor(nxt / world.nav.w) + 1) * T, t: 50 }; routed = true; }
      } else h.noPathT = (h.noPathT || 0) + 1;
    }
  }
  if (h.wp && (routed || (!h.onGround && h.wp.t-- > 0))) { tx = h.wp.x; ty = h.wp.y; arrive = 2; }
  else h.wp = null;
  // 다음 칸이 옆의 낮은 곳이면: 칸 가운데에 닿아도 몸이 넓으면 턱에 걸쳐 멈출 수 있음
  // → 몸 폭만큼 더 걸어가서 턱에서 확실히 내려가게 함 (튀어나온 바위 위에 멈추는 문제)
  if (routed && h.onGround && ty > feet + 4 && curNode >= 0) {
    const cx0 = (curNode % world.nav.w) * T + T / 2;
    if (Math.abs(tx - cx0) >= T / 2) tx += Math.sign(tx - cx0) * (h.w / 2 + 2);
  }
  // 다음 칸이 위쪽이면: 지금 칸 가운데(머리 위가 뚫린 곳)로 먼저 간 뒤 그 자리에서 뜀
  let forceJump = false;
  if (routed && h.onGround && ty < feet - 10 && curNode >= 0) {
    // 몸 폭 전체가 머리 위로 뚫린 자리를 찾아 그 아래에 선 뒤 곧게 뜀
    const cx0 = (curNode % world.nav.w) * T + T / 2;
    let spot = cx0;
    for (const k of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10]) { if (clearAbove(cx0 + k, h.w + 4, feet, ty, h.h)) { spot = cx0 + k; break; } }   // 몸 양옆 2픽셀 여유
    if (Math.abs(cxOf(h) - spot) > 1.5) { tx = spot; ty = feet; arrive = 1; }
    else {
      forceJump = true; h.climbTo = { x: h.wp.x, y: h.wp.y };
      // 같은 칸에서 여러 번 뛰어도 못 오르면 (점프가 낮은 흑수 등) 그림자 도약으로 넘어감
      h.jumpTries = h.lastJumpNode === curNode ? (h.jumpTries || 0) + 1 : 1;
      h.lastJumpNode = curNode;
      if (h.jumpTries > 4) { h.jumpTries = 0; shadowStep(h, h.wp.x, h.wp.y); return false; }
    }
  }
  // 뛰어오르는 중: 목표 높이에 닿기 전까지는 옆으로 움직이지 않음 (천장 모서리에 걸리지 않게)
  if (!h.onGround && h.climbTo) {
    if (h.y + h.h > h.climbTo.y + 1 && h.vy < -0.3) { tx = cxOf(h); arrive = 1; }   // 오르는 동안은 곧게, 꼭대기에 닿으면 옆으로
    else { tx = h.climbTo.x; ty = h.climbTo.y; arrive = 2; if (h.vy >= 0) h.climbTo = null; }
  }
  if (h.onGround && !forceJump) h.climbTo = null;
  const speed = h.st.speed * (1 + focusOf(h).spd) * (h.hasteT > 0 ? 1.4 : 1) * (h.transT > 0 ? 1.3 : 1) * (h.order && h.order.type === 'guard' ? 1.4 : 1) * (h.order && h.order.type === 'fetch' && hasRelic('mapfrag') ? 1.3 : 1);   // 호위 중엔 1.4배, 지도 조각이 있으면 보물 찾는 술 1.3배
  const dx = tx - cxOf(h), dy = ty - (h.y + h.h);
  if (Math.abs(dx) > arrive) h.vx += (Math.sign(dx) * speed - h.vx) * 0.25;
  else h.vx *= 0.6;
  if (Math.abs(dx) > 2) h.face = Math.sign(dx);
  // 벽 타기 (오는 말의 다리라 벽을 못 탐)
  if (h.hitWall && Math.abs(dx) > arrive && id !== 'o' && !(dy > -4 && Math.abs(dx) < 14)) h.vy = -(id === 'sin' ? 2.8 : id === 'myo' ? 2.5 : 1.9);
  const ceiling = solidAt(Math.floor(cxOf(h) / T), Math.floor((h.y - 2) / T)) || solidAt(Math.floor(cxOf(h) / T), Math.floor((h.y - 10) / T));
  if (h.onGround) {
    if (forceJump) {
      const jumpMax = id === 'myo' ? 7.4 : id === 'o' ? 4.8 : 6.2;
      h.vy = -Math.min(Math.sqrt(2 * GRAVITY * (feet - h.wp.y + 14)), jumpMax);
      h.vx = 0;
    } else if (dy < -12 && Math.abs(dx) < 100 && !ceiling) {
      const jumpMax = id === 'myo' ? 7.4 : id === 'o' ? 4.8 : 6.2;
      h.vy = -Math.min(Math.sqrt(2 * GRAVITY * (-dy + 10)), jumpMax);
    } else if (dy > 12 && h.onOneWay && Math.abs(dx) < 60) h.dropT = 10;
  }
  const dist = Math.hypot(dx, dy);
  if (dist > 28) { if (dist > h.lastDist - 0.25) h.stuckT++; else h.stuckT = Math.max(0, h.stuckT - 2); }
  else h.stuckT = 0;
  h.lastDist = dist;
  const farWarp = h.order && h.order.type === 'fetch' ? 1e9 : 420;   // 보물을 찾는 술은 멀어도 순간 이동하지 않고 직접 달려감
  if (h.stuckT > 150 || dist > farWarp || (h.noPathT || 0) > 90) { h.noPathT = 0; shadowStep(h, tx, ty); }
  return dist <= arrive + 4;
}
// 그림자 도약: 길이 막히면 연기와 함께 목표 근처로 순간 이동
function shadowStep(h, tx, ty) {
  const spot = findStand(tx, ty - 10, 6) || findStand(cxOf(katsu), katsu.y, 6);
  if (!spot) return;
  smoke(cxOf(h), cyOf(h));
  h.x = spot.x - h.w / 2; h.y = spot.y - h.h; h.vx = 0; h.vy = 0;
  smoke(cxOf(h), cyOf(h));
  h.stuckT = 0; h.lastDist = 0; h.path = null; h.wp = null;
}
function nearestEnemyTo(x, y, range, f) {
  let best = null, bd = range;
  for (const e of world.enemies) {
    if (e.dead || e.spawnT > 0) continue;
    if (f && !f(e)) continue;
    const d = Math.hypot(cxOf(e) - x, cyOf(e) - y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
const enemiesNear = (x, y, r) => world.enemies.filter(m => !m.dead && m.spawnT <= 0 && Math.hypot(cxOf(m) - x, cyOf(m) - y) < r);
// 따라갈 때 서는 자리 (주인공 뒤쪽에 줄지어)
function followSlot(h, tight, around) {
  const i = world.heuksu.indexOf(h);
  const K = katsu;
  const off = tight ? 12 + (i % 3) * 8 : 16 + (i % 6) * 10;
  // 호위: 주인공 앞뒤 양쪽에 번갈아 바싹 붙음
  const side = around ? (i % 2 ? 1 : -1) : -K.face;
  const offA = around ? 12 + Math.floor(i / 2) % 3 * 7 : off;
  let x = clamp(cxOf(K) + side * offA, T + h.w, world.map.w * T - T - h.w);
  if (solidAt(Math.floor(x / T), Math.floor((K.y + K.h - 4) / T))) x = cxOf(K);   // 자리가 벽 속이면 주인공 곁으로
  return { x, y: K.y + K.h };
}

// 지금 이 흑수가 내는 피해 배율 (허기, 호전성, 둘러싸임 등)
function powerMul(h) {
  let m = 1;
  if (h.id === 'chuk') m *= Math.max(0.6, 1 - world.time / (60 * 90) * 0.4);          // 축: 허기
  if (h.id === 'yu') m *= 1 + Math.min(0.6, enemiesNear(cxOf(h), cyOf(h), 50).length * 0.15);  // 유: 적이 많을수록 강해짐
  if (h.id === 'in' && enemiesNear(cxOf(h), cyOf(h), 40).length >= 3) m *= 0.7;       // 인: 둘러싸이면 약해짐
  if (h.burnT > 0) m *= 1.3;                                                          // 유: 혈염도에 불이 붙음
  if (world.cryT > 0) m *= 1.2;                                                       // 유의 함성
  if (h.transT > 0) m *= 1.5;                                                         // 흑수화
  m *= 1 + focusOf(h).dmg;                                                            // 집중 명령
  return m;
}

// 분신 만들기 (자: 쥐떼, 묘·유: 잔상)
function spawnClones(h, n, life, dmg) {
  for (let i = 0; i < n; i++) {
    world.clones.push({ owner: h, x: cxOf(h) + rand(-6, 6), y: h.y + h.h - 6, w: 6, h: 6, vx: rand(-1, 1), vy: -rand(1, 2.5), onGround: false, life, cd: rand(10, 30), dmg, target: null, face: h.face });
  }
  smoke(cxOf(h), cyOf(h));
}
function updateClones() {
  for (const c of world.clones) {
    c.life--; c.cd--;
    if (!c.target || c.target.dead) c.target = nearestEnemyTo(c.x, c.y, 160);
    const t = c.target;
    if (t) {
      const dx = cxOf(t) - cxOf(c);
      c.face = Math.sign(dx) || c.face;
      c.vx += (c.face * 2.3 - c.vx) * 0.3;
      if (c.onGround && (c.hitWall || cyOf(t) < c.y - 10)) c.vy = -4.2;
      if (overlap(c, t) && c.cd <= 0) { c.cd = 28; heuksuHit(c.owner, t, c.dmg); }
    } else c.vx *= 0.8;
    c.vy = Math.min(c.vy + GRAVITY, 6);
    moveBody(c, false);
    if (c.life <= 0) smoke(cxOf(c), cyOf(c));
  }
  world.clones = world.clones.filter(c => c.life > 0);
}

function updateHeuksu(h) {
  const d = HEUKSU[h.id];
  if (h.say && --h.say.t <= 0) h.say = null;
  if (h.hurtT > 0) h.hurtT--;
  if (h.atkFx > 0) h.atkFx--;
  if (h.hasteT > 0) h.hasteT--;
  if (h.dropT > 0) h.dropT--;
  if (h.burnT > 0) h.burnT--;
  if (h.transT > 0) h.transT--;
  if (h.transCd > 0) h.transCd--;
  if (h.down > 0) {
    if (--h.down <= 0) { h.down = 0; h.hp = Math.ceil(h.maxHp / 2); smoke(cxOf(h), cyOf(h)); }
    h.vx *= 0.8; h.vy = Math.min(h.vy + GRAVITY, 6); moveBody(h, false);
    return;
  }
  h.cd -= 1 + focusOf(h).atk; h.specCd--;                 // 집중 명령이면 공격 대기시간이 더 빨리 줆
  if (h.order && h.order.focusT > 0) h.order.focusT--;
  // 미는 추운 곳에서 느려짐
  h.st.speed = heuksuStats(h.id).speed * (h.id === 'mi' && COLD_THEMES.includes(world.stage.theme) ? 0.8 : 1);
  // 모든 흑수: 시간이 지나면 체력이 천천히 회복 (4초마다 1)
  if (world.time % Math.round(240 / (h.st.regen || 1)) === 0 && h.hp < h.maxHp) h.hp++;
  // 해: 싸우는 동안 체력이 조금씩 회복
  if (h.id === 'hae' && world.time % 120 === 0 && h.hp < h.maxHp) h.hp++;
  // 진: 여의주의 가호 (주인공에게 보호막)
  if (h.id === 'jin' && !katsu.shield && --h.orbT <= 0) {
    h.orbT = 900; katsu.shield = true;
    popText(cxOf(katsu), katsu.y - 10, '여의주의 가호', '#ffd84a', 6);
  }
  // 축: 배고픔 알림
  if (h.id === 'chuk' && !h.hungry && powerMul(h) < 0.75) { h.hungry = true; say(h, '...배고프다.'); chatLog(heuksuName('chuk'), '...배고프다. 힘이 안 난다.', d.accent); }

  // 돌진 중 (오의 돌격, 미의 공포 돌진)
  if (h.chargeT > 0) {
    h.chargeT--;
    h.vx = h.face * (h.id === 'o' ? 4.6 : 3.6);
    for (const e of world.enemies) {
      if (e.dead || e.spawnT > 0 || h.hitSet.has(e.id) || !overlap(h, e)) continue;
      h.hitSet.add(e.id);
      heuksuHit(h, e, h.st.dmg * (h.id === 'mi' ? 1.6 : 1.2), { knock: 2.5 });
    }
    if (tick % 2 === 0) world.parts.push({ x: cxOf(h) - h.face * 6, y: h.y + h.h - 2, vx: -h.face * 0.5, vy: -0.3, life: 14, max: 14, color: '#c8bcd8', size: 1, grav: 0 });
    h.vy = Math.min(h.vy + GRAVITY, 6); moveBody(h, false);
    if (h.hitWall) { h.chargeT = 0; if (h.id === 'mi') { world.shake = 4; burst(cxOf(h) + h.face * 6, cyOf(h), '#f2e24a', 8, 1.5); } }
    return;
  }

  // 관문 해결 명령을 받았으면 그 일만 함
  if (h.order.type === 'task') { doTask(h); h.vy = Math.min(h.vy + GRAVITY, 6); moveBody(h, h.dropT > 0); return; }
  // 명령에 따라 상대할 적(tgt)과 돌아갈 자리(home) 정하기
  const o = h.order;
  const K = katsu;
  let tgt = null, home = null;
  const valid = e => e && !e.dead && e.spawnT <= 0;
  const eager = h.id === 'yu' ? 2 : 1;     // 유는 호전적이라 더 멀리 있는 적에게도 달려듦
  switch (o.type) {
    case 'follow':
      home = followSlot(h, false);
      tgt = nearestEnemyTo(cxOf(K), cyOf(K), 90 * eager) || nearestEnemyTo(cxOf(h), cyOf(h), 46 * eager);
      break;
    case 'guard': {
      home = followSlot(h, true, true);
      // 주인공을 노리는 적: 주인공 가까이(100) 온 적, 또는 주인공을 쫓는 적 중 너무 멀지 않은 적(150)
      const threat = e => { const d = Math.hypot(cxOf(e) - cxOf(K), cyOf(e) - cyOf(K)); return d < 100 * eager || (e.aggro && d < 150 * eager); };
      if (valid(h.target) && threat(h.target)) tgt = h.target;          // 하던 적은 끝까지 (단, 주인공에게서 멀어지면 포기)
      else tgt = nearestEnemyTo(cxOf(K), cyOf(K), 150 * eager, threat);
      break;
    }
    case 'wait':
      home = o.pos;
      tgt = nearestEnemyTo(cxOf(h), cyOf(h), 50 * eager);
      break;
    case 'hold': {
      home = o.zone.anchor;
      const r = o.zone.rect;
      tgt = nearestEnemyTo(home.x, home.y, 400, e => cxOf(e) > r.x - 14 && cxOf(e) < r.x + r.w + 14 && cyOf(e) > r.y - 14 && cyOf(e) < r.y + r.h + 14) || nearestEnemyTo(cxOf(h), cyOf(h), 40);
      break;
    }
    case 'hunt': {
      if (valid(h.target) && enemyMatches(h.target, Object.assign({}, o.filter, { range: 99999 }))) tgt = h.target;
      else {
        const cands = world.enemies.filter(e => enemyMatches(e, o.filter));
        if (o.filter.pick === 'weakest') tgt = cands.sort((a, b) => a.hp - b.hp)[0];
        else if (o.filter.pick === 'strongest') tgt = cands.sort((a, b) => b.hp - a.hp)[0];
        else tgt = cands.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
      }
      if (!tgt) {
        h.order = { type: h.id === 'sul' ? 'guard' : 'follow', label: ORDER_LABEL[h.id === 'sul' ? 'guard' : 'follow'] };
        say(h, '처리 완료.');
        chatLog(heuksuName(h.id), `${o.label} 완료. 돌아간다.`, d.accent);
        home = followSlot(h, false);
      }
      break;
    }
    case 'free':
      tgt = nearestEnemyTo(cxOf(h), cyOf(h), 320);
      home = followSlot(h, false);
      break;
    case 'fetch': {
      // 보물 찾아오기 (술): 가장 가까운 흑수환 조각이나 상자로 직접 달려가 줍거나 엶 (가는 동안 적은 무시)
            const list = rewardsLeft(o.filter).filter(r => !r.ref.fetchSkip);
      const r = list.sort((a, b) => Math.hypot(a.x - cxOf(h), a.y - (h.y + h.h)) - Math.hypot(b.x - cxOf(h), b.y - (h.y + h.h)))[0];
      if (!r) {
        const skipped = rewardsLeft(o.filter).filter(r2 => r2.ref.fetchSkip);
        skipped.forEach(r2 => { r2.ref.fetchSkip = false; });
        h.order = { type: h.id === 'sul' ? 'guard' : 'follow', label: ORDER_LABEL[h.id === 'sul' ? 'guard' : 'follow'] };
        say(h, '다 찾았어요!');
        chatLog(heuksuName(h.id), skipped.length ? `찾을 수 있는 건 다 챙겼어요! 남은 상자 ${skipped.length}개는 지금은 갈 수 없는 곳에 있어요.` : '보물은 다 챙겼어요! 주인 곁으로 돌아갈게요.', d.accent);
        home = followSlot(h, false);
        break;
      }
      // 같은 보물에 10초 동안 조금도 가까워지지 못하면(또는 40초가 지나도 못 닿으면) 지금은 갈 수 없는 곳으로 보고 건너뜀
      const fd = Math.hypot(r.x - cxOf(h), r.y - (h.y + h.h));
      if (h.fetchRef !== r.ref) { h.fetchRef = r.ref; h.fetchT = 0; h.fetchAll = 0; h.fetchBest = fd; }
      if (fd < h.fetchBest - 4) { h.fetchBest = fd; h.fetchT = 0; }
      if (++h.fetchT > 600 || ++h.fetchAll > 2400) { r.ref.fetchSkip = true; h.fetchRef = null; }
      home = { x: r.x, y: r.y };
      const reach = { x: h.x - 4, y: h.y - 4, w: h.w + 8, h: h.h + 8 };
      if (r.kind === 'orb' && overlap(reach, r.ref)) { r.ref.life = 0; collectPickup(r.ref, h); }
      if (r.kind === 'chest' && overlap(reach, r.ref)) openChest(r.ref, h);
      break;
    }
  }
  h.target = tgt || null;

  // 묘: 공격 뒤 잠깐 뒤로 빠짐 (치고 빠지기)
  const specBefore = h.specCd;
  if (h.retreatT > 0) {
    h.retreatT--;
    h.vx += (-h.face * h.st.speed * 1.3 - h.vx) * 0.3;
  } else if (tgt) engage(h, tgt);
  else if (home) moveTo(h, home.x, home.y, 6);
  if (h.specCd > specBefore + 5 && h.st.skillCd < 1) h.specCd = Math.round(h.specCd * h.st.skillCd);   // 비전 수련

  // 축은 길을 막음: 겹친 땅 위의 적을 밀어냄
  if (h.id === 'chuk') {
    for (const e of world.enemies) {
      if (e.dead || ENEMY[e.type].fly || e.type === 'boss' || !overlap(h, e)) continue;
      // 벽이 없을 때만 밀어냄 (바위·벽 속으로 밀어 넣지 않게)
      const nx = cxOf(e) < cxOf(h) ? h.x - e.w : h.x + h.w;
      if (bodyFree(nx, e.y, e.w, e.h)) e.x = nx;
      e.vx = 0;
    }
  }
  h.vy = Math.min(h.vy + GRAVITY, 6);
  moveBody(h, h.dropT > 0);
}

// 싸우라는 명령(처치·사수·자유 전투·호위)을 직접 받은 흑수만 적극적으로 싸움
const FIGHT_ORDERS = ['hunt', 'hold', 'free', 'guard'];
const isFighting = h => !!(h.order.cmd && FIGHT_ORDERS.includes(h.order.type));
// 적과 싸우기: 고유 기술을 먼저 확인하고, 아니면 다가가서 공격
function engage(h, e) {
  const d = HEUKSU[h.id];
  const dx = cxOf(e) - cxOf(h), dy = cyOf(e) - cyOf(h);
  const dist = Math.hypot(dx, dy);
  const gapX = Math.max(0, Math.abs(dx) - (h.w + e.w) / 2);
  const gapY = Math.max(0, Math.abs(dy) - (h.h + e.h) / 2);
  h.face = Math.sign(dx) || h.face;
  const passive = !isFighting(h);                       // 명령이 없으면 소극적: 약하게, 드물게, 기술 없이
  const P = h.st.dmg * powerMul(h) * (passive ? 0.4 : (hasRelic('drum') ? 1.15 : 1));

  // ----- 고유 기술 (명령을 받았을 때만) -----
  if (h.specCd <= 0 && !passive) {
    switch (h.id) {
      case 'jin': {   // 용의 숨결
        const inFront = world.enemies.filter(m => !m.dead && m.spawnT <= 0 && Math.sign(cxOf(m) - cxOf(h)) === h.face && Math.abs(cxOf(m) - cxOf(h)) < 44 && Math.abs(cyOf(m) - cyOf(h)) < 22);
        if (inFront.length && gapX < 30) {
          h.specCd = 240;
          for (let i = 0; i < 16; i++) world.parts.push({ x: cxOf(h) + h.face * 6, y: cyOf(h) - 2, vx: h.face * rand(1.5, 3), vy: rand(-0.8, 0.8), life: rand(14, 22), max: 22, color: pick(['#ff5a4a', '#ffb04a', '#ffe066']), size: 2, grav: 0 });
          inFront.forEach(m => heuksuHit(h, m, P * 0.8));
          sfx.breath(); return;
        }
        break;
      }
      case 'ja':      // 쥐떼 분신술
        if (dist < 120) { h.specCd = 330; spawnClones(h, 4, 300, Math.max(1, P * 0.6)); say(h, '우르르!'); return; }
        break;
      case 'myo':     // 점멸 일격: 적 옆으로 순간 이동 → 베기 → 뒤로 빠지기
        if (dist > 24 && dist < 150) {
          h.specCd = 140;
          for (let i = 0; i < 3; i++) world.parts.push({ ghost: h.id, x: h.x + (cxOf(e) - cxOf(h)) * i / 3, y: h.y + (cyOf(e) - cyOf(h)) * i / 3, face: h.face, life: 16, max: 16, vx: 0, vy: 0, grav: 0 });
          const spot = findStand(cxOf(e) - h.face * (e.w / 2 + 6), e.y + e.h - 6, 4);
          if (spot) { h.x = spot.x - h.w / 2; h.y = spot.y - h.h; }
          else { h.x = cxOf(e) - h.face * (e.w / 2 + 6) - h.w / 2; h.y = cyOf(e) - h.h / 2; }
          heuksuHit(h, e, P * 1.4); h.atkFx = 10; h.retreatT = 24; h.cd = h.st.cd; sfx.whoosh();
          return;
        }
        break;
      case 'o':       // 돌격
        if (Math.abs(dx) > 50 && Math.abs(dy) < 16 && h.onGround) { h.specCd = 200; h.chargeT = 28; h.hitSet = new Set(); say(h, '돌격!'); sfx.whoosh(); return; }
        break;
      case 'in':      // 덮치기
        if (Math.abs(dx) > 26 && Math.abs(dx) < 100 && h.onGround) { h.specCd = 150; h.vy = -3.8; h.vx = clamp(dx / 22, -4, 4); h.pounce = true; return; }
        break;
      case 'hae': {   // 땅 내려찍기
        const near = enemiesNear(cxOf(h), cyOf(h), 34);
        if (near.length >= 2 && h.onGround) {
          h.specCd = 160; near.forEach(m => heuksuHit(h, m, P));
          burst(cxOf(h), h.y + h.h, '#ff9ab0', 14, 2); world.shake = 4; sfx.boom(); return;
        }
        break;
      }
      case 'sa': {    // 뱀 팔 채찍: 멀리 있는 적 셋까지 휘감아 독
        const list = enemiesNear(cxOf(h), cyOf(h), 52).slice(0, 3);
        if (list.length >= 2 || (list.length && enemyTags(list[0]).includes('elite'))) {
          h.specCd = 200;
          list.forEach(m => { heuksuHit(h, m, P); poison(m, h); h.lashes = (h.lashes || []).concat([{ x: cxOf(m), y: cyOf(m), t: 10 }]); });
          return;
        }
        break;
      }
      case 'sin':     // 여의 찌르기: 한 줄로 늘어나 꿰뚫음
        if (dist < 100 && dist > 20) {
          h.specCd = 220;
          const ux = dx / dist, uy = dy / dist;
          world.enemies.forEach(m => {
            if (m.dead || m.spawnT > 0) return;
            const rx = cxOf(m) - cxOf(h), ry = cyOf(m) - cyOf(h);
            const along = rx * ux + ry * uy, side = Math.abs(rx * uy - ry * ux);
            if (along > 0 && along < 104 && side < 8) heuksuHit(h, m, P * 1.2);
          });
          h.staff = { ux, uy, len: 104, t: 12 };
          return;
        }
        break;
      case 'yu':      // 연속 베기 (잔상)
        if (gapX <= d.range + 2 && gapY <= 8) {
          h.specCd = 180; h.burnT = 300;
          for (let i = 0; i < 4; i++) setTimeout(() => { if (!e.dead && world && world.heuksu.includes(h)) { heuksuHit(h, e, P * 0.7); h.atkFx = 8; } }, i * 90);
          world.parts.push({ ghost: h.id, x: h.x - h.face * 4, y: h.y, face: h.face, life: 16, max: 16, vx: 0, vy: 0, grav: 0 });
          return;
        }
        break;
    }
  }
  // 인(호랑이)의 덮치기: 공중에서 적에 닿으면 큰 피해
  if (h.pounce) {
    if (overlap(h, e)) { heuksuHit(h, e, P * 1.6); h.pounce = false; h.cd = h.st.cd; }
    if (h.onGround && h.vy >= 0) h.pounce = false;
    return;
  }

  // ----- 기본 공격 -----
  const reach = d.range;
  if (gapX <= reach && gapY <= (reach > 20 ? 18 : 6)) {
    h.vx *= 0.6;
    if (h.cd <= 0) {
      h.cd = Math.round(h.st.cd * (passive ? 1.8 : 1));
      h.atkFx = 10;
      heuksuHit(h, e, P, { knock: h.id === 'chuk' ? 3 : 1 });
      if (h.id === 'sa') { poison(e, h); h.lashes = [{ x: cxOf(e), y: cyOf(e), t: 8 }]; }
      if (h.id === 'sin') h.staff = { ux: Math.sign(dx), uy: 0, len: Math.abs(dx), t: 8 };
      if (h.id === 'yu') h.burnT = 300;
    }
  } else if (gapX <= reach + 4 && dy < -8 && h.onGround) {
    // 머리 위의 적(박쥐 등)은 뛰어올라 공격
    h.vy = -Math.min(Math.sqrt(2 * GRAVITY * (-dy + 8)), h.id === 'myo' ? 7.4 : h.id === 'o' ? 4.8 : 5.4);
  } else {
    const stand = reach > 20 ? reach - 6 : e.w / 2 + h.w / 2 + 1;
    moveTo(h, cxOf(e) - Math.sign(dx) * stand, e.y + e.h, 2);
  }
}
function poison(e, h) { e.poisonT = 240; e.poisonDmg = Math.max(1, Math.round(h.st.dmg * 0.6)); e.poisonBy = h; }

/* ---------- 관문: 특정 흑수만 해결할 수 있는 장애물 ---------- */
const obPx = b => ({ x: b[0] * T, y: b[1] * T, w: b[2] * T, h: b[3] * T });
// 흑수가 관문 자리에 가서 일을 함 (일하는 동안 60프레임 연출 후 해결)
function doTask(h) {
  const ob = world.ob;
  if (!ob || ob.solved) { h.order = { type: 'follow', label: ORDER_LABEL.follow }; return; }
  const sx = ob.spot[0] * T + T / 2, sy = (ob.spot[1] + 1) * T;
  if (h.taskT > 0) {
    h.taskT--;
    taskEffect(h, ob, 1 - h.taskT / 60);
    h.vx *= 0.7;
    if (h.taskT === 0) solveObstacle(h);
    return;
  }
  moveTo(h, sx, sy, 3);
  if (h.onGround && Math.abs(cxOf(h) - sx) < 7 && Math.abs(h.y + h.h - sy) < 6) {
    h.taskT = 60;
    const b = obPx(ob.blocks[0]);
    h.face = Math.sign(b.x + b.w / 2 - cxOf(h)) || h.face;
    say(h, pick(['맡겨라.', '금방이다.', '비켜 봐.']));
  }
}
// 관문을 해결하는 동안의 연출 (p: 0 → 1)
function taskEffect(h, ob, p) {
  const b = obPx(ob.blocks[0]);
  const bx = h.face > 0 ? b.x : b.x + b.w, by = clamp(cyOf(h), b.y + 4, b.y + b.h - 4);
  const fire = c => world.parts.push({ x: cxOf(h) + h.face * 6, y: cyOf(h) - 2, vx: (bx - cxOf(h)) / 18 + rand(-0.3, 0.3), vy: rand(-0.6, 0.4), life: 18, max: 18, color: pick(c), size: 2, grav: 0 });
  switch (ob.kind) {
    case 'vines': case 'wooddoor':      // 불로 태우기 (진의 숨결, 유의 혈염도)
      if (ob.kind === 'wooddoor') h.burnT = 300;
      if (tick % 2 === 0) fire(['#ff5a4a', '#ffb04a', '#ffe066']);
      if (tick % 6 === 0) burst(bx, by + rand(-20, 20), '#ffb04a', 3, 1);
      break;
    case 'barrier':                     // 여의주로 결계 깨기
      if (tick % 2 === 0) fire(['#bfe2f2', '#7fb4d2', '#ffffff']);
      break;
    case 'rock': case 'barricade': case 'irongate': case 'rubble':   // 부수기: 여러 번 들이받음
      if (h.taskT % 14 === 0) { h.vx = h.face * 3.2; world.shake = 3; burst(bx, by, ob.kind === 'rubble' ? '#9a8a7a' : ob.kind === 'irongate' ? '#8d8f98' : '#a89a88', 8, 2); sfx.hit(); h.atkFx = 10; }
      break;
    case 'branches': case 'bargate':    // 높이(멀리) 뛰어올라 레버·빗장 풀기
      h.liftY = Math.sin(p * Math.PI) * (ob.kind === 'branches' ? 82 : 56);
      if (ob.kind === 'bargate') h.liftX = Math.sin(p * Math.PI) * 30 * h.face;
      if (p > 0.5) ob.pulled = true;
      break;
    case 'grate': case 'hatch':         // 좁은 틈·쇠창살 사이로 스며들었다가 나옴
      h.fade = p < 0.25 ? 1 - p * 4 : p > 0.8 ? (p - 0.8) * 5 : 0;
      break;
    case 'lockgate':                    // 냄새를 맡으며 잔해를 파헤침
      if (tick % 5 === 0) world.parts.push({ x: cxOf(h) + h.face * 5, y: h.y + h.h - 2, vx: rand(-0.8, 0.8), vy: rand(-1.4, -0.4), life: 20, max: 20, color: '#8a7a62', size: 1, grav: 0.1 });
      h.liftY = Math.abs(Math.sin(p * Math.PI * 6)) * 2;
      break;
    case 'hedge':                       // 봉을 위로 늘여 종을 침
      h.staff = { ux: 0, uy: -1, len: Math.min(1, p * 2) * 64, t: 2 };
      if (p > 0.5) ob.ring = true;
      break;
  }
}
function solveObstacle(h) {
  const ob = world.ob;
  if (!ob || ob.solved) return;
  ob.solved = true;
  for (const b of ob.blocks) {
    world.map.fill(b[0], b[1], b[2], b[3], 0);
    const r = obPx(b);
    burst(r.x + r.w / 2, r.y + r.h / 2, ob.kind === 'barrier' ? '#bfe2f2' : ob.kind === 'vines' || ob.kind === 'hedge' ? '#5f9a4a' : '#a89a88', 30, 2.6);
  }
  world.nav = buildNav(world.map);
  world.mini = makeMinimap();
  world.heuksu.forEach(m => { m.path = null; m.wp = null; });
  world.shake = 8; sfx.boom(); sfx.solve();
  h.liftY = 0; h.liftX = 0; h.fade = 1; h.staff = null;
  h.order = { type: h.id === 'sul' ? 'guard' : 'follow', label: ORDER_LABEL[h.id === 'sul' ? 'guard' : 'follow'] };
  banner(ob.done);
  chatLog('관문', ob.done + ' 길이 열렸어요.', '#ffe066');
  say(h, '열었다.');
}
// 관문 그리기 (길을 막는 칸 위에 덧그림) + 이어진 장치 + 도움말 표지판
function drawObstacle() {
  const ob = world.ob;
  if (!ob) return;
  const A = HEUKSU[ob.who].accent;
  if (!ob.solved) for (const b of ob.blocks) {
    const r = obPx(b);
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    switch (ob.kind) {
      case 'vines':
        px(r.x, r.y, r.w, r.h, '#1f3a22');
        for (let y = r.y; y < r.y + r.h; y += 5) { vCurve('#3d6a34', 1.4, r.x, y, r.x + r.w / 2 + Math.sin(y) * 3, y + 3, r.x + r.w, y + 1); vCircle('#5f9a4a', r.x + ((y * 7) % r.w), y + 2, 1.4); }
        break;
      case 'lockgate': case 'wooddoor': case 'bargate':
        px(r.x, r.y, r.w, r.h, '#5a4030');
        for (let x = r.x; x < r.x + r.w; x += 4) px(x, r.y, 1, r.h, '#3e2c20');
        for (let y = r.y + 6; y < r.y + r.h; y += 18) px(r.x, y, r.w, 2, '#6e6a70');
        if (ob.kind === 'lockgate') { vRound('#b8963a', r.x + 2, r.y + r.h - 22, r.w - 4, 9, 2); vCircle('#3e2c20', r.x + r.w / 2, r.y + r.h - 18, 1.3); }
        if (ob.kind === 'bargate') px(r.x - 2, r.y + r.h / 2, r.w + 4, 3, '#8a6a3a');
        break;
      case 'rock': case 'rubble': {
        px(r.x, r.y, r.w, r.h, '#3e3a40');
        for (let y = r.y; y < r.y + r.h; y += 10) for (let x = r.x - 6; x < r.x + r.w; x += 10) vRound(ob.kind === 'rubble' ? '#6e6258' : '#6a6670', x + ((y / 10) % 2) * 5, y, 11, 10, 4);
        for (let y = r.y + 4; y < r.y + r.h; y += 14) vLine('#2a262c', 0.6, [r.x + 2, y, r.x + r.w / 2, y + 4, r.x + r.w - 2, y + 2]);
        if (ob.kind === 'rubble') { ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h - 12, 7, 0, Math.PI * 2); ctx.strokeStyle = '#5a4030'; ctx.lineWidth = 1.5; ctx.stroke(); }
        break;
      }
      case 'branches':
        px(r.x, r.y, r.w, r.h, '#3a2c1c');
        for (let x = r.x; x < r.x + r.w; x += 7) vLine('#5a4430', 1.2, [x, r.y + 1, x + 5, r.y + 6]);
        break;
      case 'grate': case 'hatch':
        px(r.x, r.y, r.w, r.h, 'rgba(20,18,24,0.6)');
        for (let x = r.x + 1; x < r.x + r.w; x += 3) px(x, r.y, 1.2, r.h, '#7a7e88');
        px(r.x, r.y + 1, r.w, 1.5, '#9a9ea8');
        break;
      case 'barricade':
        px(r.x, r.y, r.w, r.h, '#4a3624');
        for (let y = r.y; y < r.y + r.h; y += 8) { vLine('#6e5034', 2, [r.x - 2, y, r.x + r.w + 2, y + 5]); vPath('#c8b89a', () => { ctx.moveTo(r.x + r.w, y + 2); ctx.lineTo(r.x + r.w + 4, y + 4); ctx.lineTo(r.x + r.w, y + 5); ctx.closePath(); }); }
        break;
      case 'irongate':
        px(r.x, r.y, r.w, r.h, '#2a2830');
        for (let x = r.x + 2; x < r.x + r.w; x += 4) px(x, r.y, 2, r.h, '#5a5e68');
        for (let y = r.y + 4; y < r.y + r.h; y += 12) { px(r.x, y, r.w, 2, '#6e727c'); vCircle('#9a9ea8', r.x + r.w / 2, y + 1, 1); }
        break;
      case 'hedge':
        px(r.x, r.y, r.w, r.h, '#1e3a1e');
        for (let x = r.x; x < r.x + r.w; x += 4) { vCircle('#2e5a2a', x + 2, r.y + 4, 3); vLine('#c8c0a0', 0.4, [x, r.y + 2, x + 1.5, r.y + 0.5]); }
        break;
      case 'barrier': {
        const a = 0.35 + Math.sin(tick * 0.08) * 0.12;
        px(r.x, r.y, r.w, r.h, `rgba(127,180,210,${a})`);
        for (let y = r.y + (tick % 16); y < r.y + r.h; y += 16) vLine('rgba(220,240,250,0.6)', 0.6, [r.x + 2, y, r.x + r.w - 2, y + 4]);
        break;
      }
    }
    ctx.restore();
  }
  // 이어진 장치들
  if (ob.prop) {
    const px0 = ob.prop[0] * T + T / 2, py0 = (ob.prop[1] + 1) * T;
    if (ob.kind === 'branches') {           // 높은 레버
      vRound('#3a3a42', px0 - 4, py0 - 10, 8, 10, 1.5);
      const ang = ob.pulled || ob.solved ? 0.9 : -0.9;
      vLine('#8a6a3a', 1.2, [px0, py0 - 5, px0 + Math.sin(ang) * 8, py0 - 5 - Math.cos(ang) * 8]);
      vCircle('#c8402e', px0 + Math.sin(ang) * 8, py0 - 5 - Math.cos(ang) * 8, 1.6);
    } else if (ob.kind === 'grate') {       // 좁은 틈
      vPath('#08060a', () => { ctx.moveTo(px0 + 2, py0 - 26); ctx.lineTo(px0 + 4, py0 - 14); ctx.lineTo(px0 + 2, py0 - 6); ctx.lineTo(px0 + 4, py0); ctx.lineTo(px0 + 1, py0); ctx.lineTo(px0 - 1, py0 - 12); ctx.closePath(); });
    } else if (ob.kind === 'lockgate' && !ob.solved) {   // 열쇠가 묻힌 잔해
      for (let i = 0; i < 6; i++) vRound(['#6e6258', '#5a4030', '#7a7068'][i % 3], px0 - 10 + i * 3.4, py0 - 5 - (i % 2) * 3, 6, 5, 1.5);
      if (tick % 70 < 8) vCircle('#ffe066', px0 + 2, py0 - 7, 0.8);
    } else if (ob.kind === 'hatch' && !ob.solved) {      // 감방 속 열쇠
      vLine('#d8b84a', 0.8, [px0 - 2, py0 - 3, px0 + 2, py0 - 3]); vCircle('#d8b84a', px0 - 3, py0 - 3, 1.2);
    } else if (ob.kind === 'hedge') {       // 높이 매달린 종
      vLine('#6a5a4a', 0.5, [px0, py0 - 34, px0, py0 - 22]);
      const sw = ob.ring && !ob.solved ? Math.sin(tick * 0.6) * 0.4 : ob.ring ? Math.sin(tick * 0.2) * 0.15 : 0;
      ctx.save(); ctx.translate(px0, py0 - 22); ctx.rotate(sw);
      vPath('#c9a54a', () => { ctx.moveTo(0, 0); ctx.quadraticCurveTo(5, 0.5, 5.5, 8); ctx.lineTo(-5.5, 8); ctx.quadraticCurveTo(-5, 0.5, 0, 0); });
      vCircle('#8a6a2a', 0, 9, 1.2);
      ctx.restore();
    }
  }
  // 도움말 표지판 ("?"): 해결 전에는 흑수 색으로 빛남
  if (!ob.solved) {
    const sx = ob.sign[0] * T + T / 2, sy = (ob.sign[1] + 1) * T, bob = Math.sin(tick * 0.1) * 1;
    px(sx - 0.5, sy - 12, 1.5, 12, '#5a4030');
    vRound('#d8c9a8', sx - 6, sy - 21 + bob, 12, 10, 2);
    ctx.save(); ctx.shadowColor = A; ctx.shadowBlur = 4; text('?', sx, sy - 21 + bob, 9, '#5a3a20', 'center', false); ctx.restore();
    if (chatOpen) { const r = obPx(ob.blocks[0]); text(`${HEUKSU[ob.who].sign}: ${ob.act}`, r.x + r.w / 2, Math.max(r.y, world.cam.y + 30) - 10, 7, A, 'center'); }
  }
}
// 주인공이 관문이나 표지판 가까이 있으면 화면 아래에 도움말
function drawObstacleHelp() {
  const ob = world.ob;
  if (!ob || ob.solved) return;
  const K = katsu, sx = ob.sign[0] * T + T / 2, sy = (ob.sign[1] + 1) * T;
  const b = obPx(ob.blocks[0]);
  const near = Math.hypot(cxOf(K) - sx, cyOf(K) - sy) < 90 || (Math.abs(cxOf(K) - (b.x + b.w / 2)) < 70 && cyOf(K) > b.y - 20 && cyOf(K) < b.y + b.h + 30);
  if (!near) return;
  if (!ob.tipped) { ob.tipped = true; chatLog('관문', `${ob.name}: ${ob.why} 엔터 → "${ob.cmd}"`, '#ffe066'); }
}
/* ---------- 꼭 흑수에게 명령해야 하는 곳 위의 큰 '!' 표시 ----------
   관문(덩굴, 잠긴 문, 바위 …)과 묘가 업어 넘겨야 하는 벽 위에 떠 있고,
   가까이 가면 누구에게 뭐라고 말할지 말풍선으로 알려 줌 */
function drawCommandMarks() {
  const ob = world.ob, list = [];
  if (ob && !ob.solved) list.push({ x: ob.sign[0] * T + T / 2, y: ob.sign[1] * T - 14, who: ob.who, cmd: ob.cmd });
  for (const m of world.marks || []) if (!m.done) list.push(m);
  for (const m of list) drawMark(m);
}
// 미니보스가 큰 공격을 준비 중이면 머리 위에 (화면 맨 위라 가려지면 옆에) '!' 표시 — 캐릭터들보다 위에 그림
function drawMinibossMark() {
  const e = world.mb;
  if (!e || e.dead || e.mb.state !== 'tell') return;
  const top = e.y - 12 < world.cam.y + 66;                    // 머리 위가 화면 위 상태 표시에 가려지면 옆에 표시
  const side = cxOf(e) - world.cam.x > W / 2 ? -1 : 1;
  drawMark({ x: top ? cxOf(e) + side * (e.w / 2 + 14) : cxOf(e), y: top ? Math.max(cyOf(e), world.cam.y + 66) : e.y - 12, who: e.mb.def.who, cmd: e.mb.def.cmd, noBubble: true });
}
function drawMark(m) {
  const K = katsu, A = HEUKSU[m.who].accent;
  const bob = Math.sin(tick * 0.09) * 2;
  const x = m.x, y = m.y - 10 + bob;                    // 표시 가운데
  const dist = Math.hypot(cxOf(K) - x, cyOf(K) - y);
  // 화면 밖 아주 먼 곳은 그리지 않음
  if (Math.abs(x - world.cam.x - W / 2) > W && Math.abs(y - world.cam.y - H / 2) > H) return;
  // 퍼지는 고리 (눈에 띄게)
  const pr = (tick % 60) / 60;
  ctx.globalAlpha = 0.5 * (1 - pr); ctx.beginPath(); ctx.arc(x, y, 8 + pr * 8, 0, Math.PI * 2); ctx.strokeStyle = A; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
  // 큰 동그라미 + 느낌표
  vCircle('#120c18', x, y, 9.2);
  vCircle(A, x, y, 8);
  vCircle('rgba(255,255,255,0.18)', x - 2, y - 2.5, 3.5);
  vRound('#ffffff', x - 1.4, y - 5.5, 2.8, 7.2, 1.2);     // 느낌표 막대
  vCircle('#ffffff', x, y + 4.4, 1.5);                    // 느낌표 점
  // 가까이 오면 말풍선: 누구에게, 뭐라고 (미니보스는 화면 위 체력바 아래에 따로 표시)
  if (dist < 170 && !m.noBubble) {
    const known = save.team.includes(m.who);
    const l1 = known ? `${heuksuName(m.who)}에게 명령해 보세요` : `${heuksuName(m.who)}의 힘이 필요해요`;
    const l2 = `엔터 → "${m.cmd}"`;
    ctx.font = `7px ${FONT}`; const w1 = ctx.measureText(fmt(l1)).width;
    ctx.font = `7.5px ${FONT}`; const w2 = ctx.measureText(fmt(l2)).width;
    const bw = Math.max(w1, w2) + 12, bh = 25, bx = clamp(x - bw / 2, world.cam.x + 2, world.cam.x + W - bw - 2);
    const below = y - 14 - bh < world.cam.y + 30;          // 화면 위쪽 끝이면 말풍선을 ! 아래에 (위쪽 상태 표시를 가리지 않게)
    const byy = below ? y + 14 : y - 14 - bh;
    frame(bx, byy, bw, bh, 'rgba(20,14,30,0.94)', A);
    vPath('rgba(20,14,30,0.94)', () => { if (below) { ctx.moveTo(x - 3, byy); ctx.lineTo(x + 3, byy); ctx.lineTo(x, byy - 4); } else { ctx.moveTo(x - 3, byy + bh); ctx.lineTo(x + 3, byy + bh); ctx.lineTo(x, byy + bh + 4); } ctx.closePath(); });
    text(l1, bx + bw / 2, byy + 3, 7, A, 'center', false);
    text(l2, bx + bw / 2, byy + 13, 7.5, '#ffe8a0', 'center', false);
  }
}
// 묘의 업어 넘기기가 관문을 건너뛰지 못하게: 두 지점 사이에 아직 안 풀린 관문이 있는지
function crossesObstacle(x0, y0, x1, y1) {
  const ob = world.ob;
  if (!ob || ob.solved) return false;
  return ob.blocks.some(b => {
    const r = obPx(b);
    return Math.max(x0, x1) > r.x && Math.min(x0, x1) < r.x + r.w && Math.max(y0, y1) + 4 > r.y && Math.min(y0, y1) - 80 < r.y + r.h;
  });
}

/* ---------- 16. 적 AI ---------- */
function updateEnemy(e) {
  const d = e.stats || ENEMY[e.type];                         // 라운드에 맞게 강해진 능력치
  if (tick % 15 === 0 && !bodyFree(e.x, e.y, e.w, e.h)) placeSafely(e);
  if (e.spawnT > 0) { e.spawnT--; return; }
  if (e.mb && updateMiniboss(e)) {                             // 미니보스가 큰 공격을 준비하는 중: 제자리에서 기를 모음
    e.vx *= 0.6;
    if (d.fly) { e.vy *= 0.8; moveBody(e, true); } else { e.vy = Math.min(e.vy + GRAVITY, 6); moveBody(e, false); }
    return;
  }
  if (e.stunT > 0) {                                           // 인의 포효에 얼어붙음
    e.stunT--; e.vx *= 0.8;
    if (ENEMY[e.type].fly) moveBody(e, true); else { e.vy = Math.min(e.vy + GRAVITY, 6); moveBody(e, false); }
    return;
  }
  if (e.hurtT > 0) e.hurtT--;
  if (e.dropT > 0) e.dropT--;
  const tempo = e.tempo || 1;                                  // 라운드가 높을수록 공격 준비가 빨라짐
  e.cd -= tempo; e.atkCd -= tempo;
  // 독 피해 (갑옷 무시)
  if (e.poisonT > 0) {
    e.poisonT--;
    if (e.poisonT % 30 === 0) { e.hp -= e.poisonDmg; popText(cxOf(e), e.y - 2, String(e.poisonDmg), '#7ad86a', 6); if (e.hp <= 0) killEnemy(e, e.poisonBy); }
    if (tick % 6 === 0) world.parts.push({ x: cxOf(e) + rand(-4, 4), y: e.y, vx: 0, vy: -0.4, life: 16, max: 16, color: '#7ad86a', size: 1, grav: 0 });
    if (e.dead) return;
  }
  rogueEnemyTick(e);                                           // 화상 · 재생 (rogue.js)
  if (e.dead) return;
  const K = katsu;
  // 아직 눈치채지 못한 적: 주인공이나 흑수가 가까이 오면 덤벼듦
  if (!e.aggro) {
    const near = Math.hypot(cxOf(K) - cxOf(e), cyOf(K) - cyOf(e)) < 120 || world.heuksu.some(h => h.down <= 0 && Math.hypot(cxOf(h) - cxOf(e), cyOf(h) - cyOf(e)) < 70);
    if (near) aggroGroup(e);
    else {
      if (d.fly) { e.t++; e.vy = Math.sin(e.t * 0.05) * 0.3; e.vx *= 0.9; moveBody(e, true); }
      else { e.vx *= 0.8; e.vy = Math.min(e.vy + GRAVITY, 6); moveBody(e, false); }
      return;
    }
  }
  // 상대 고르기: 가로막는 흑수가 있으면 흑수와 싸우고, 아니면 주인공을 노림
  let tgt = K;
  let bestD = e.type === 'archer' ? 0 : 26;
  if (e.type !== 'assassin' && e.type !== 'boss') {
    for (const h of world.heuksu) {
      if (h.down > 0 || h.id === 'sa') continue;
      const dd = Math.hypot(cxOf(h) - cxOf(e), cyOf(h) - cyOf(e));
      if (dd < bestD) { bestD = dd; tgt = h; }
    }
  }
  // 사의 그림자 숨기: 숨은 주인공은 노리지 못함 (곁의 흑수와만 싸움)
  if (tgt === K && K.hideT > 0) {
    e.vx *= 0.85;
    if (d.fly) moveBody(e, true); else { e.vy = Math.min(e.vy + GRAVITY, 6); moveBody(e, false); }
    return;
  }
  const dx = cxOf(tgt) - cxOf(e), dy = cyOf(tgt) - cyOf(e);
  const dist = Math.hypot(dx, dy);
  if (e.wind > 0) {
    // 공격 준비 동작 (빨갛게 번쩍임) → 끝나면 공격
    e.wind--; e.vx *= 0.7;
    if (e.wind === 0) enemyStrike(e, tgt);
  } else if (ENEMY_AI[e.type]) ENEMY_AI[e.type](e, d, tgt, dx, dy, dist);
  else walkAI(e, d, tgt, dx, dy, dist);

  if (d.fly) moveBody(e, true);
  else { e.vy = Math.min(e.vy + GRAVITY, 6); moveBody(e, e.dropT > 0); }
}

// 기본: 걸어서 다가가 근접 공격
function walkAI(e, d, tgt, dx, dy, dist) {
  e.face = Math.sign(dx) || e.face;
  const close = Math.abs(dx) < (e.w + tgt.w) / 2 + 4 && Math.abs(dy) < 16;
  if (close) {
    e.vx *= 0.7;
    if (e.atkCd <= 0) { e.wind = 14; e.atkCd = 60; }
  } else if (e.hurtT <= 0) e.vx += (e.face * d.speed - e.vx) * 0.15;
  groundNav(e, dx, dy);
}
// 땅 위 적의 길 찾기: 벽이면 점프, 위에 있으면 가끔 점프, 아래면 발판에서 내려감
function groundNav(e, dx, dy) {
  if (!e.onGround) return;
  if (e.hitWall) e.vy = -4.4;
  else if (dy < -22 && Math.abs(dx) < 70 && Math.random() < 0.03) e.vy = -4.6;
  else if (dy > 20 && e.onOneWay && Math.random() < 0.05) e.dropT = 10;
}
function enemyStrike(e, tgt) {
  const reach = { x: e.x - 5, y: e.y - 4, w: e.w + 10, h: e.h + 8 };
  const dmg = (e.stats || ENEMY[e.type]).dmg;
  const dir = e.face;
  // 가까이 붙은 적의 베기: 몸이 깜빡이는 준비 동작(e.wind) 뒤에 휘두르는 공격이라 주인공도 맞음 (회피 · 합으로 막을 수 있음)
  //  몸에 그냥 닿는 것만으로는 다치지 않음. 특수 공격은 대부분 거리가 있어야 쓰므로, 바짝 붙었을 때는 이 베기로 공격함
  if (!world.slashes) world.slashes = [];
  world.slashes.push({ x: cxOf(e) + dir * (e.w / 2 + 3), y: cyOf(e), face: dir, t: 9 });
  if (overlap(reach, katsu)) hurtKatsu(dmg, dir, e);
  for (const h of world.heuksu) if (h.down <= 0 && overlap(reach, h)) hurtHeuksu(h, dmg + 1, dir);
  void tgt;
}

const ENEMY_AI = {
  slime(e, d, tgt, dx, dy) {
    if (Math.abs(dx) < 12 && Math.abs(dy) < 14 && e.atkCd <= 0) { e.wind = 12; e.atkCd = 70; return; }
    if (!e.onGround) return;
    e.vx *= 0.8;
    if (--e.t <= 0 || e.hitWall) { e.face = Math.sign(dx) || 1; e.vx = e.face * rand(1, 1.6); e.vy = (dy < -16 || e.hitWall) ? -4.6 : -rand(2.4, 3.2); e.t = rand(40, 70); }
  },
  bat(e, d, tgt, dx, dy, dist) {
    e.t++; e.face = Math.sign(dx) || 1;
    if (dist < 14 && e.atkCd <= 0) { e.wind = 10; e.atkCd = 70; return; }
    const sp = d.speed;
    e.vx += (dx / Math.max(dist, 1) * sp - e.vx) * 0.05;
    e.vy += (dy / Math.max(dist, 1) * sp + Math.sin(e.t * 0.1) * 0.5 - e.vy) * 0.08;
  },
  thief(e, d, tgt, dx, dy, dist) { walkAI(e, d, tgt, dx, dy, dist); },
  archer(e, d, tgt, dx, dy, dist) {
    // 주인공을 우선으로 노림
    const K = katsu;
    const kdx = cxOf(K) - cxOf(e), kdy = cyOf(K) - cyOf(e), kd = Math.hypot(kdx, kdy);
    e.face = Math.sign(kdx) || 1;
    if (e.state === 'aim') {
      e.vx *= 0.7;
      if (--e.t <= 0) {
        const sp = 2.6;
        sfx.shoot();
        world.projs.push({ kind: 'arrow', team: 'enemy', x: cxOf(e), y: e.y + 5, w: 6, h: 2, vx: kdx / kd * sp, vy: kdy / kd * sp, dmg: 1, life: 160 });
        e.state = 'idle'; e.cd = rand(100, 140);
      }
      return;
    }
    let want = 0;
    if (dist < 40) want = -Math.sign(dx); else if (kd > 170) want = e.face;
    if (e.hurtT <= 0) e.vx += (want * d.speed - e.vx) * 0.15;
    if (e.cd <= 0 && kd < 200 && !(K.hideT > 0) && lineClear(cxOf(e), cyOf(e), cxOf(K), cyOf(K))) { e.state = 'aim'; e.t = 30; }
    groundNav(e, kdx, kdy);
  },
  knight(e, d, tgt, dx, dy, dist) {
    e.face = Math.sign(dx) || 1;
    if (Math.abs(dx) < 34 && Math.abs(dy) < 20 && e.cd <= 0 && e.onGround) { e.cd = 120; e.state = 'slam'; e.wind = 30; return; }
    walkAI(e, d, tgt, dx, dy, dist);
  },
  captain(e, d, tgt, dx, dy, dist) {
    e.face = Math.sign(dx) || 1;
    if (!e.summoned && e.hp < e.maxHp / 2) {
      e.summoned = true;
      spawnAt([Math.floor(cxOf(e) / T), Math.floor((e.y + e.h) / T) - 1], ['spear', 'shield']);
      popText(cxOf(e), e.y - 10, '경비병! 이리 와라!', '#ffd0a0');
    }
    if (Math.abs(dx) < 40 && Math.abs(dy) < 20 && e.cd <= 0 && e.onGround) { e.cd = 110; e.state = 'slam'; e.wind = 26; return; }
    walkAI(e, d, tgt, dx, dy, dist);
  },
  assassin(e, d) {
    // 흑수가 가까우면 도망, 멀면 주인공에게 단검 던지기
    const K = katsu;
    const threat = nearestHeuksuTo(cxOf(e), cyOf(e), 80);
    const kdx = cxOf(K) - cxOf(e), kdy = cyOf(K) - cyOf(e), kd = Math.hypot(kdx, kdy);
    if (threat) {
      const away = Math.sign(cxOf(e) - cxOf(threat)) || 1;
      e.face = away;
      e.vx += (away * d.speed - e.vx) * 0.2;
      if (e.onGround && (e.hitWall || !solidAt(Math.floor((cxOf(e) + away * 10) / T), Math.floor((e.y + e.h + 2) / T)) && tileAt(Math.floor((cxOf(e) + away * 10) / T), Math.floor((e.y + e.h + 2) / T)) !== 2)) e.vy = -4.8;  // 벽이나 낭떠러지 앞에서 점프
      if (e.hitWall && e.onGround && Math.random() < 0.02) { e.vx = -away * 3; }  // 몰리면 반대로 빠져나가려 함
    } else {
      e.vx *= 0.85;
      e.face = Math.sign(kdx) || 1;
      if (e.cd <= 0 && kd < 170 && !(K.hideT > 0) && lineClear(cxOf(e), cyOf(e), cxOf(K), cyOf(K))) {
        e.cd = 110;
        world.projs.push({ kind: 'dagger', team: 'enemy', x: cxOf(e), y: cyOf(e), w: 5, h: 2, vx: kdx / kd * 3.2, vy: kdy / kd * 3.2, dmg: 1, life: 120 });
      }
    }
    // 바짝 붙은 흑수는 벤다
    const adj = nearestHeuksuTo(cxOf(e), cyOf(e), 16);
    if (adj && e.atkCd <= 0) { e.atkCd = 50; hurtHeuksu(adj, 2, Math.sign(cxOf(adj) - cxOf(e)) || 1); }
  },
  boss(e, d, tgt, dx, dy) {
    // 체력에 따라 3단계로 바뀜
    const ratio = e.hp / e.maxHp;
    const phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
    if (phase !== e.phase) {
      e.phase = phase;
      if (phase === 2) { banner('가짜 군주의 갑옷이 깨졌다! 부하를 부른다!'); chatLog('안내', '갑옷이 깨졌어요. 이제 무리·날짐승에 강한 흑수가 유리해요.', '#9ad8ff'); }
      if (phase === 3) { banner('가짜 군주가 분노했다!'); chatLog('안내', '분노해서 빨라졌어요. 빠른 적에 강한 흑수(인·술·오)가 유리해요.', '#9ad8ff'); }
      world.shake = 10; sfx.boom();
    }
    e.tagsNow = phase === 1 ? ['boss', 'elite', 'armored'] : phase === 2 ? ['boss', 'elite'] : ['boss', 'elite', 'fast'];
    const K = katsu;
    const kdx = cxOf(K) - cxOf(e);
    e.t--;
    switch (e.state) {
      case 'idle':
        e.face = Math.sign(kdx) || 1;
        if (e.hurtT <= 0) e.vx += (e.face * 0.5 * (phase === 3 ? 1.6 : 1) - e.vx) * 0.1;
        if (e.t <= 0) {
          const opts = ['leap', 'charge', 'rockfall'];
          if (phase >= 2) opts.push('summon', 'barrage');
          if (phase === 3) opts.push('leap', 'charge');
          e.next = pick(opts); e.state = 'tell'; e.t = phase === 3 ? 22 : 36;
        }
        break;
      case 'tell':
        e.vx *= 0.7;
        if (e.t <= 0) {
          e.state = e.next;
          if (e.next === 'leap') { e.vy = -5.6; e.vx = clamp(kdx / 40, -3, 3); e.t = 999; }
          else if (e.next === 'charge') { e.face = Math.sign(kdx) || 1; e.t = 50; }
          else if (e.next === 'barrage') { bossBarrage(e, phase); e.state = 'summon'; e.t = 50; }   // 원형 탄막
          else if (e.next === 'rockfall') { bossRockfall(e); e.state = 'summon'; e.t = 50; }       // 낙석
          else {
            e.t = 40;
            const alive = world.enemies.filter(m => !m.dead).length;
            if (alive < 8) spawnAt([Math.floor(cxOf(e) / T), 26], pick([['bat', 'bat', 'bat'], ['slime', 'slime', 'slime'], ['thief', 'bat']]));
          }
        }
        break;
      case 'leap':
        if (e.onGround && e.t < 990) { groundSlam(e, phase === 3 ? 2.6 : 2.1); e.state = 'idle'; e.t = phase === 3 ? 40 : 70; }
        break;
      case 'charge':
        e.vx = e.face * (phase === 3 ? 3.8 : 3);
        if (!e.chargeHit && overlap(e, K)) { e.chargeHit = true; hurtKatsu(2, e.face, e); }   // 돌진 패턴에 부딪히면 피해 (돌진 한 번에 한 번)
        if (e.t <= 0 || e.hitWall) { e.state = 'idle'; e.t = 60; e.vx = 0; world.shake = 4; e.chargeHit = false; }
        break;
      case 'summon':
        e.vx *= 0.8;
        if (e.t <= 0) { e.state = 'idle'; e.t = 60; }
        break;
    }
    // 보스 몸에 닿아도 주인공은 피해 없음 (돌진 · 내려찍기 · 탄막 같은 패턴으로만 피해)
    for (const h of world.heuksu) if (h.down <= 0 && overlap(e, h) && e.atkCd <= 0) { hurtHeuksu(h, 3, Math.sign(cxOf(h) - cxOf(e)) || 1); e.atkCd = 30; }
    void dx; void dy; void tgt; void d;
  },
};
// 중갑병·대장의 내려찍기는 준비 동작 뒤 충격파 발사
const _strike = enemyStrike;
enemyStrike = function (e, tgt) {
  if (e.state === 'slam') { e.state = 'idle'; groundSlam(e, 2); }
  _strike(e, tgt);
};
function groundSlam(e, speed) {
  if (!e.onGround) return;
  for (const dir of [-1, 1]) world.projs.push({ kind: 'wave', team: 'enemy', x: cxOf(e) - 3 + dir * e.w / 2, y: e.y + e.h - 6, w: 7, h: 6, vx: dir * speed, vy: 0, dmg: 1, life: 80, hitSet: new Set() });
  burst(cxOf(e), e.y + e.h, '#e6dcc8', 10, 1.6);
  world.shake = Math.max(world.shake, 5);
  sfx.boom();
}
function nearestHeuksuTo(x, y, range) {
  let best = null, bd = range;
  for (const h of world.heuksu) { if (h.down > 0) continue; const d = Math.hypot(cxOf(h) - x, cyOf(h) - y); if (d < bd) { bd = d; best = h; } }
  return best;
}

/* ---------- 17. 투사체, 줍기, 상자 ---------- */
function updateProjs() {
  for (const p of world.projs) {
    p.life--;
    p.vy += p.grav || 0;
    p.x += p.vx; p.y += p.vy;
    if (p.kind !== 'wave' && solidAt(Math.floor((p.x + p.w / 2) / T), Math.floor((p.y + p.h / 2) / T))) { p.life = 0; burst(p.x, p.y, '#d8d0c0', 3, 0.8); if (p.team === 'enemy') projLand(p); continue; }
    if (p.kind === 'wave') {
      // 충격파는 땅을 따라 이동하다 벽에 막히면 사라짐
      if (solidAt(Math.floor((p.x + (p.vx > 0 ? p.w : 0)) / T), Math.floor((p.y + 2) / T)) || !tileAt(Math.floor((p.x + p.w / 2) / T), Math.floor((p.y + p.h + 1) / T))) p.life = 0;
    }
    if (p.team === 'enemy') {
      // 주인공 바로 앞까지 온 투사체: 곁의 흑수가 쳐냄 (합)
      const K = katsu, near = { x: K.x - 5, y: K.y - 5, w: K.w + 10, h: K.h + 10 };
      if (K.dodge <= 0 && K.inv <= 0 && !world.dying && !world.won && overlap(p, near) && tryDeflect(p)) continue;
      if (overlap(p, katsu)) { hurtKatsu(p.dmg, Math.sign(p.vx) || 1); if (p.kind !== 'wave' && katsu.dodge <= 0) p.life = 0; }
      if (p.heroOnly) continue;                                   // 주인공을 노린 특수 공격은 흑수를 통과함
      for (const h of world.heuksu) {
        if (h.down > 0 || !overlap(p, h)) continue;
        if (p.kind === 'wave') { if (!p.hitSet.has(h)) { p.hitSet.add(h); hurtHeuksu(h, 2, Math.sign(p.vx) || 1); } }
        else { hurtHeuksu(h, p.dmg, Math.sign(p.vx) || 1); p.life = 0; break; }
      }
    } else {
      for (const e of world.enemies) {
        if (!e.dead && e.spawnT <= 0 && overlap(p, e)) { heuksuHit(p.owner, e, p.dmg); p.life = 0; break; }
      }
      if (p.deflected && tick % 2 === 0) world.parts.push({ x: p.x + p.w / 2, y: p.y + p.h / 2, vx: 0, vy: 0, life: 8, max: 8, color: '#fff6c8', size: 1, grav: 0 });   // 되받아친 투사체: 빛 꼬리
    }
    if (p.x < -20 || p.y < -40 || p.x > world.map.w * T + 20 || p.y > world.map.h * T + 20) p.life = 0;
  }
  world.projs = world.projs.filter(p => p.life > 0);
}
// 떨어진 것 줍기 (엽전은 골드, 보랏빛 구슬은 흑수환)
function collectPickup(p, who) {
  if (p.kind === 'gold') { p.amount = Math.round(p.amount * (world.goldMul || 1) * (resonance('gold') ? 1.5 : 1)); save.gold = (save.gold || 0) + p.amount; popText(cxOf(who), who.y - 8, `골드 +${p.amount}`, '#ffd84a', 6); }
  else { save.hwan++; popText(cxOf(who), who.y - 8, '흑수환 +1', '#c89aff', 6); }
  sfx.coin();
}
function updatePickups() {
  const K = katsu;
  const fetching = world.heuksu.some(h => h.order.type === 'fetch' && h.down <= 0);
  for (const p of world.pickups) {
    if (!fetching) p.life--;
    const d = Math.hypot(cxOf(K) - p.x, cyOf(K) - p.y);
    if (d < 60) { p.x += (cxOf(K) - p.x) * 0.15; p.y += (cyOf(K) - p.y) * 0.15; }   // 주인공에게 끌려옴
    else { p.vy = Math.min(p.vy + GRAVITY, 4); p.vx *= 0.95; moveBody(p, false); }
    if (d < 8) { p.life = 0; collectPickup(p, K); }
  }
  world.pickups = world.pickups.filter(p => p.life > 0);
  for (const c of world.chests) if (!c.open && overlap(c, K)) openChest(c);
}
// 보물 상자 열기 (by: 연 흑수. 없으면 주인공이 연 것)
function openChest(c, by) {
  const K = katsu;
  c.open = true; sfx.pick();
  const who = by ? `${jo(heuksuName(by.id), '이', '가')} 가져온 상자` : '보물 상자';
  if (hasRelic('mapfrag')) { save.hwan += 3; popText(cxOf(c), c.y - 18, '흑수환 +3', '#c89aff', 6); }
  // 유물: 아직 없는 것 중 하나 (탐험 구역 상자에서 더 잘 나옴)
  const left = RELICS.filter(r2 => !hasRelic(r2.id));
  if (left.length && Math.random() < (world.final ? 0.15 : 0.3)) {
    const R = pick(left);
    save.relics.push(R.id);
    if (R.id === 'jade') { katsu.maxHp = katsuMaxHp(); katsu.hp += 3; }
    world.heuksu.forEach(h => { const hp = h.hp; h.st = heuksuStats(h.id); h.maxHp = h.st.maxHp; h.hp = Math.min(h.maxHp, hp); });
    world.popup = { title: '유물을 찾았다!', icon: 'relic:' + R.id, name: R.name, desc: R.desc, t: 0 };
    chatLog(who, `유물 「${R.name}」을(를) 얻었어요! ${R.desc}`, '#ffe066');
    burst(cxOf(c), c.y, R.color, 16, 1.8); sfx.gift();
    return;
  }
  const r = Math.random();
  if (r < 0.3) { const n = 3 + Math.floor(Math.random() * 4); save.hwan += n; popText(cxOf(c), c.y - 8, `흑수환 +${n}`, '#c89aff'); chatLog(who, `흑수환 ${n}개를 얻었어요.`, '#ffe066'); }
  else if (r < 0.7) { const n = 15 + Math.floor(Math.random() * 16); save.gold = (save.gold || 0) + n; popText(cxOf(c), c.y - 8, `골드 +${n}`, '#ffd84a'); chatLog(who, `골드 ${n}을(를) 얻었어요.`, '#ffe066'); }
  else { K.hp = K.maxHp; popText(cxOf(c), c.y - 8, '체력 회복', '#7dffa0'); chatLog(who, '약초로 {이름}의 체력을 모두 회복했어요.', '#ffe066'); }
  burst(cxOf(c), c.y, '#ffe066', 12, 1.6);
}
// 아직 줍지 않은 보상 목록 (흑수환 조각과 닫힌 상자)
function rewardsLeft(f) {
  const list = world.pickups.filter(p => p.life > 0).map(p => ({ kind: 'orb', ref: p, x: p.x, y: p.y + 2 }))
    .concat(world.chests.filter(c => !c.open).map(c => ({ kind: 'chest', ref: c, x: cxOf(c), y: c.y + c.h })));
  return f ? list.filter(r => (!f.side || (f.side === 'left' ? r.x < f.pivot.x : f.side === 'right' ? r.x > f.pivot.x : f.side === 'up' ? r.y < f.pivot.y - 18 : r.y > f.pivot.y + 10))) : list;
}
function updateParticles() {
  for (const p of world.parts) { p.life--; p.vy += p.grav; p.x += p.vx; p.y += p.vy; }
  world.parts = world.parts.filter(p => p.life > 0);
  for (const t of world.texts) { t.life--; t.y -= 0.35; }
  world.texts = world.texts.filter(t => t.life > 0);
}

/* ---------- 18. 호감도 (진) ---------- */
function addAffinity(n, why) {
  const j = save.jin;
  j.aff = clamp(j.aff + n, 0, 100);
  void why;
}

/* ---------- 19. 라운드 진행 ---------- */
function updateStage() {
  const S = world.stage, info = world.info;
  world.time++;
  // 시간에 맞춰 몰려오는 적
  while (world.waveIdx < world.waves.length && world.time >= world.waves[world.waveIdx].t) {
    const wv = world.waves[world.waveIdx++];
    spawnAt(info.spawns[wv.p], wv.list);
    if (world.waveIdx === 1 || world.waves[world.waveIdx - 1].t !== (world.waves[world.waveIdx - 2] || {}).t) banner('적이 몰려온다!');
  }
  // 함정: 주인공이 지나가면 위층에서 적이 떨어짐
  (info.traps || []).forEach((tr, i) => {
    if (world.trapsDone[i] || katsu.y < tr.y * T) return;
    world.trapsDone[i] = true;
    spawnAt(tr.p, tr.list);
    banner('위에서 적이 뛰어내린다!');
  });
  // 버티기 라운드 (봉화대)
  if (S.req === 'survive') {
    const b = info.beacon;
    const inBeacon = cxOf(katsu) > b[0] * T && cxOf(katsu) < (b[0] + b[2]) * T && katsu.y + katsu.h > b[1] * T && katsu.y < (b[1] + b[3]) * T;
    if (inBeacon) world.survive++;
    if (!world.mb && --world.endlessT <= 0) {
      world.endlessT = Math.max(110, 260 - world.survive / 20);
      const [p, list] = pick(info.endless);
      if (world.enemies.filter(e => !e.dead).length < 18) spawnAt(info.spawns[p], list);
    }
    if (world.survive >= S.surviveTime) { winStage(); return; }
  }
  // 출구에 닿으면 클리어 (조건을 채웠을 때만)
  if (world.exit && exitOpen() && overlap(katsu, world.exit)) { if (world.final) winStage(); else rogueExit(); }   // 탐험 구역 출구: 갈림길 고르기 → 다음 구역
}
function exitOpen() {
  const S = world.stage;
  const alive = world.enemies.filter(e => !e.dead && e.type !== 'goblin');
  switch (S.req) {
    case 'all': return alive.length === 0;
    case 'waves': return world.waveIdx >= world.waves.length && !alive.some(e => e.fromWave);
    case 'target': return !alive.some(e => e.type === S.target);
    default: return true;
  }
}
function goalText() {
  const S = world.stage;
  if (world.mb && !world.mb.dead) return `목표: 미니보스 「${world.mb.mb.def.name}」 쓰러뜨리기`;
  const alive = world.enemies.filter(e => !e.dead && e.type !== 'goblin');
  switch (S.req) {
    case 'all': return alive.length ? `목표: 적 전멸 (${alive.length} 남음)` : '목표: 출구로 가세요 →';
    case 'waves': {
      const left = world.waves.length - world.waveIdx;
      const on = alive.filter(e => e.fromWave).length;
      return (left || on) ? `목표: 몰려오는 적 막기 (남은 무리 ${left} · 적 ${on})` : '목표: 출구로 가세요';
    }
    case 'none': return '목표: 출구까지 가기';
    case 'survive': return `목표: 봉화대 위에서 버티기 ${Math.max(0, Math.ceil((S.surviveTime - world.survive) / 60))}초`;
    case 'target': {
      const n = alive.filter(e => e.type === S.target).length;
      if (S.target === 'boss') return '목표: 가짜 군주 쓰러뜨리기';
      return n ? `목표: ${ENEMY[S.target].name} 처치 (${n} 남음)` : '목표: 출구로 가세요';
    }
  }
  return '';
}
/* ---------- 미니보스: 등장 · 패턴 · 파훼 ----------
   싸움(fight) → 큰 공격 준비(tell, '!' 표시) → 파훼 성공이면 휘청임(groggy) / 실패면 큰 공격 → 다시 싸움 */
const MB_TAKEN = { fight: 0.4, tell: 0.25, groggy: 2 };   // 상태별로 받는 피해 배율
// 미니보스 체력: 라운드가 오를수록 동료가 늘어 화력이 세지므로 그만큼 크게 늘림
function minibossHp(idx) { return Math.round((80 + idx * 28) * (1 + idx * 0.65)); }
function spawnMiniboss() {
  const idx = world.idx, d = ENEMY[MINIBOSS[idx].base];
  let def = MINIBOSS[idx];
  if (!world.heuksu.some(h => h.id === def.who)) def = Object.assign({}, def, { who: 'jin', cmd: MINIBOSS[0].cmd, words: MINIBOSS[0].words, ok: MINIBOSS[0].ok });   // 담당 흑수가 없으면 진이 대신
  const e = createEnemy(def.base, 0, 0);
  e.w = Math.round(d.w * def.k); e.h = Math.round(d.h * def.k);
  // 주인공 앞쪽(맵 안쪽 방향)으로 조금 떨어진, 발 디딜 수 있는 곳에 나타남
  // (맵 맨 위 천장 근처는 화면 위 상태 표시에 가려지므로 피함)
  const dir = cxOf(katsu) > world.map.w * T / 2 ? -1 : 1;
  e.x = clamp(cxOf(katsu) + dir * 70 - e.w / 2, T, world.map.w * T - T - e.w);
  e.y = d.fly ? katsu.y - 30 : katsu.y + katsu.h - e.h;
  for (const off of [70, 100, 50, 130, -70, -100, 160, -130]) {
    const sx = clamp(cxOf(katsu) + dir * off, 2 * T, world.map.w * T - 2 * T);
    const spot = findStand(sx, Math.max(katsu.y - 24, 60), 24);
    if (!spot || spot.y - e.h - (d.fly ? 24 : 0) < 54) continue;
    const nx = spot.x - e.w / 2, ny = spot.y - e.h - (d.fly ? 24 : 0);
    if (!bodyFree(nx, ny, e.w, e.h)) continue;
    e.x = nx; e.y = ny; break;
  }
  e.hp = e.maxHp = minibossHp(idx);                                       // 라운드(=동료 수)가 높을수록 튼튼함
  e.stats = Object.assign({}, d, { speed: d.speed * (0.85 + idx * 0.02), dmg: d.dmg + 1 + (idx >= 6 ? 1 : 0) });
  e.tempo = 1 + idx * 0.03;
  e.tagsNow = [...new Set(d.tags.concat(['elite']))];
  e.mb = { def, state: 'fight', t: 240, fightLen: Math.round(60 * (8 - idx * 0.15)), tellLen: Math.round(60 * (5.5 - idx * 0.15)), tellMax: 1 };
  e.spawnT = 50; e.aggro = true;
  placeSafely(e);
  world.enemies.push(e);
  world.mb = e;
  world.shake = 6; sfx.boom();
  banner(`미니보스 「${def.name}」 등장!`);
  chatLog('안내', `미니보스 「${def.name}」! 큰 공격을 준비할 때 '!'가 뜨면 ${heuksuName(def.who)}에게 "${def.cmd}" 라고 명령해 파훼하세요.`, '#ffb04a');
}
// 매 프레임 패턴 진행. 기를 모으는 중(tell)이면 true를 돌려 다른 행동을 멈춤
function updateMiniboss(e) {
  const M = e.mb;
  if (M.state === 'fight') {
    const key = world.heuksu.find(h => h.id === M.def.who);
    if (--M.t <= 0 && key && key.down > 0) M.t = 30;          // 파훼 담당 흑수가 쓰러져 있으면 큰 공격을 미룸 (일어날 때까지)
    if (M.t <= 0) {
      M.state = 'tell'; M.t = M.tellLen; M.tellMax = M.tellLen;
      banner(`${M.def.name}: ${M.def.tell}`); world.banner.t = 100;   // '!' 말풍선을 오래 가리지 않게 짧게
      chatLog('미니보스', `${M.def.tell} → ${heuksuName(M.def.who)}에게 "${M.def.cmd}" (${Math.ceil(M.tellLen / 60)}초 안에!)`, '#ffb04a');
      sfx.order();
    }
    return false;
  }
  if (M.state === 'tell') {
    if (tick % 4 === 0) world.parts.push({ x: cxOf(e) + rand(-e.w / 2, e.w / 2), y: e.y + e.h, vx: 0, vy: -rand(0.4, 1), life: 20, max: 20, color: '#ff7a5a', size: 1, grav: 0 });
    if (--M.t <= 0) minibossFail(e);
    return M.state === 'tell';
  }
  if (M.state === 'groggy' && --M.t <= 0) { M.state = 'fight'; M.t = M.fightLen; }
  return false;
}
// 파훼 성공: 정해진 흑수가 미니보스 곁으로 뛰어들어 일격 → 5초 동안 휘청임 (받는 피해 1.5배)
function counterMiniboss(h) {
  const e = world.mb, M = e.mb;
  shadowStep(h, cxOf(e) - (e.face || 1) * (e.w / 2 + 6), e.y + e.h);
  h.face = Math.sign(cxOf(e) - cxOf(h)) || 1;
  M.state = 'groggy'; M.t = 300; e.stunT = 300; e.wind = 0;
  hurtEnemy(e, Math.max(2, Math.round(e.maxHp * 0.06)), h.face, true, h, 0.5);  // 휘청임 2배가 붙어 최대 체력의 약 12%
  burst(cxOf(e), cyOf(e), HEUKSU[h.id].accent, 22, 2.4);
  world.shake = 5; sfx.solve();
  banner(`파훼 성공! ${M.def.name}이(가) 휘청인다!`);
  sayLog(h, M.def.ok);
}
// 파훼 실패: 미니보스마다 정해진 큰 공격이 터짐
function minibossFail(e) {
  const M = e.mb, def = M.def, idx = world.idx;
  M.state = 'fight'; M.t = M.fightLen;
  banner(`파훼 실패! ${def.failText}`);
  chatLog('미니보스', def.failText, '#ff9a8a');
  const cx = cxOf(e), cy = cyOf(e);
  switch (def.fail) {
    case 'slam': {        // 주변 강타: 가까운 주인공과 흑수가 큰 피해
      world.shake = 9; sfx.boom();
      for (let a = 0; a < 24; a++) world.parts.push({ x: cx, y: cy, vx: Math.cos(a / 24 * Math.PI * 2) * 3, vy: Math.sin(a / 24 * Math.PI * 2) * 1.6, life: 22, max: 22, color: '#ff7a5a', size: 2, grav: 0 });
      if (Math.hypot(cxOf(katsu) - cx, cyOf(katsu) - cy) < 100) hurtKatsu(1 + (idx >= 6 ? 1 : 0), Math.sign(cxOf(katsu) - cx) || 1);
      for (const h of world.heuksu) if (h.down <= 0 && Math.hypot(cxOf(h) - cx, cyOf(h) - cy) < 100) hurtHeuksu(h, 3 + Math.round(idx * 0.6), Math.sign(cxOf(h) - cx) || 1);
      break;
    }
    case 'heal': {        // 체력 회복
      const n = Math.round(e.maxHp * 0.2);
      e.hp = Math.min(e.maxHp, e.hp + n);
      popText(cx, e.y - 8, '+' + n, '#7dffa0', 8); burst(cx, cy, '#7dffa0', 16, 1.6); sfx.pick();
      break;
    }
    case 'summon':        // 부하 소환
      spawnAt([Math.floor(cx / T), Math.floor((e.y + e.h) / T) - 1], def.adds || ['thief', 'thief']);
      sfx.boom();
      break;
    case 'volley': {      // 화살(창) 세례: 주인공 쪽으로 여러 발
      const kx = cxOf(katsu) - cx, ky = cyOf(katsu) - (e.y + 4), kd = Math.hypot(kx, ky) || 1;
      for (let i = -3; i <= 3; i++) {
        const a = Math.atan2(ky, kx) + i * 0.13;
        world.projs.push({ kind: 'arrow', team: 'enemy', x: cx, y: e.y + 4, w: 6, h: 2, vx: Math.cos(a) * 3.4, vy: Math.sin(a) * 3.4, dmg: 1, life: 160 });
      }
      sfx.shoot ? sfx.shoot() : sfx.boom();
      void kd;
      break;
    }
  }
}
function winStage() {
  if (world.won) return;
  // 1~12라운드: 클리어 조건을 채우면 마지막으로 미니보스가 나타남 (쓰러뜨려야 진짜 클리어)
  if (world.kind === 'stage' && world.final && MINIBOSS[world.idx] && !world.mbDone) {
    if (!world.mb) spawnMiniboss();
    return;
  }
  world.won = 120;
  world.enemies.forEach(e => { if (!e.dead) { e.dead = true; burst(cxOf(e), cyOf(e), ENEMY[e.type].color, 8, 1.6); } });
  world.projs = [];
  banner('라운드 클리어!');
  sfx.clear();
}

// 라운드를 깨고 결과 정리: 보상, 새 흑수, 칭호 상승
function finishStage() {
  const idx = world.idx;
  for (const p of world.pickups) collectPickup(p, katsu);         // 미처 못 주운 보상도 모두 챙김
  world.pickups = [];
  rogueFinish();                                                  // 축복 · 갈림길은 라운드가 끝나면 사라짐
  const reward = { hwan: 5 + idx, gold: 40 + idx * 10, cmds: save.roundCmd || 0, recruit: null, rankUp: false, mvp: null };
  save.hwan += reward.hwan;
  if (hasItem('pouch')) reward.gold += 20;                 // 돈주머니
  save.gold = (save.gold || 0) + reward.gold;
  save.roundCmd = 0;                                       // 다음 라운드 명령 횟수는 0부터
  save.time += world.time;
  // MVP: 가장 많이 처치한 흑수
  let best = 0;
  for (const h of world.heuksu) if ((world.killsBy[h.id] || 0) > best) { best = world.killsBy[h.id]; reward.mvp = h.id; }
  addAffinity(4, 'clear');
  if (reward.mvp === 'jin') addAffinity(3, 'mvp');
  // 새 흑수 합류 (라운드 1~11을 깰 때마다 한 명)
  const nextRecruit = RECRUIT_ORDER[save.team.length];
  if (nextRecruit && idx < 11) {
    save.team.push(nextRecruit);
    save.lv[nextRecruit] = { hp: 0, atk: 0, spd: 0 };
    reward.recruit = nextRecruit;
  }
  if ([2, 5, 8].includes(idx)) { save.rank = Math.min(3, save.rank + 1); reward.rankUp = true; }
  save.stage = idx + 1;
  save.area = 0;
  result = reward;
  if (idx === STAGES.length - 1) { save.rank = 4; save.wins++; writeSave(); state = 'ending'; screenT = 0; return; }
  save.inHub = true;
  writeSave();
  state = 'result'; screenT = 0;
}

function startStage(idx, area = 0) {
  closeChat();
  save.inHub = false;
  save.area = area;
  stageSave = JSON.stringify(save);
  buildStage(idx, area);
  state = 'play';
  screenT = 0;
  rogueStageStart(idx, area);                                 // 라운드 시작 갈림길 (rogue.js)
  if (idx === 0 && area === 0) {
    chatLog('흑수 - 진', '...가자, {이름}.', HEUKSU.jin.accent);
    chatLog('안내', '엔터를 누르면 채팅창이 열려요. 흑수에게 말로 명령하세요. 명령 횟수에는 제한이 없어요.', '#9ad8ff');
    chatLog('안내', '싸우라는 명령을 받지 않은 흑수는 소극적으로 싸워요 (약하게, 드물게).', '#9ad8ff');
  }
}

/* ---------- 20. 휴식처 (상점) ---------- */
// 휴식처: 상인, 흑수들이 서 있는 자리, 다음 라운드로 가는 문
function buildHub() {
  // 넓어진 휴식처: 왼쪽 잡화점, 가운데 흑수환 시술소, 모닥불, 매화나무, 오른쪽 끝 출발 문
  const map = makeMap(100, 24);
  map.border();
  map.fill(0, 20, 100, 4);
  map.plat(62, 15, 10); map.plat(80, 15, 10);
  world = {
    kind: 'hub', map, theme: THEMES.slum, enemies: [], heuksu: [], projs: [], parts: [], texts: [], pickups: [], chests: [], clones: [],
    zones: [], time: 0, cam: { x: 0, y: 0 }, shake: 0, banner: null, dying: 0, won: 0, petCount: 0, mb: null, mbDone: false,
    deco: makeDeco('slum', 100 * T, 77), fire: { x: 56 * T, y: 20 * T },
    merchant: { x: 11 * T, y: 20 * T - 12, w: 12, h: 12 },
    healer: { x: 33 * T, y: 20 * T - 12, w: 12, h: 12 },
    door: { x: 94 * T, y: 20 * T - 24, w: 14, h: 24 },
  };
  world.mini = null;
  world.nav = buildNav(map);
  katsu = createKatsu(50 * T, 20 * T - 12);
  // 진은 주인공을 따라다니고, 다른 흑수는 정해진 자리에 가만히 서 있음
  const spots = [[21, 19], [25, 19], [44, 19], [62, 19], [66, 19], [74, 19], [86, 19], [63, 14], [68, 14], [82, 14], [87, 14]];
  let si = 0;
  save.team.forEach(id => {
    let x, y;
    if (id === 'jin') { x = katsu.x - 14; y = katsu.y; }
    else { const s = spots[si++ % spots.length]; x = s[0] * T; y = (s[1] + 1) * T - 12; }
    const h = createHeuksu(id, x, y);
    h.face = id === 'jin' ? 1 : (x < 56 * T ? 1 : -1);
    world.heuksu.push(h);
  });
  state = 'hub'; screenT = 0; menu = null;
}
function hubNear() {
  const K = katsu;
  if (Math.abs(cxOf(K) - cxOf(world.merchant)) < 22) return 'merchant';
  if (Math.abs(cxOf(K) - cxOf(world.healer)) < 22) return 'healer';
  if (Math.abs(cxOf(K) - cxOf(world.door)) < 14) return 'door';
  const jin = world.heuksu.find(h => h.id === 'jin');
  if (jin && Math.hypot(cxOf(K) - cxOf(jin), cyOf(K) - cyOf(jin)) < 22) return 'jin';
  return null;
}
function hubInteract(near) {
  if (near === 'merchant') openShopMenu();
  else if (near === 'healer') openTrainMenu();
  else if (near === 'jin') openJinView();
  else if (near === 'door') startIntro();
}
// 은은하게 빛나는 둥근 빛 (홍등, 모닥불)
function glow(x, y, r, color, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color.replace('A', a)); g.addColorStop(1, color.replace('A', 0));
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
// 가게 사람 (흑수와 같은 정사각형 몸, 사람이라 삿갓 대신 두건)
function drawNPC(x, y, body, cap, extra) {
  vRound(body, x, y, 12, 12, 1.8);
  vRound('rgba(0,0,0,0.25)', x, y, 1.8, 12, 1.2);
  vRound(cap, x - 1, y - 2, 14, 4, 1.5);
  const blink = (tick % 190) < 6;
  for (const s2 of [-1, 1]) vPath('#2a2232', () => ctx.ellipse(x + 6 + s2 * 2, y + 5, 0.6, blink ? 0.2 : 0.85, 0, 0, Math.PI * 2));
  extra(x, y);
}
function drawHubProps() {
  const G = 20 * T;                                       // 땅 높이 (픽셀)
  const flick = k => 0.55 + Math.sin(tick * 0.13 + k * 1.7) * 0.12;
  // ----- 홍등 줄: 기둥 사이에 늘어진 줄과 빛나는 등 -----
  const poles = [3, 21, 29, 47, 63, 77, 91];
  poles.forEach(p => { vRound('#3a2a20', p * T, G - 92, 3, 92, 1); vRound('#5a4030', p * T - 2, G - 94, 7, 3, 1); });
  for (let i = 0; i + 1 < poles.length; i++) {
    const x0 = poles[i] * T + 1.5, x1 = poles[i + 1] * T + 1.5, y0 = G - 88, sag = 14;
    vCurve('#2a2028', 0.6, x0, y0, (x0 + x1) / 2, y0 + sag * 2, x1, y0);
    for (let k = 1; k < 4; k++) {
      const t = k / 4, lx = x0 + (x1 - x0) * t, ly = y0 + sag * 4 * t * (1 - t) + 3 + Math.sin(tick * 0.05 + k + i) * 0.6;
      glow(lx, ly + 3, 16, 'rgba(255,120,70,A)', flick(i * 3 + k) * 0.35);
      vLine('#2a2028', 0.4, [lx, ly - 3, lx, ly]);
      vPath('#c8402e', () => ctx.ellipse(lx, ly + 3, 3.2, 4, 0, 0, Math.PI * 2));
      vRound('#3a2a20', lx - 2, ly - 1, 4, 1.2, 0.4); vRound('#3a2a20', lx - 2, ly + 6, 4, 1.2, 0.4);
      vPath('rgba(255,220,150,0.5)', () => ctx.ellipse(lx - 0.8, ly + 2, 1, 2.4, 0, 0, Math.PI * 2));
    }
  }
  // ----- 잡화점: 줄무늬 차양, 항아리·옷감·상자, 간판 -----
  const m = world.merchant, mx = m.x - 28;
  vRound('#4a3424', mx, G - 14, 68, 14, 1.5); vLine('#7a5a3a', 0.8, [mx, G - 13.5, mx + 68, G - 13.5]);
  for (let i = 0; i < 8; i++) vPath(i % 2 ? '#e8d8b0' : '#a8402e', () => { ctx.moveTo(mx - 4 + i * 9.5, G - 52); ctx.lineTo(mx + 5.5 + i * 9.5, G - 52); ctx.lineTo(mx + 5.5 + i * 9.5, G - 44); ctx.quadraticCurveTo(mx + 0.75 + i * 9.5, G - 41, mx - 4 + i * 9.5, G - 44); ctx.closePath(); });
  vRound('#3a2a20', mx - 3, G - 46, 2.5, 46, 1); vRound('#3a2a20', mx + 69, G - 46, 2.5, 46, 1);
  [['#6a5a8a', 6], ['#4a7a6a', 12], ['#8a5a3a', 52], ['#7a6a4a', 58]].forEach(([c, ox]) => { vPath(c, () => ctx.ellipse(mx + ox, G - 18, 3.4, 4.4, 0, 0, Math.PI * 2)); vRound('#2a2028', mx + ox - 1.5, G - 23.5, 3, 1.5, 0.5); });
  vRound('#a8402e', mx + 40, G - 22, 9, 4, 2); vRound('#3e6a8a', mx + 40, G - 26, 9, 4, 2); vRound('#c8a050', mx + 22, G - 21, 8, 7, 1);
  vRound('#d8c9a8', mx + 26, G - 64, 16, 10, 1.5); text('잡화', mx + 34, G - 63, 7, '#5a3a20', 'center', false);
  drawNPC(m.x, m.y, '#3e4a5e', '#6a4a30', (x, y) => { vRound('#e8e0d0', x + 4, y + 8, 6, 1.4, 0.6); });   // 떠돌이 상인 (수염)
  // ----- 흑수환 시술소: 약재 서랍장, 매달린 약초 다발, 보랏빛 환약 단지, 간판 -----
  const hz = world.healer, hx = hz.x - 26;
  vRound('#3a2c22', hx, G - 40, 22, 40, 1.5);
  for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) { vRound('#5a4232', hx + 2 + c * 6.6, G - 37 + r * 7.4, 5.6, 6.2, 0.6); vCircle('#c9a54a', hx + 4.8 + c * 6.6, G - 34 + r * 7.4, 0.5); }
  vRound('#4a3424', hx + 26, G - 12, 34, 12, 1.5);
  for (let k = 0; k < 4; k++) { const bx = hx + 30 + k * 8; vLine('#3a2a20', 0.4, [bx, G - 46, bx, G - 40]); vPath(['#5f7a3a', '#7a8a4a', '#8a6a3a', '#5a7a5a'][k], () => { ctx.moveTo(bx - 2.5, G - 40); ctx.lineTo(bx + 2.5, G - 40); ctx.lineTo(bx, G - 31); ctx.closePath(); }); }
  glow(hx + 50, G - 18, 10, 'rgba(180,120,255,A)', flick(9) * 0.5);
  vPath('#6a5a7a', () => ctx.ellipse(hx + 50, G - 16, 4.6, 4, 0, 0, Math.PI * 2)); for (const d of [-1.6, 0.4, 2]) vCircle('#c89aff', hx + 50 + d, G - 20, 1.1);
  vRound('#d8c9a8', hx + 30, G - 62, 26, 10, 1.5); text('흑수환 시술', hx + 43, G - 61, 7, '#5a3a20', 'center', false);
  drawNPC(hz.x, hz.y, '#4a5a4a', '#2e3a2e', (x, y) => {   // 시술사 (안경, 흰 수염)
    ctx.beginPath(); ctx.arc(x + 4, y + 5, 1.6, 0, Math.PI * 2); ctx.arc(x + 8, y + 5, 1.6, 0, Math.PI * 2); ctx.strokeStyle = '#c9a54a'; ctx.lineWidth = 0.4; ctx.stroke();
    vPath('#e8e4dc', () => { ctx.moveTo(x + 3, y + 8); ctx.lineTo(x + 9, y + 8); ctx.lineTo(x + 6, y + 13); ctx.closePath(); });
  });
  // ----- 모닥불과 통나무 의자 -----
  const f = world.fire;
  glow(f.x, f.y - 8, 34, 'rgba(255,150,60,A)', flick(2) * 0.45);
  vRound('#5a3a2a', f.x - 22, f.y - 4, 10, 4, 2); vRound('#5a3a2a', f.x + 12, f.y - 4, 10, 4, 2);
  vLine('#4a2e20', 1.6, [f.x - 6, f.y - 1, f.x + 6, f.y - 3]); vLine('#4a2e20', 1.6, [f.x - 6, f.y - 3, f.x + 6, f.y - 1]);
  const fl = Math.sin(tick * 0.3);
  vPath(tick % 8 < 4 ? '#ff7a3a' : '#ff9a40', () => { ctx.moveTo(f.x - 5, f.y - 3); ctx.quadraticCurveTo(f.x - 4, f.y - 12, f.x + fl, f.y - 15); ctx.quadraticCurveTo(f.x + 4, f.y - 10, f.x + 5, f.y - 3); ctx.closePath(); });
  vPath('#ffe066', () => { ctx.moveTo(f.x - 2.4, f.y - 3); ctx.quadraticCurveTo(f.x - 1, f.y - 9, f.x + fl * 0.5, f.y - 10); ctx.quadraticCurveTo(f.x + 2, f.y - 7, f.x + 2.4, f.y - 3); ctx.closePath(); });
  // ----- 매화나무와 흩날리는 꽃잎 -----
  const tx = 74 * T;
  vCurve('#4a3226', 3, tx, G, tx - 4, G - 20, tx + 2, G - 38); vCurve('#4a3226', 1.6, tx, G - 26, tx + 12, G - 34, tx + 18, G - 42); vCurve('#4a3226', 1.4, tx - 2, G - 22, tx - 12, G - 30, tx - 16, G - 38);
  [[tx + 2, G - 42, 9], [tx + 16, G - 44, 7], [tx - 14, G - 40, 7], [tx + 8, G - 50, 6], [tx - 6, G - 48, 6]].forEach(([bx, by, r]) => { vCircle('rgba(232,150,170,0.85)', bx, by, r); vCircle('rgba(250,200,210,0.6)', bx - 1.5, by - 1.5, r * 0.55); });
  for (let k = 0; k < 8; k++) {
    const ph = (tick * 0.004 + k / 8) % 1;
    const px0 = tx - 14 + ((k * 37) % 34) + Math.sin(tick * 0.03 + k) * 6 - ph * 16, py0 = G - 46 + ph * 46;
    ctx.globalAlpha = Math.sin(ph * Math.PI); vPath('#f0b8c4', () => ctx.ellipse(px0, py0, 1.1, 0.6, ph * 6, 0, Math.PI * 2)); ctx.globalAlpha = 1;
  }
  // ----- 석등 -----
  for (const sx of [41 * T, 70 * T]) { vRound('#6a6670', sx - 3, G - 14, 6, 14, 1); vRound('#7a7680', sx - 5, G - 18, 10, 4, 1); vRound('#5a5660', sx - 4, G - 22, 8, 4, 2); glow(sx, G - 15, 8, 'rgba(255,200,120,A)', flick(5) * 0.5); vRound('#ffd27a', sx - 1.5, G - 16, 3, 3, 0.5); }
  // ----- 출발 문: 기와지붕을 얹은 문 -----
  const d = world.door;
  vRound('#3a2a22', d.x - 4, d.y - 2, d.w + 8, d.h + 2, 1);
  vRound('#ffd27a', d.x, d.y, d.w, d.h, 1); vRound('#fff0c0', d.x + 2, d.y + 2, d.w - 4, d.h - 2, 1);
  vPath('#2e2a36', () => { ctx.moveTo(d.x - 9, d.y - 2); ctx.quadraticCurveTo(d.x + d.w / 2, d.y - 10, d.x + d.w + 9, d.y - 2); ctx.lineTo(d.x + d.w + 6, d.y - 6); ctx.quadraticCurveTo(d.x + d.w / 2, d.y - 13, d.x - 6, d.y - 6); ctx.closePath(); });
  vRound('#d8c9a8', d.x - 2, d.y - 22, d.w + 4, 8, 1); text('출발', d.x + d.w / 2, d.y - 21.5, 6.5, '#5a3a20', 'center', false);
}
function drawHubHUD() {
  text('휴식처', 5, 3, 9, '#ffe8a0');
  drawCurrency(5, 15);
  text(`다음: ROUND ${save.stage + 1}/13 · ${STAGES[save.stage].name}`, W - 5, 3, 7, '#e8e0f0', 'right');
  text(`${RANKS[save.rank].title} · 흑수 ${save.team.length}명 · 유물 ${(save.relics || []).length}개`, W - 5, 13, 6.5, '#c8bcd8', 'right');
  if (menu || world.jinView || world.popup) return;
  const near = hubNear();
  const label = near === 'merchant' ? 'E: 잡화점 (물건 사기 · 유물 보관함)' : near === 'healer' ? 'E: 흑수환 시술소 (시술 · 비전 수련)' : near === 'jin' ? `E: ${jo(heuksuName('jin'), '과', '와')} 교류하기` : near === 'door' ? `E: ROUND ${save.stage + 1}로 출발` : null;
  if (label && tick % 50 < 40) text(label, W / 2, 150, 8, '#ffe8a0', 'center');
  else if (!label) text('← → 이동 · 잡화점, 시술소, 진, 출발 문 앞에서 E 키 (휴대폰은 화면 터치)', W / 2, 150, 6.5, '#a89cb8', 'center');
}

function updateHub() {
  world.time++;
  if (world.popup) {
    world.popup.t++;
    if (world.popup.t > 20 && (input.pressed('ok') || input.pressed('interact') || input.pressed('back'))) world.popup = null;
    return;
  }
  if (menu) { updateMenu(); return; }
  if (world.jinView) { updateJinView(); return; }
  if (input.pressed('back')) { openGameMenu(); return; }                  // Esc: 메뉴 창
  updateKatsu();
  const K = katsu;
  for (const h of world.heuksu) {
    if (h.say && --h.say.t <= 0) h.say = null;
    if (h.id === 'jin') {
      const slot = { x: cxOf(K) - K.face * 16, y: K.y + K.h };
      moveTo(h, slot.x, slot.y, 6);
      if (Math.abs(h.vx) < 0.2) h.face = Math.sign(cxOf(K) - cxOf(h)) || h.face;
      h.vy = Math.min(h.vy + GRAVITY, 6);
      moveBody(h, h.dropT > 0);
      if (h.dropT > 0) h.dropT--;
    } else {
      h.vy = Math.min(h.vy + GRAVITY, 6);
      moveBody(h, false);
    }
  }
  updateParticles();
  // 모닥불 불티
  if (tick % 5 === 0) world.parts.push({ x: world.fire.x + rand(-3, 3), y: world.fire.y - 6, vx: rand(-0.2, 0.2), vy: rand(-0.8, -0.4), life: 30, max: 30, color: pick(['#ffb04a', '#ff6a3a', '#ffe066']), size: 1, grav: 0 });
  // 상호작용
  const near = hubNear();
  if (near && input.pressed('interact')) hubInteract(near);
  world.cam.x = clamp(cxOf(K) - W / 2, 0, world.map.w * T - W);
  world.cam.y = clamp(cyOf(K) - H / 2, 0, world.map.h * T - H);
}

/* ---------- 21. 메뉴 (상점, 진과 교류) ---------- */
// 메뉴 하나 = 제목 + 항목 목록. 항목을 고르면 act() 실행
function openMenu(m) { m.sel = 0; m.parent = menu; menu = m; sfx.tick(); }
function closeMenu() { menu = menu ? menu.parent : null; }
function updateMenu() {
  const m = menu;
  const n = m.items.length;
  if (input.pressed('up')) { m.sel = (m.sel + n - 1) % n; sfx.tick(); }
  if (input.pressed('down')) { m.sel = (m.sel + 1) % n; sfx.tick(); }
  if (input.pressed('back')) { closeMenu(); return; }
  if (input.pressed('ok') || input.pressed('interact')) {
    const it = m.items[m.sel];
    if (it && !it.disabled) it.act();
  }
}
function toast(msg, color = '#ffe066') { if (menu) menu.toast = { msg, color, t: 150 }; else chatLog('안내', msg, color); }

function openShopMenu() {
  openMenu({
    title: '떠돌이 상인의 잡화점', sub: '"골드만 있으면 뭐든 팔지. 흑수환 시술은 옆집 시술소에서 받게."',
    items: [
      { label: '물건 사기', sub: '흑수 무기 · 방어구 · 수련 · 장신구 · 선물', act: openBuyMenu },
      { label: '유물 보관함', sub: `찾은 유물 ${(save.relics || []).length} / ${RELICS.length}`, act: openRelicBox },
      { label: '나가기', act: closeMenu },
    ],
  });
}
function openRelicBox() {
  const list = RELICS.map(R => hasRelic(R.id)
    ? { label: R.name, sub: R.desc, icon: 'relic:' + R.id, act: () => { world.popup = { title: '유물', icon: 'relic:' + R.id, name: R.name, desc: R.desc, t: 0 }; } }
    : { label: '??? (아직 찾지 못함)', sub: '보물 상자에서 찾을 수 있어요', disabled: true, act: () => {} });
  openMenu({ title: '유물 보관함', sub: '보물 상자에서 얻는 고유 능력. 가지고만 있어도 효과가 있어요', items: list.concat([{ label: '닫기', act: closeMenu }]) });
}
function trainCost(lv) { return 3 + lv * 3; }
function openTrainMenu() {
  openMenu({
    title: '흑수환 시술소', sub: '"자주, 오래 시술받을수록 강해지지." 시술할 흑수를 고르세요',
    items: save.team.map(id => ({
      label: `${heuksuName(id)}  Lv${heuksuLevel(id)}`, sub: `경험치 ${(save.xp || {})[id] || 0} · 시술 체력${save.lv[id].hp}·공격${save.lv[id].atk}·속도${save.lv[id].spd} · 비전 ${skillLv(id)}`,
      color: HEUKSU[id].accent, act: () => openTrainOne(id),
    })).concat([{ label: '돌아가기', act: closeMenu }]),
  });
}
function openTrainOne(id) {
  const make = () => ['hp', 'atk', 'spd'].map(k => {
    const lv = save.lv[id][k], cost = trainCost(lv);
    const names = { hp: '체력 (+4)', atk: '공격력 (+25%)', spd: '이동 속도 (+8%)' };
    return {
      label: `${names[k]}  Lv${lv}${lv >= 5 ? ' (최대)' : ''}`, sub: lv >= 5 ? '더 올릴 수 없어요' : `흑수환 ${cost}개`, disabled: lv >= 5,
      act: () => {
        if (save.hwan < cost) { toast('흑수환이 모자라요.', '#ff9a9a'); return; }
        save.hwan -= cost; save.lv[id][k]++; sfx.pick();
        toast(`${heuksuName(id)}의 ${names[k].split(' ')[0]}이(가) 올랐어요!`);
        menu.items = all();
        writeSave();
      },
    };
  });
  // 비전 수련: 고유 기술을 강화 (최대 3단계)
  const skillItem = () => {
    const lv = skillLv(id), cost = 8 + lv * 6;
    return {
      label: `비전 수련 (기술 대기시간 -18%, 공격 +6%)  단계 ${lv}${lv >= 3 ? ' (최대)' : ''}`, icon: 'book', sub: lv >= 3 ? '더 수련할 수 없어요' : `흑수환 ${cost}개`, disabled: lv >= 3,
      act: () => {
        if (save.hwan < cost) { toast('흑수환이 모자라요.', '#ff9a9a'); return; }
        save.hwan -= cost; if (!save.skill) save.skill = {}; save.skill[id] = lv + 1; sfx.pick();
        toast(`${heuksuName(id)}의 비전 수련 ${lv + 1}단계!`);
        menu.items = all();
        writeSave();
      },
    };
  };
  const all = () => make().concat([skillItem(), { label: '돌아가기', act: closeMenu }]);
  openMenu({ title: `${heuksuName(id)}  Lv${heuksuLevel(id)}`, sub: HEUKSU[id].skill, items: all() });
}
// 물건 사기: 종류별로 나눠 보여 줌
const SHOP_CATS = [
  { kind: 'weapon', name: '흑수 무기',      sub: '흑수마다 무기 1개씩 장착 (같은 흑수에게 같은 물건은 안 돼요)' },
  { kind: 'armor',  name: '흑수 방어구',    sub: '흑수마다 방어구 1개씩 장착' },
  { kind: 'train',  name: '흑수 수련·보약', sub: '수련서 · 흑수 보약 · 흑수환 꾸러미' },
  { kind: 'katsu',  name: '{이름}의 장신구·보약', sub: '{이름}에게 붙는 효과 (장신구는 하나씩, 보약은 3번까지)' },
  { kind: 'gift',   name: '진에게 줄 선물', sub: '진의 호감도가 올라요' },
];
const catOf = i => ['xp', 'htonic', 'hwan'].includes(i.kind) ? 'train' : i.kind === 'tonic' ? 'katsu' : i.kind;
// 장비 칸: 무기는 equip, 방어구는 armor
const slotOf = i => i.kind === 'armor' ? (save.armor || (save.armor = {})) : save.equip;
function openBuyMenu() {
  save.team.forEach(gearOf);                         // 예전 저장 정리
  openMenu({
    title: '물건 사기', sub: `골드 ${save.gold || 0} · 무엇을 살까요?`,
    items: SHOP_CATS.map(c => ({ label: c.name, sub: c.sub, act: () => openShopCat(c) })).concat([{ label: '돌아가기', act: closeMenu }]),
  });
}
function openShopCat(cat) {
  // 다 팔린 물건: 주인공 장신구(이미 있음), 보약 3번, 모든 흑수가 이미 장착한 장비
  const soldOut = i => (i.kind === 'katsu' && hasItem(i.id)) || (i.kind === 'tonic' && (save.tonic || 0) >= 3)
    || ((i.kind === 'weapon' || i.kind === 'armor') && save.team.every(h => slotOf(i)[h] === i.id))
    || (i.kind === 'htonic' && save.team.every(h => ((save.htonic || {})[h] || 0) >= 3));
  const make = () => SHOP_ITEMS.filter(i => catOf(i) === cat.kind && !soldOut(i)).map(i => {
    const gear = i.kind === 'weapon' || i.kind === 'armor';
    const owners = gear ? save.team.filter(h => slotOf(i)[h] === i.id).length : 0;
    return {
      icon: i.kind === 'gift' ? null : i.id === 'hwanpack' ? 'hwan' : i.id,
      label: `${i.name}  (골드 ${shopPrice(i.price)})`,
      sub: i.desc + (gear && owners ? ` · 장착 ${owners}/${save.team.length}` : '') + (i.kind === 'gift' && save.gifts[i.id] ? ` · 가진 개수 ${save.gifts[i.id]}` : ''),
      act: () => {
        if ((save.gold || 0) < shopPrice(i.price)) { toast('골드가 모자라요.', '#ff9a9a'); return; }
        if (gear || i.kind === 'xp' || i.kind === 'htonic') { openEquipMenu(i); return; }
        save.gold -= shopPrice(i.price); sfx.coin();
        if (i.kind === 'katsu') { save.items.push(i.id); toast(`${i.name}을(를) 샀어요.`); }
        if (i.kind === 'gift') { save.gifts[i.id] = (save.gifts[i.id] || 0) + 1; toast(`${i.name}을(를) 샀어요. 진에게 줄 수 있어요.`); }
        if (i.kind === 'tonic') { save.tonic = (save.tonic || 0) + 1; toast(`보약을 마셨어요. 최대 체력 +2 (${save.tonic}/3)`); }
        if (i.kind === 'hwan') { save.hwan += 3; toast('흑수환 3개를 샀어요.'); }
        m.refresh();
        writeSave();
      },
    };
  });
  const build = () => { const it = make(); return (it.length ? it : [{ label: '다 팔렸어요', disabled: true, act: () => {} }]).concat([{ label: '돌아가기', act: closeMenu }]); };
  const m = { title: fmt(cat.name), sub: fmt(cat.sub), items: build() };
  m.refresh = () => { m.items = build(); m.sel = Math.min(m.sel, m.items.length - 1); };   // 산 뒤 목록 새로 고침
  openMenu(m);
}
// 흑수를 골라 장착하거나(무기·방어구), 수련서·흑수 보약을 씀
function openEquipMenu(item) {
  const gear = item.kind === 'weapon' || item.kind === 'armor';
  const slotName = item.kind === 'armor' ? '방어구' : '무기';
  const lines = id => {
    if (item.kind === 'xp') return `Lv${heuksuLevel(id)} · 경험치 ${(save.xp || {})[id] || 0}`;
    if (item.kind === 'htonic') return `흑수 보약 ${((save.htonic || {})[id] || 0)}/3`;
    const cur = itemById(slotOf(item)[id]);
    return cur ? `지금 ${slotName}: ${cur.name} (${cur.desc})` : `${slotName} 없음`;
  };
  openMenu({
    title: `${item.name}  (골드 ${shopPrice(item.price)})`, sub: gear ? `누구에게 장착할까요? 원래 ${slotName}는 버려져요` : '누구에게 쓸까요?',
    items: save.team.map(id => ({
      label: heuksuName(id), sub: lines(id), color: HEUKSU[id].accent,
      disabled: (gear && slotOf(item)[id] === item.id) || (item.kind === 'htonic' && ((save.htonic || {})[id] || 0) >= 3),
      act: () => {
        if (gear && slotOf(item)[id] === item.id) { toast('이미 같은 물건을 장착하고 있어요.', '#ff9a9a'); return; }   // 같은 흑수 중복 장착 막기
        if (item.kind === 'htonic' && ((save.htonic || {})[id] || 0) >= 3) { toast('이 흑수는 보약을 이미 3번 먹었어요.', '#ff9a9a'); return; }
        if ((save.gold || 0) < shopPrice(item.price)) { toast('골드가 모자라요.', '#ff9a9a'); return; }
        save.gold -= shopPrice(item.price); sfx.coin();
        if (gear) { slotOf(item)[id] = item.id; toast(`${heuksuName(id)}에게 ${item.name}을(를) 장착했어요.`); }
        if (item.kind === 'xp') { const h = world.heuksu.find(q => q.id === id) || { id, x: 0, y: 0, w: 0, h: 0 }; gainXp(h, 8); toast(`${heuksuName(id)}의 경험치 +8 (Lv${heuksuLevel(id)})`); }
        if (item.kind === 'htonic') { if (!save.htonic) save.htonic = {}; save.htonic[id] = (save.htonic[id] || 0) + 1; toast(`${heuksuName(id)}의 최대 체력 +3 (${save.htonic[id]}/3)`); }
        // 휴식처의 흑수 능력치도 바로 새로 계산
        world.heuksu.forEach(h => { if (h.id === id) { h.st = heuksuStats(id); h.maxHp = h.st.maxHp; h.hp = h.maxHp; } });
        writeSave();
        const t = menu.toast; closeMenu();                       // 물건 목록으로 돌아가서 새로 고침
        if (menu) { if (menu.refresh) menu.refresh(); menu.toast = t; }
      },
    })).concat([{ label: '돌아가기', act: closeMenu }]),
  });
}

/* ---------- 진과 교류: 진의 얼굴을 크게 보며 직접 누르기 ----------
   누른 부위(삿갓, 뿔, 볼, 눈, 수염, 여의주, 목도리, 꼬리)에 따라 반응과 표정이 달라짐 */
const JIN_PARTS = {
  head:    { name: '머리 (삿갓)', verb: '쓰다듬기', expr: 'happy',     lines: ['...계속해도 된다.', '...삿갓 비뚤어진다.', '흥. ...손이 따뜻하군.', '...이번만이다.'] },
  horn:    { name: '뿔',          verb: '만지기',   expr: 'surprised', lines: ['뿔은... 예민하다.', '...간지럽다. 그만.', '!'] },
  eyes:    { name: '눈',          verb: '가리기',   expr: 'closed',    lines: ['...안 보인다.', '뭐 하는 거냐.', '...누군지 안다. {이름}.'] },
  cheek:   { name: '볼',          verb: '꼬집어 당기기', expr: 'pout', squish: 1, lines: ['...아프다.', '이게 무슨 짓이냐, {이름}.', '...너도 꼬집어 줄까.'],
             mid: ['...늘어난다. 그만.', '(볼이 말랑하게 쭉 늘어났다.)', '으으... 놔라, {이름}.'],
             big: ['아, 아프다! ...진짜로.', '(뽀잉! 볼이 제자리로 돌아오며 출렁였다.)', '...기억해 두겠다, {이름}.', '내 볼은 떡이 아니다.'],
             prank: '(진이 {이름}의 볼을 똑같이 꼬집었다. ...조금 더 세게.)' },
  whisker: { name: '수염',        verb: '당기기',   expr: 'pout',      lines: ['당기지 마라.', '...수염은 건드리지 마.', '(진이 수염을 홱 빼냈다.)'] },
  orb:     { name: '여의주',      verb: '만지기',   expr: 'happy',     lines: ['...소중한 거다. 조심해.', '빛나지? ...흥.', '너라면 만져도 된다.'] },
  scarf:   { name: '목도리',      verb: '당기기',   expr: 'surprised', lines: ['목도리 풀린다.', '...추운가? 나눠 줄 수도 있다.', '끌고 가지 마라.'],
             prank: '(진이 목도리를 풀어 {이름}의 목에 둘둘 감아 버렸다.)' },
  tail:    { name: '꼬리',        verb: '잡기',     expr: 'surprised', squish: 0.6, lines: ['...!', '꼬리는 반칙이다.', '놔라. ...천천히.'] },
  body:    { name: '몸',          verb: '톡 치기',  expr: null,        lines: ['...왜.', '응.', '할 말 있나?'] },
};
const JIN_PART_ORDER = ['head', 'horn', 'eyes', 'cheek', 'whisker', 'orb', 'scarf', 'tail'];
const JV = { cx: 112, base: 152, S: 7 };            // 큰 진을 그리는 위치와 배율
const JV_BTNS = [
  { label: '선물 주기 (G)', act: () => openGiftMenu(world.heuksu.find(h => h.id === 'jin')) },
  { label: '추억 상자 (B)', act: () => openKeepsakes() },
  { label: '돌아가기 (Esc)', act: () => { world.jinView = null; } },
];
const jvBtnRect = i => ({ x: 206, y: 128 + i * 15, w: 104, h: 13 });

function openJinView() {
  world.jinView = { expr: null, exprT: 0, squish: 0, sel: 0, line: '...왜, {이름}.', fx: [], pull: null, ox: 0, oy: 0, ovx: 0, ovy: 0, ax: 0, ay: 0 };
  sfx.tick();
}
// 화면 좌표를 진의 몸 기준 좌표로 바꿔서 어느 부위인지 판단
function jinPartAt(sx, sy) {
  const d = HEUKSU.jin, w = d.w, hh = d.h;
  const x = (sx - JV.cx) / JV.S, y = (sy - JV.base) / JV.S;
  const L = -w / 2, R = w / 2, top = -hh, eyeY = -hh / 2 - 0.6, scy = -Math.min(4.6, hh * 0.37);
  const by = top + 0.6, hw = w / 2 + 3.4;
  if (Math.hypot(x - (L - 6.2), y - (top + 1.5)) < 3) return 'orb';
  if (y >= by - 8 && y <= by - 2.2 && Math.abs(x) >= 0.4 && Math.abs(x) <= 5.6) return 'horn';
  if (x > R && x <= R + 6 && y >= eyeY - 0.8 && y <= eyeY + 5.5) return 'whisker';
  if (x >= L - 9 && x < L - 0.3 && y >= -8.5 && y <= 0.8) return 'tail';
  if (y >= by - 4.2 && y <= by + 1.4 && Math.abs(x) <= hw) return 'head';
  if (Math.abs(x) <= 3.4 && Math.abs(y - eyeY) <= 1.5) return 'eyes';
  if (x >= L - 0.6 && x <= R + 0.6 && y >= scy && y <= 0.6) return 'scarf';
  if (x >= L && x <= R && y >= eyeY + 0.6 && y < scy) return 'cheek';
  if (x >= L && x <= R && y >= top && y <= 0) return 'body';
  return null;
}
// 한 부위를 누름: 반응 대사, 표정, 호감도, 가끔 장난과 답례 선물
function pokeJin(part, sx, sy, power = 0) {
  const P = JIN_PARTS[part], v = world.jinView;
  const prank = P.prank && Math.random() < 0.25;
  v.line = prank ? P.prank : pick(power >= 2 && P.big ? P.big : power >= 1 && P.mid ? P.mid : P.lines);
  v.expr = prank ? 'happy' : P.expr; v.exprT = 100;
  if (P.squish) v.squish = P.squish;
  for (let i = 0; i < 6; i++) v.fx.push({ x: sx, y: sy, vx: rand(-0.8, 0.8), vy: rand(-1, -0.2), life: 26, c: part === 'cheek' || part === 'whisker' ? '#ffb0a0' : '#bfe2f2' });
  chatLog(heuksuName('jin'), v.line, HEUKSU.jin.accent);
  (part === 'cheek' || part === 'whisker' ? sfx.pinch : sfx.pet)();
  world.petCount++;
  if (world.petCount <= 6 && part !== 'whisker') addAffinity(part === 'head' ? 2 : 1, 'poke');
  if (Math.random() < 0.08) jinGift(world.heuksu.find(h => h.id === 'jin'));
  writeSave();
}
function updateJinView() {
  const v = world.jinView;
  if (!v.pull && v.exprT > 100) v.exprT = 100;
  if (v.exprT > 0 && --v.exprT === 0) v.expr = null;
  if (!v.pull) v.squish *= 0.9;
  for (const p of v.fx) { p.x += p.vx; p.y += p.vy; p.life--; }
  v.fx = v.fx.filter(p => p.life > 0);
  const n = JIN_PART_ORDER.length;
  if (input.pressed('left')) { v.sel = (v.sel + n - 1) % n; sfx.tick(); }
  if (input.pressed('right')) { v.sel = (v.sel + 1) % n; sfx.tick(); }
  // 볼이 출렁이는 용수철 움직임 (놓으면 반대로 튕겼다가 점점 잦아듦 → 찰진 느낌)
  if (!v.pull) {
    v.ovx += -0.32 * v.ox - 0.16 * v.ovx; v.ovy += -0.32 * v.oy - 0.16 * v.ovy;
    v.ox += v.ovx; v.oy += v.ovy;
    if (Math.hypot(v.ox, v.oy) < 0.02 && Math.hypot(v.ovx, v.ovy) < 0.02) { v.ox = v.oy = v.ovx = v.ovy = 0; }
  }
  if (input.pressed('ok') || input.pressed('interact')) {
    const part = JIN_PART_ORDER[v.sel];
    if (part === 'cheek') {          // 키보드: 볼을 꼬집어 살짝 당겼다 놓기
      v.ax = HEUKSU.jin.w / 2 - 1.6; v.ay = -HEUKSU.jin.h / 2 + 1.4; v.ox = 0; v.oy = 0; v.ovx = 1.4; v.ovy = 0.5;
      pokeJin('cheek', JV.cx + v.ax * JV.S, JV.base + v.ay * JV.S, 1); sfx.boing(1);
    } else pokeJin(part, JV.cx, JV.base - 40);
  }
  if (input.pressed('gift')) JV_BTNS[0].act();
  if (input.pressed('box')) JV_BTNS[1].act();
  if (input.pressed('back')) world.jinView = null;
}
function handleJinTap(lx, ly) {
  const i = JV_BTNS.findIndex((b, k) => { const r = jvBtnRect(k); return lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h; });
  if (i >= 0) { JV_BTNS[i].act(); return; }
  const part = jinPartAt(lx, ly);
  if (part === 'cheek') { startCheek(lx, ly); return; }      // 볼은 꾹 잡고 끌어서 당길 수 있음
  if (part) { const k = JIN_PART_ORDER.indexOf(part); if (k >= 0) world.jinView.sel = k; pokeJin(part, lx, ly); }
}
/* ---------- 진의 볼 잡아당기기 ----------
   볼을 누른 채 끌면 볼이 말랑하게 늘어나고, 놓으면 '뽀잉' 하고 출렁이며 돌아옴.
   멀리 끌수록 잘 안 늘어나도록(고무줄처럼) 버티는 힘을 줌 */
const CHEEK_MAX = 4.2;                 // 볼이 늘어날 수 있는 최대 길이 (진의 몸 기준 단위)
function startCheek(lx, ly) {
  const v = world.jinView, d = HEUKSU.jin;
  v.sel = JIN_PART_ORDER.indexOf('cheek');
  // 잡은 자리 (진의 몸 기준 좌표), 볼 범위 안으로 맞춤
  // 눈을 가리지 않게 얼굴 가장자리·눈 아래쪽 볼살을 잡음
  const lxl = (lx - JV.cx) / JV.S, eyeY = -d.h / 2 - 0.6;
  v.ax = (lxl < 0 ? -1 : 1) * clamp(Math.abs(lxl), d.w / 2 - 1.9, d.w / 2 - 1.2);
  v.ay = clamp((ly - JV.base) / JV.S, eyeY + 0.7, -Math.min(4.6, d.h * 0.37) - 1.1);   // 눈 옆~목도리 위 사이의 볼살
  v.pull = { sx: lx, sy: ly, max: 0, step: 0 };
  v.ox = v.oy = v.ovx = v.ovy = 0;
  v.expr = 'pout'; v.exprT = 999;
  sfx.pinch();
}
function dragCheek(lx, ly) {
  const v = world.jinView, p = v.pull;
  let dx = (lx - p.sx) / JV.S, dy = (ly - p.sy) / JV.S;
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    const k = CHEEK_MAX * (1 - Math.exp(-len / CHEEK_MAX)) / len;   // 많이 끌수록 덜 늘어남
    dx *= k; dy *= k;
  }
  // 늘어난 볼이 목도리 뒤나 삿갓 밑으로 숨지 않게 위아래 범위를 제한
  const d = HEUKSU.jin, scy = -Math.min(4.6, d.h * 0.37);
  dy = clamp(dy, -d.h + 2.2 - v.ay, scy - 0.9 - v.ay);
  v.ox = dx; v.oy = dy;
  const l2 = Math.hypot(dx, dy);
  p.max = Math.max(p.max, l2);
  v.squish = Math.min(0.35, l2 / 10);
  v.expr = l2 > 2.6 ? 'closed' : 'pout'; v.exprT = 999;
  const step = Math.floor(l2 / 1.2);                // 늘어날 때마다 끼익 소리
  if (step > p.step) { sfx.stretch(step); }
  p.step = step;
}
function releaseCheek() {
  const v = world.jinView, p = v.pull;
  v.pull = null;
  const power = p.max < 0.8 ? 0 : p.max < 2.6 ? 1 : 2;
  // 놓는 순간 반대쪽으로 튕기는 힘 (많이 당길수록 크게 출렁임)
  v.ovx = -v.ox * 0.25; v.ovy = -v.oy * 0.25;
  if (power === 0) { v.ovx = 0.9; v.ovy = 0.3; }      // 살짝 꼬집기만 해도 말랑하게 흔들림
  const sx = JV.cx + v.ax * JV.S, sy = JV.base + v.ay * JV.S;
  pokeJin('cheek', sx, sy, power);
  v.squish = 0.6 + power * 0.3;
  if (power) { sfx.boing(power); for (let i = 0; i < 4 + power * 3; i++) v.fx.push({ x: sx, y: sy, vx: rand(-1.4, 1.4), vy: rand(-1.4, 0.2), life: 26, c: '#bfe2f2' }); }
}
// 늘어난 볼 그리기 (진을 그린 다음 위에 덧그림, 진의 몸 기준 좌표)
// 진의 몸과 같은 색·같은 광택을 칠하고 테두리를 그리지 않아서, 볼과 늘어난 부분 사이에 경계가 보이지 않게 함
function drawCheekStretch(v) {
  const len = Math.hypot(v.ox, v.oy);
  if (len < 0.05 && !v.pull) return;
  const d = HEUKSU.jin, top = -d.h;   // 이 함수는 drawHeuksu 안에서 진의 몸 기준 좌표로 불림
  const ax = v.ax, ay = v.ay, tx = ax + v.ox, ty = ay + v.oy;
  const r0 = 1.6, r1 = Math.max(0.95, 1.4 - len * 0.08);       // 뿌리는 넓고, 끝(꼬집은 곳)은 조금 좁게
  const ang = Math.atan2(ty - ay, tx - ax), nx = -Math.sin(ang), ny = Math.cos(ang);
  // 말랑한 볼살 모양: 두 원을 매끈한 곡선으로 이음
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(ax + nx * r0, ay + ny * r0);
    ctx.quadraticCurveTo((ax + tx) / 2 + nx * r1 * 0.75, (ay + ty) / 2 + ny * r1 * 0.75, tx + nx * r1, ty + ny * r1);
    ctx.arc(tx, ty, r1, ang + Math.PI / 2, ang - Math.PI / 2, true);
    ctx.quadraticCurveTo((ax + tx) / 2 - nx * r1 * 0.75, (ay + ty) / 2 - ny * r1 * 0.75, ax - nx * r0, ay - ny * r0);
    ctx.arc(ax, ay, r0, ang - Math.PI / 2, ang + Math.PI / 2, true);
    ctx.closePath();
  };
  shape(); ctx.fillStyle = HK.body; ctx.fill();
  // 진의 몸에 칠한 것과 같은 광택을 그대로 덧칠 (색이 이어져 보이게)
  const gl = ctx.createLinearGradient(0, top, 0, 0);
  gl.addColorStop(0, 'rgba(160,210,235,0.10)'); gl.addColorStop(0.5, 'rgba(0,0,0,0)'); gl.addColorStop(1, 'rgba(0,0,0,0.15)');
  shape(); ctx.fillStyle = gl; ctx.fill();
  // 몸 밖으로 튀어나온 부분에만 아주 옅은 윤곽 빛 (어두운 배경에서도 보이게, 몸 안쪽엔 선을 긋지 않아 경계가 안 생김)
  ctx.save();
  ctx.beginPath(); ctx.rect(-40, -40, 80, 80); ctx.rect(-d.w / 2, top, d.w, d.h); ctx.clip('evenodd');
  shape(); ctx.strokeStyle = 'rgba(160,210,235,0.28)'; ctx.lineWidth = 0.3; ctx.stroke();
  ctx.restore();
}
function drawJinView() {
  const v = world.jinView;
  px(0, 0, W, H, 'rgba(10,6,16,0.86)');
  // 진 뒤의 은은한 빛
  const g = ctx.createRadialGradient(JV.cx, JV.base - 40, 4, JV.cx, JV.base - 40, 80);
  g.addColorStop(0, 'rgba(127,180,210,0.22)'); g.addColorStop(1, 'rgba(127,180,210,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 210, H);
  ctx.save(); ctx.translate(JV.cx, JV.base); ctx.scale(JV.S, JV.S);
  const d = HEUKSU.jin;
  drawHeuksu({ id: 'jin', face: 1, hurtT: 0, down: 0, atkFx: 0, expr: v.expr, squish: v.squish, cheek: v }, -d.w / 2, -d.h);
  ctx.restore();
  for (const p of v.fx) { ctx.globalAlpha = p.life / 26; px(p.x, p.y, 2, 2, p.c); }
  ctx.globalAlpha = 1;
  // 오른쪽: 이름, 호감도, 대사, 고른 부위, 버튼
  text(heuksuName('jin'), 206, 10, 12, HEUKSU.jin.accent);
  text(`호감도 ${save.jin.aff} / 100`, 206, 27, 7, '#c8bcd8');
  px(206, 37, 104, 4, '#2a2038'); px(206, 37, Math.round(104 * save.jin.aff / 100), 4, HEUKSU.jin.accent);
  frame(204, 47, 110, 36, '#f4eee0', '#2a2030');
  wrapText(fmt(v.line), 102, 7).slice(0, 3).forEach((l, i) => text(l, 208, 50 + i * 10, 7, '#2a2030', 'left', false));
  const sp = JIN_PARTS[JIN_PART_ORDER[v.sel]];
  text('진을 직접 눌러 보세요 (볼은 꾹 잡고 끌기)', 206, 90, 7, '#9ad8ff');
  text(`← → 고르기: ${sp.name} (${sp.verb}) · E`, 206, 102, 6.5, '#e8e0f0');
  text('머리·뿔·눈·볼·수염·여의주·목도리·꼬리', 206, 113, 6, '#8a7ca0');
  JV_BTNS.forEach((b, i) => { const r = jvBtnRect(i); frame(r.x, r.y, r.w, r.h, '#231a30', '#5a4a6e'); text(b.label, r.x + r.w / 2, r.y + 2.5, 7, '#ffffff', 'center', false); });
}

/* ---------- 진의 답례 선물 ----------
   추억 물건과 장신구는 한 번 받으면 다시 받지 않음 (흑수환·골드는 여러 번 받을 수 있음) */
const JIN_KEEPSAKES = [
  { id: 'wood',   name: '나무 토막',         desc: '흑수 진이 당신을 생각하며 깎은 나무 토막' },
  { id: 'pebble', name: '반들반들한 조약돌', desc: '흑수 진이 주워 온 반들반들한 조약돌' },
  { id: 'crane',  name: '종이학',            desc: '흑수 진이 몰래 접어 둔 종이학' },
];
function jinGift(jin) {
  const unique = JIN_KEEPSAKES.filter(k => !save.keepsakes.includes(k.desc)).map(k => ({ keep: k }))
    .concat(SHOP_ITEMS.filter(i => i.kind === 'katsu' && !hasItem(i.id)).map(i => ({ item: i })));
  let gift;
  if (unique.length && Math.random() < 0.65) {
    const g = pick(unique);
    if (g.keep) { save.keepsakes.push(g.keep.desc); gift = { icon: g.keep.id, name: g.keep.name, desc: g.keep.desc + ' · 추억 상자에 보관했어요' }; }
    else { save.items.push(g.item.id); gift = { icon: g.item.id, name: g.item.name, desc: g.item.desc }; }
  } else if (Math.random() < 0.5) { save.hwan += 5; gift = { icon: 'hwan', name: '흑수환 5개', desc: '흑수환 시술소에서 흑수를 강화할 때 써요' }; }
  else { save.gold = (save.gold || 0) + 40; gift = { icon: 'gold', name: '골드 40', desc: '잡화점에서 물건을 살 때 써요' }; }
  chatLog(heuksuName('jin'), '...이거, 가져라.', HEUKSU.jin.accent);
  chatLog('안내', `진에게서 ${gift.name}을(를) 받았어요!`, '#ffe066');
  if (jin) say(jin, '...이거, 가져라.');
  if (world.jinView) { world.jinView.line = '...이거, 가져라. 별거 아니다.'; world.jinView.expr = 'happy'; world.jinView.exprT = 120; }
  world.popup = Object.assign(gift, { t: 0 });
  sfx.gift();
  writeSave();
}
// 선물 받은 팝업: 선물 그림을 크게 보여 줌
function drawPopup() {
  const p = world.popup;
  px(0, 0, W, H, 'rgba(8,5,12,0.72)');
  const k = Math.min(1, p.t / 12);
  frame(80, 24, 160, 132, '#1e1628', '#c9a54a');
  text(p.title || '흑수 - 진의 선물', W / 2, 30, 9, p.title ? '#ffe066' : HEUKSU.jin.accent, 'center');
  const g = ctx.createRadialGradient(W / 2, 80, 2, W / 2, 80, 34);
  g.addColorStop(0, 'rgba(255,230,160,0.28)'); g.addColorStop(1, 'rgba(255,230,160,0)');
  ctx.fillStyle = g; ctx.fillRect(100, 46, 120, 68);
  drawGiftIcon(p.icon, W / 2, 80, 3.2 * (0.6 + 0.4 * k));
  text(p.name, W / 2, 112, 10, '#ffe8a0', 'center');
  wrapText(p.desc, 148, 6.5).slice(0, 2).forEach((l, i) => text(l, W / 2, 126 + i * 9, 6.5, '#e8e0f0', 'center', false));
  if (p.t > 20 && tick % 50 < 36) text('E / 화면을 눌러 닫기', W / 2, 146, 6, '#a89cb8', 'center', false);
}
// 선물 그림 (매끄러운 선과 면)
function drawGiftIcon(id, cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  switch (id) {
    case 'gag':      // 재갈: 쇠막대 양 끝에 고리, 가죽끈
      vRibbon('#5a4432', -7.4, 0, -9, -2.5, -9.6, -6, 1.2, 0.8); vRibbon('#5a4432', 7.4, 0, 9, -2.5, 9.6, -6, 1.2, 0.8);
      vLine(HK.steel, 1.4, [-5.6, 0, 5.6, 0]); vLine('#ffffff', 0.3, [-5, -0.4, 5, -0.4]);
      for (const sx of [-6.6, 6.6]) { ctx.beginPath(); ctx.arc(sx, 0, 1.6, 0, Math.PI * 2); ctx.strokeStyle = HK.steel; ctx.lineWidth = 0.7; ctx.stroke(); }
      break;
    case 'hwan': {   // 흑수환: 종이 위의 검보랏빛 환약
      vPath('#d8cfb8', () => { ctx.moveTo(0, -5); ctx.lineTo(6, 0); ctx.lineTo(0, 5); ctx.lineTo(-6, 0); ctx.closePath(); });
      const gg = ctx.createRadialGradient(-1, -1.2, 0.3, 0, 0, 3.4); gg.addColorStop(0, '#7a5a9a'); gg.addColorStop(1, '#1e1428');
      vCircle(gg, 0, 0, 3.2); vCircle('rgba(255,255,255,0.7)', -1.1, -1.2, 0.6);
      break;
    }
    case 'coat':     // 낡은 외투
      vPath('#4a4038', () => { ctx.moveTo(-3, -5); ctx.lineTo(3, -5); ctx.lineTo(6, 5); ctx.lineTo(-6, 5); ctx.closePath(); });
      vPath('#5e5246', () => { ctx.moveTo(-3, -5); ctx.lineTo(0, -1); ctx.lineTo(3, -5); ctx.closePath(); });
      vLine('#2e2824', 0.4, [0, -1, 0, 5]); vRound('#6a5c4c', -4.6, 1.5, 2.2, 1.6, 0.4);
      break;
    case 'sandal':   // 가벼운 짚신
      vPath('#b89a62', () => ctx.ellipse(0, 1, 3.2, 5.6, 0.25, 0, Math.PI * 2));
      for (let i = -3; i <= 4; i += 1.4) vLine('#8a7044', 0.3, [-2.6, i, 2.6, i - 0.6]);
      vCurve('#7a2e2e', 0.6, -2.6, -2, 0, -5.6, 2.6, -2.6);
      break;
    case 'pouch':    // 돈주머니
      vPath('#6e4a32', () => ctx.ellipse(0, 1.4, 4.6, 4, 0, 0, Math.PI * 2));
      vPath('#5a3a26', () => { ctx.moveTo(-2.4, -2); ctx.lineTo(2.4, -2); ctx.lineTo(1.6, -4.2); ctx.lineTo(-1.6, -4.2); ctx.closePath(); });
      vLine('#c9a54a', 0.5, [-2.4, -2, 2.4, -2]); vCurve('#c9a54a', 0.4, 2.4, -2, 4.6, -3, 4, -5.4);
      break;
    case 'seal':     // 주인의 인장
      vRound('#c9a54a', -3.4, -5.4, 6.8, 6.2, 1); vRound('#9c3a3a', -4, 0.6, 8, 3.4, 0.8);
      vLine('#7a5a20', 0.5, [-1.8, -3.6, 1.8, -3.6]); vLine('#7a5a20', 0.5, [0, -4.8, 0, -1.6]);
      break;
    case 'bell':     // 은방울
      vPath('#c8ccd4', () => { ctx.moveTo(0, -5); ctx.quadraticCurveTo(4.4, -4.6, 4.6, 2.4); ctx.lineTo(-4.6, 2.4); ctx.quadraticCurveTo(-4.4, -4.6, 0, -5); });
      vRound('#a8acb6', -5, 2, 10, 1.4, 0.6); vCircle('#8a8e98', 0, 4.2, 1.1); vLine('#ffffff', 0.4, [-2.2, -3, -2.8, 0.8]);
      ctx.beginPath(); ctx.arc(0, -5.6, 1, Math.PI, 0); ctx.strokeStyle = '#9ad8ff'; ctx.lineWidth = 0.5; ctx.stroke();
      break;
    case 'charm':    // 호신 부적
      vRound('#d8c26a', -3.4, -6, 6.8, 12, 0.5);
      vCurve('#9c3a3a', 0.6, -1.8, -4, 2, -2.6, -1.4, -0.8); vCurve('#9c3a3a', 0.6, 1.8, 0.4, -2, 1.8, 1.6, 4);
      vLine('#9c3a3a', 0.4, [0, -5, 0, 5]);
      break;
    case 'wood': {   // 진이 깎은 나무 토막: 주인공을 닮은 작은 네모 인형
      vRibbon('#7a5a36', -3.4, -2.6, -5.4, -0.6, -4.8, 3.6, 2.4, 1.6);                      // 꽁지머리
      vRound('#b08a5a', -3.6, -3.6, 7.2, 7.2, 1.2);
      vPath('#8e6a40', () => { ctx.moveTo(-3.6, -1.8); ctx.quadraticCurveTo(0, -5.6, 3.6, -2.2); ctx.lineTo(3.6, -3); ctx.quadraticCurveTo(0, -4.8, -3.6, -3.4); ctx.closePath(); });
      vCircle('#4a3220', -1.2, -0.2, 0.45); vCircle('#4a3220', 1.2, -0.2, 0.45);
      for (const yy of [1.6, 2.6]) vLine('rgba(90,60,30,0.5)', 0.25, [-3, yy, 3, yy + 0.3]);
      vLine('rgba(255,235,200,0.4)', 0.3, [-2.6, -3.2, 2.4, -3.2]);
      break;
    }
    case 'pebble':   // 반들반들한 조약돌
      vPath('#8c8e96', () => ctx.ellipse(0, 0.6, 5.4, 3.8, -0.2, 0, Math.PI * 2));
      vPath('#a6a8b0', () => ctx.ellipse(-0.8, -0.2, 3.6, 2.2, -0.2, 0, Math.PI * 2));
      vPath('rgba(255,255,255,0.65)', () => ctx.ellipse(-2, -1.2, 1.2, 0.5, -0.3, 0, Math.PI * 2));
      break;
    case 'crane':    // 종이학
      vPath('#e8e4dc', () => { ctx.moveTo(-6, 1); ctx.lineTo(0, -1); ctx.lineTo(1.6, 3); ctx.closePath(); });
      vPath('#d4cfc4', () => { ctx.moveTo(0, -1); ctx.lineTo(1.6, -6.4); ctx.lineTo(2.6, 0.6); ctx.closePath(); });
      vPath('#f4f0e8', () => { ctx.moveTo(1.6, 3); ctx.lineTo(6, -2.4); ctx.lineTo(6.6, -1.6); ctx.lineTo(2.6, 0.6); ctx.closePath(); });
      vPath('#c4bfb4', () => { ctx.moveTo(-6, 1); ctx.lineTo(-6.8, -1.8); ctx.lineTo(-5, 0.4); ctx.closePath(); });
      vLine('#bfe2f2', 0.25, [-3, 0.3, 0.8, 1.2]);
      break;
    case 'gold':     // 엽전 꾸러미
      for (const [ox, oy] of [[-2.5, 1], [2.5, 1], [0, -2.5]]) { vCircle('#a8842a', ox, oy, 3.4); vCircle('#e8c25a', ox, oy, 2.8); vRound('#6a4a1a', ox - 0.8, oy - 0.8, 1.6, 1.6, 0.2); }
      break;
    case 'tonic':    // 보약: 약사발
      vPath('#5a3a2a', () => { ctx.moveTo(-5, -1); ctx.quadraticCurveTo(0, 6, 5, -1); ctx.closePath(); });
      vPath('#8a3a2a', () => ctx.ellipse(0, -1, 5, 1.4, 0, 0, Math.PI * 2));
      for (const k of [-2, 0, 2]) vCurve('rgba(255,255,255,0.5)', 0.3, k, -2.5, k + 1, -4.5, k, -6);
      break;
    case 'book':     // 비전서
      vRound('#3a2a4e', -4.5, -5.5, 9, 11, 1); vRound('#e8dcc0', -3.6, -4.8, 7.4, 9.6, 0.6);
      vLine('#9c3a3a', 0.5, [-1.5, -3, 2, -3]); vLine('#5a4a6a', 0.3, [-2, -1, 2, -1]); vLine('#5a4a6a', 0.3, [-2, 1, 2, 1]);
      break;
    case 'claw':  for (const k of [-2, 0, 2]) vCurve(HK.steel, 0.8, k - 1, 4, k, -1, k + 2, -5); break;
    case 'cord':  vCurve('#a23a3c', 1, -5, 2, 0, -6, 5, 2); vCircle('#c8504a', 0, -1.5, 1.4); break;
    case 'ring':  ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.strokeStyle = '#8d8f98'; ctx.lineWidth = 1.6; ctx.stroke(); break;
    case 'mask':  vPath('#1e1b22', () => ctx.ellipse(0, 0, 4.5, 5.5, 0, 0, Math.PI * 2)); vPath('#c8504a', () => ctx.ellipse(-1.8, -1, 0.9, 0.6, 0, 0, Math.PI * 2)); vPath('#c8504a', () => ctx.ellipse(1.8, -1, 0.9, 0.6, 0, 0, Math.PI * 2)); break;
    // ----- 새 무기 -----
    case 'blade':   // 흑철 비수: 검은 칼날 + 붉은 손잡이 끈
      vPath('#3a3640', () => { ctx.moveTo(-1, 3); ctx.lineTo(1, 3); ctx.lineTo(0.6, -5.5); ctx.lineTo(0, -6.5); ctx.lineTo(-0.6, -5.5); ctx.closePath(); });
      vLine('#8d8f98', 0.3, [0, 2.5, 0, -5.6]); vLine('#5a4634', 1.6, [-2.4, 3.2, 2.4, 3.2]); vLine('#a23a3c', 1.2, [0, 3.6, 0, 6]); break;
    case 'sickle':  // 사슬 낫: 휜 칼날 + 사슬
      vCurve('#a9adb5', 1.4, -1, -2, 2, -6, 5, -3); vLine('#5a4634', 1, [-1, -2, -2, 3]);
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(-2.5 - k * 0.6, 4 + k * 0.9, 0.55, 0, Math.PI * 2); ctx.strokeStyle = '#8d8f98'; ctx.lineWidth = 0.35; ctx.stroke(); } break;
    case 'fang':    // 용니 칼날: 하늘빛이 도는 휜 이빨 칼
      vPath('#dfe6ea', () => { ctx.moveTo(-2, 4); ctx.quadraticCurveTo(-3, -2, 2, -6.5); ctx.quadraticCurveTo(0, -1, 1.2, 4); ctx.closePath(); });
      vCurve('#7fb4d2', 0.4, -1.2, 3, -1.6, -1.5, 1.4, -5); vRound('#2a2430', -2.6, 3.6, 4.6, 2.2, 0.6); break;
    // ----- 방어구 -----
    case 'quilt':   // 누빈 흑포: 누빔 선이 있는 검은 천 조끼
      vRound('#2a2630', -4.5, -4.5, 9, 9.5, 1.6);
      for (let k = -2; k <= 2; k += 2) vLine('#4a4552', 0.35, [k, -4, k, 4.6]);
      vLine('#4a4552', 0.35, [-4, 0, 4, 0]); vPath('#120c18', () => { ctx.moveTo(-1.5, -4.5); ctx.lineTo(1.5, -4.5); ctx.lineTo(0, -1.8); ctx.closePath(); }); break;
    case 'cloak':   // 그림자 망토: 펄럭이는 검보라 망토
      vPath('#2e2540', () => { ctx.moveTo(-2, -5); ctx.lineTo(2, -5); ctx.quadraticCurveTo(5.5, 0, 4.5, 5.5); ctx.lineTo(-4.5, 5.5); ctx.quadraticCurveTo(-5.5, 0, -2, -5); ctx.closePath(); });
      vLine('#6a5a8a', 0.4, [-1, -3.5, -2.5, 5]); vCircle('#c8a050', 0, -4.6, 0.8); break;
    case 'herb':    // 약초 주머니: 초록 잎이 삐져나온 천 주머니
      vPath('#7a8a4a', () => ctx.ellipse(-1.5, -4, 1.2, 2.4, -0.6, 0, Math.PI * 2)); vPath('#9aa85a', () => ctx.ellipse(1.5, -4.2, 1.1, 2.2, 0.6, 0, Math.PI * 2));
      vRound('#8a7258', -4, -2.5, 8, 8, 3); vLine('#5a4634', 0.6, [-3, -1.5, 3, -1.5]); break;
    case 'mail':    // 사슬 속갑: 쇠고리를 엮은 조끼
      vRound('#5a5d66', -4.5, -4.5, 9, 9.5, 1.6);
      for (let y = -3.5; y < 4.5; y += 1.6) for (let x = -3.5 + ((y + 3.5) / 1.6 % 2) * 0.8; x < 4; x += 1.6) { ctx.beginPath(); ctx.arc(x, y, 0.55, 0, Math.PI * 2); ctx.strokeStyle = '#a9adb5'; ctx.lineWidth = 0.25; ctx.stroke(); }
      break;
    case 'lamellar': // 흑철 찰갑: 검은 쇠 비늘 조각을 겹친 갑옷 + 붉은 끈
      vRound('#24222a', -5, -5, 10, 10.5, 1.8);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) vRound(r % 2 ? '#3a3842' : '#45434d', -4.4 + c * 2.2 + (r % 2) * 0.6, -4.2 + r * 2.4, 1.8, 2.1, 0.4);
      vLine('#a23a3c', 0.6, [-5, -0.4, 5, -0.4]); break;
    case 'htonic':  // 흑수 보약: 검은 약사발 + 보랏빛 김
      vPath('#2a2430', () => { ctx.moveTo(-5, -1); ctx.lineTo(5, -1); ctx.quadraticCurveTo(4.5, 4.5, 0, 4.5); ctx.quadraticCurveTo(-4.5, 4.5, -5, -1); ctx.closePath(); });
      vRound('#6a3aa0', -4.4, -1.6, 8.8, 1.4, 0.6);
      vCurve('rgba(200,154,255,0.7)', 0.5, -1.5, -2.5, -2.5, -4.5, -1, -6.5); vCurve('rgba(200,154,255,0.7)', 0.5, 1.5, -2.5, 2.5, -4.5, 1, -6.5); break;
    default:
      if (id && id.startsWith('relic:')) {   // 유물: 빛나는 노리개 모양
        const R = RELICS.find(r => 'relic:' + r.id === id);
        const col = R ? R.color : '#c9a54a';
        vLine('#c9a54a', 0.4, [0, -6.5, 0, -3.5]);
        ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 6;
        vPath(col, () => { ctx.moveTo(0, -4); ctx.lineTo(3.6, 0); ctx.lineTo(0, 4); ctx.lineTo(-3.6, 0); ctx.closePath(); });
        ctx.restore();
        vPath('rgba(255,255,255,0.45)', () => { ctx.moveTo(0, -3); ctx.lineTo(1.6, -0.6); ctx.lineTo(0, 0); ctx.closePath(); });
        for (const k of [-1, 0, 1]) vLine(col, 0.35, [k * 0.8, 4, k * 1.4, 7]);
      } else vCircle('#c9a54a', 0, 0, 3);
  }
  ctx.restore();
}

function openGiftMenu(jin) {
  const owned = SHOP_ITEMS.filter(i => i.kind === 'gift' && save.gifts[i.id] > 0);
  if (!owned.length) { toast('줄 선물이 없어요. 상인에게서 살 수 있어요.', '#ff9a9a'); if (world.jinView) world.jinView.line = '(줄 선물이 없다. 상인에게서 살 수 있다.)'; return; }
  openMenu({
    title: '선물 주기', sub: '무엇을 줄까요?',
    items: owned.map(i => ({
      label: `${i.name} (${save.gifts[i.id]}개)`, sub: i.desc,
      act: () => {
        save.gifts[i.id]--;
        addAffinity(i.aff, 'gift');
        const line = pick(['...받아 두지.', '...고맙다.', '이런 걸 왜... 아니, 됐다. 받지.', '...잘 쓰마.']);
        if (jin) say(jin, line);
        chatLog(heuksuName('jin'), line, HEUKSU.jin.accent);
        if (world.jinView) { world.jinView.line = line; world.jinView.expr = 'happy'; world.jinView.exprT = 120; }
        sfx.pick();
        closeMenu();
        if (Math.random() < 0.3) jinGift(jin);
        writeSave();
      },
    })).concat([{ label: '돌아가기', act: closeMenu }]),
  });
}
function openKeepsakes() {
  const list = save.keepsakes.length ? save.keepsakes : ['(아직 받은 물건이 없어요)'];
  openMenu({
    title: '추억 상자', sub: '효과는 없지만 소중한 물건들. 고르면 크게 볼 수 있어요',
    items: list.map(k => {
      const ks = JIN_KEEPSAKES.find(x => x.desc === k);
      return { label: ks ? ks.name : k, sub: ks ? ks.desc : '', act: () => { if (ks) world.popup = { icon: ks.id, name: ks.name, desc: ks.desc, t: 0 }; } };
    }).concat([{ label: '닫기', act: closeMenu }]),
  });
}

/* ---------- 22. 화면 전환 ---------- */
function startIntro() { menu = null; state = 'intro'; screenT = 0; writeSave(); }
function newGame() {
  save = defaultSave();
  state = 'naming'; screenT = 0;
  nameForm.hidden = false;
  nameError.textContent = '';
  nameInput.value = '';
  setTimeout(() => nameInput.focus(), 0);
}
// 이름 입력 창: 1~6글자인지 확인하고 시작
const nameForm = document.getElementById('nameForm');
const nameInput = document.getElementById('nameInput');
const nameError = document.getElementById('nameError');
nameForm.addEventListener('submit', e => {
  e.preventDefault();
  const v = nameInput.value.trim();
  const len = [...v].length;
  if (len < 1 || len > 6) { nameError.textContent = '이름은 1글자부터 6글자까지 쓸 수 있어요.'; return; }
  save.name = v; setHero(v);
  nameForm.hidden = true; nameInput.blur();
  writeSave(); hasSave = true;
  startIntro();
});
nameInput.addEventListener('keydown', e => {
  if (e.key === 'Escape') { nameForm.hidden = true; nameInput.blur(); state = 'title'; }
});
function continueGame() {
  const s = loadSave();
  if (!s) return newGame();
  save = s;
  setHero(save.name);
  if (save.inHub) buildHub(); else startIntro();
}
function gameOver() { state = 'gameover'; screenT = 0; closeChat(); sfx.fail(); }
function retryStage() {
  if (stageSave) save = JSON.parse(stageSave);
  startStage(save.stage, save.area || 0);       // 쓰러진 구역의 처음부터 다시
}
// 탐험 구역의 출구에 닿으면 다음 구역으로 (체력은 이어 가고, 조금 회복)
function advanceArea() {
  const idx = world.idx, next = world.area + 1;
  const keep = Math.min(katsu.maxHp, katsu.hp + 3);
  const hp = {};
  world.heuksu.forEach(h => { hp[h.id] = h.down > 0 ? Math.ceil(h.maxHp / 2) : Math.min(h.maxHp, h.hp + 4); });
  save.time += world.time;
  save.area = next;
  stageSave = JSON.stringify(save);             // 구역마다 체크포인트
  writeSave();
  sfx.solve();
  buildStage(idx, next);
  katsu.hp = keep;
  world.heuksu.forEach(h => { if (hp[h.id]) h.hp = hp[h.id]; });
  chatLog('안내', `${world.stage.name}에 들어섰어요. (구역 ${next + 1}/${world.areaTotal}) 여기까지 저장했어요.`, '#9ad8ff');
}

// 캔버스를 눌렀을 때
function handleTap(lx, ly) {
  if (state === 'title') {
    const opts = titleOptions();
    const i = Math.floor((ly - 112) / 16);
    if (i >= 0 && i < opts.length && lx > W / 2 - 70 && lx < W / 2 + 70) { if (titleMenu.sel !== i) titleMenu.confirmReset = false; titleMenu.sel = i; opts[i].act(); }
    return;
  }
  if (state === 'intro' && screenT > 20) return startStage(save.stage, save.area || 0);
  if (state === 'result' && screenT > 30) return buildHub();
  if (state === 'gameover' && screenT > 40) { if (ly < 125) retryStage(); else state = 'title'; return; }
  if (state === 'ending' && screenT > 120) { state = 'title'; return; }
  if ((state === 'hub' || state === 'play') && world && world.popup) { if (world.popup.t > 20) world.popup = null; return; }
  if (state === 'play' && world && world.choice) { choiceTap(lx, ly); return; }
  if (state === 'hub' && menu) {
    const r = menuRows();
    const i = r.findIndex(row => ly >= row.y && ly < row.y + row.h && lx > row.x && lx < row.x + row.w);
    // 한 번 누르면 고르기, 고른 것을 한 번 더 누르면(더블 클릭) 확인. E 키로도 확인
    if (i >= 0) { if (menu.sel === i) { const it = menu.items[i]; if (!it.disabled) it.act(); } else { menu.sel = i; sfx.tick(); } }
    else if (lx > 262 && ly < 30) closeMenu();
    return;
  }
  if (state === 'hub' && world.jinView) { handleJinTap(lx, ly); return; }
  if (state === 'hub' && !menu) {
    // 휴식처에서는 화면을 눌러 근처의 대상과 상호작용
    const near = hubNear();
    hubInteract(near);
  }
}
function titleOptions() {
  const o = [];
  if (hasSave) o.push({ label: '이어하기', act: continueGame });
  o.push({ label: '새로 시작', act: newGame });
  // 진행 초기화: 실수로 지우지 않게 두 번 눌러야 지워짐
  if (hasSave) o.push({ label: titleMenu.confirmReset ? '한 번 더 누르면 모두 지워져요' : '진행 초기화', danger: true, act: resetProgress });
  return o;
}
function resetProgress() {
  if (!titleMenu.confirmReset) { titleMenu.confirmReset = true; sfx.tick(); return; }
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 저장소를 쓸 수 없어도 계속 */ }
  save = defaultSave(); setHero(''); hasSave = false;
  titleMenu.confirmReset = false; titleMenu.sel = 0; titleMenu.resetDone = 180;
  sfx.pick();
}

/* ---------- 23. 매 프레임 계산 ---------- */
let slow = 0;
function update() {
  if (gameMenuOpen) return;                // 메뉴 창이 열려 있으면 멈춤
  tick++;
  if (input.pressed('mute')) { const on = !(audio.musicOn || audio.sfxOn); audio.setMusic(on); audio.setSfx(on); muteNoteT = 150; }
  screenT++;
  switch (state) {
    case 'title': {
      const opts = titleOptions();
      if (input.pressed('up')) { titleMenu.sel = (titleMenu.sel + opts.length - 1) % opts.length; titleMenu.confirmReset = false; }
      if (input.pressed('down')) { titleMenu.sel = (titleMenu.sel + 1) % opts.length; titleMenu.confirmReset = false; }
      if (titleMenu.resetDone > 0) titleMenu.resetDone--;
      titleMenu.sel = clamp(titleMenu.sel, 0, opts.length - 1);
      if (input.pressed('ok') && screenT > 10) opts[titleMenu.sel].act();
      return;
    }
    case 'naming': return;
    case 'intro': if (screenT > 20 && input.pressed('ok')) startStage(save.stage, save.area || 0); return;
    case 'result': if (screenT > 30 && input.pressed('ok')) buildHub(); return;
    case 'gameover':
      if (screenT > 40 && input.pressed('ok')) retryStage();
      if (screenT > 40 && input.pressed('back')) state = 'title';
      return;
    case 'ending': if (screenT > 120 && input.pressed('ok')) state = 'title'; return;
    case 'hub': updateHub(); if (menu && menu.toast && --menu.toast.t <= 0) menu.toast = null; return;
  }
  // ----- 라운드 플레이 중 -----
  if (world.popup) {
    world.popup.t++;
    if (world.popup.t > 20 && (input.pressed('ok') || input.pressed('interact') || input.pressed('back') || input.pressed('enter'))) world.popup = null;
    return;
  }
  if (world.choice) { updateChoice(); return; }                  // 갈림길 · 축복 · 기연 고르기 (멈춤)
  if (input.pressed('enter') && !chatOpen) { openChat(); return; }
  if (input.pressed('back') && !chatOpen) { openGameMenu(); return; }   // Esc: 메뉴 창
  if (input.pressed('pause')) paused = !paused;
  if (paused) return;
  if (chatOpen && (++slow % 5 !== 0)) return;   // 채팅 중에는 시간이 1/5로 느려짐
  if (world.hitStop > 0) { world.hitStop--; return; }                    // 강한 타격: 아주 잠깐 멈춤
  if (world.slowmo > 0 && (world.slowmo--) % 3 !== 0) return;            // 완벽한 회피 등: 1/3 속도
  if (world.banner && --world.banner.t <= 0) world.banner = null;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - 0.5);
  if (world.dying > 0) { updateParticles(); if (--world.dying === 0) gameOver(); return; }
  if (world.won > 0) {
    updateParticles();
    for (const p of world.pickups) {                               // 바닥에 떨어진 보상이 주인공에게 날아옴
      p.x += (cxOf(katsu) - p.x) * 0.12; p.y += (cyOf(katsu) - p.y) * 0.12;
      if (Math.hypot(cxOf(katsu) - p.x, cyOf(katsu) - p.y) < 8) { p.life = 0; collectPickup(p, katsu); }
    }
    world.pickups = world.pickups.filter(p => p.life > 0);
    if (tick % 4 === 0) burst(world.cam.x + rand(0, W), world.cam.y + rand(10, 100), pick(['#ffe066', '#ff8aa8', '#8ad8ff', '#ffffff']), 3, 1);
    if (--world.won === 0) finishStage();
    return;
  }
  if (world.carry) updateCarry(); else updateKatsu();
  if (world.ride) syncRide();
  world.heuksu.forEach(h => {
    if (h.utilCd > 0) h.utilCd--;
    if ((!world.carry || h !== world.carry.h) && (!world.ride || h !== world.ride.h)) updateHeuksu(h);
  });
  if (world.cryT > 0) world.cryT--;
  if (world.scoutT > 0) world.scoutT--;
  updateClones();
  world.enemies.forEach(updateEnemy);
  world.enemies = world.enemies.filter(e => !e.dead);
  updateProjs();
  updatePatternFx();                                               // 위험 표시 · 바닥 함정
  updateRogue();                                                   // 기연 · 저주받은 상자 · 생명의 이슬
  updatePickups();
  updateParticles();
  updateStage();
  // 카메라가 주인공을 따라감
  const m = world.map;
  const tx = clamp(cxOf(katsu) - W / 2, 0, m.w * T - W), ty = clamp(cyOf(katsu) - H / 2 - 10, 0, m.h * T - H);
  world.cam.x += (tx - world.cam.x) * 0.12;
  world.cam.y += (ty - world.cam.y) * 0.12;
}

/* ---------- 24. 캐릭터 그리기 ---------- */
/* ----- 주인공 그리기 (흑수와 같은 매끄러운 선과 면) -----
   흑수와 같은 검은 정사각형 몸, 가운데에서 빛나는 붉은 눈, 높이 묶은 꽁지머리.
   라운드를 깰 때마다 복장을 하나씩 얻음 (OUTFITS 표 참고) */
const OUTFITS = [
  { at: 0,  id: 'rags',      name: '해진 천',           desc: '빈민가에서 두르던 낡은 천' },
  { at: 1,  id: 'ribbon',    name: '붉은 머리끈',       desc: '꽁지머리를 묶은 붉은 끈' },
  { at: 3,  id: 'blindfold', name: '붉은 천 띠',        desc: '한쪽 눈을 가리는 붉은 천' },
  { at: 5,  id: 'robe',      name: '검은 겉옷',         desc: '붉은 단을 댄 검은 겉옷' },
  { at: 6,  id: 'scarf',     name: '붉은 목도리',       desc: '바람에 날리는 붉은 목도리' },
  { at: 8,  id: 'pin',       name: '금 머리 장식',      desc: '구슬이 달린 금빛 비녀' },
  { at: 10, id: 'cape',      name: '검붉은 망토',       desc: '등을 덮는 검붉은 망토' },
  { at: 13, id: 'crown',     name: '군주의 관',         desc: '대관원에서 쓴 진짜 왕관' },
];
const HERO_C = {
  hair: '#2a2d40', hairHi: '#3e4360', eye: '#c95c58',
  red: '#9c3a3a', redDark: '#6a2628', robe: '#141118', gold: '#c9a54a', rag: '#6e6252',
};
// 지금 가진 복장인지 (level = 깬 라운드 수)
const heroHas = (id, level) => OUTFITS.find(o => o.id === id).at <= level;

// 주인공: 흑수와 같은 검은 정사각형 몸 + 가운데에서 빛나는 붉은 눈 + 높이 묶은 꽁지머리
function drawKatsu(x, y, face, rank, o = {}) {
  const level = o.level !== undefined ? o.level : (rank === 4 ? 13 : save.stage);
  const has = id => heroHas(id, level);
  const C = HERO_C, w = 11, hh = 11;
  const t = tick * 0.12, wind = Math.sin(t) * 0.8;
  ctx.save();
  ctx.translate(x + 5.5, y + 11);
  ctx.scale(face || 1, 1);
  const L = -w / 2, R = w / 2, top = -hh;
  const sy = -Math.min(4.6, hh * 0.37);              // 아래를 감싸는 천의 윗선 (흑수의 목도리와 같은 높이)
  const wrap = has('robe') ? C.robe : C.rag;

  // ----- 뒤쪽: 망토, 꽁지머리, 천의 끝자락 -----
  if (has('cape')) vRibbon(C.redDark, L + 1, top + 2.5, L - 3, top + 5 + wind, L - 5.5, -0.6, 3, 2.2);
  // 꽁지머리: 뒤통수에서 묶어 뒤쪽으로 풍성하게 흘러내림 (세 가닥을 겹쳐 숱이 많아 보이게)
  // 두껍고 부드러운 꽁지머리: 뒤통수에서 등을 따라 아래로 길게 늘어짐 (끝이 둥근 덩어리 두 겹)
  const tipX = L - 2.2 + wind * 0.4, tipY = -1.4;
  vRibbon('#1f2131', L + 0.4, top + 3.2, L - 2.6, top + 6, tipX + 0.8, tipY + 0.4, 4, 3);                       // 아래 겹 (그늘)
  vCircle('#1f2131', tipX + 0.8, tipY + 0.4, 1.5);
  vRibbon(C.hair, L + 0.6, top + 1.8, L - 3.4, top + 4.4, tipX, tipY - 0.4, 5.2, 3.6);                           // 큰 머리 덩어리
  vCircle(C.hair, tipX, tipY - 0.4, 1.8);                                                                      // 둥근 끝
  vCurve(C.hairHi, 0.45, L - 0.4, top + 1.2, L - 3.6, top + 3.8, tipX - 1.2, tipY - 2);                         // 윤기
  // 천 끝자락 (목도리를 얻으면 두꺼운 붉은 끝자락 두 갈래 + 술 장식)
  const tw = Math.max(1.6, -sy * 0.55);
  if (has('scarf')) {
    vRibbon(C.redDark, L + 1, sy + 2.2, L - 2.6, sy + 3.2 - wind, L - 5, sy + 4.2 + wind * 0.8, tw * 0.9, tw * 0.6);
    vRibbon(C.red, L + 1, sy + 1.2, L - 3, sy + 0.4 + wind, L - 6.2, sy + 1.6 - wind, tw * 1.1, tw * 0.7);
    for (let k = -1; k <= 1; k++) vLine(C.redDark, 0.3, [L - 6.2, sy + 1.6 - wind + k * 0.45, L - 7.2, sy + 1.8 - wind + k * 0.6]);   // 끝자락 술
  } else vRibbon(wrap, L + 1, sy + 1.2, L - 2.5, sy + 0.4 + wind, L - 5, sy + 1.6 - wind, tw, 0.7);

  // ----- 몸 (흑수와 같은 검은 정사각형) -----
  vRound(HK.body, L, top, w, hh, 1.6);
  vRound(HK.shade, L, top, 1.6, hh, 1.2);
  vLine(HK.rim, 0.35, [L + 2, top + 0.5, R - 1, top + 0.5]);
  // 머리 위쪽을 덮는 머리숱 (뒤쪽으로 쓸어 넘긴 모양)
  vPath(C.hair, () => {
    ctx.moveTo(R - 0.4, top + 0.6);                                                  // 이마 위에서 시작
    ctx.quadraticCurveTo(R - 1, top - 1.8, 0, top - 1.9);                            // 둥글게 부푼 정수리
    ctx.quadraticCurveTo(L - 0.6, top - 1.8, L - 1.4, top + 1.6);                    // 뒤통수로 넘어감
    ctx.quadraticCurveTo(L - 1, top + 3.8, L + 0.8, top + 4);                        // 뒤통수 아래 (꽁지머리와 이어짐)
    ctx.quadraticCurveTo(L + 2.2, top + 1.6, R - 0.4, top + 1.2); ctx.closePath();
  });
  vCurve(C.hairHi, 0.4, R - 1.4, top - 0.6, 0, top - 1.4, L - 0.6, top + 0.8);      // 뒤로 넘긴 결의 윤기
  vCurve('rgba(0,0,0,0.25)', 0.3, R - 1.2, top + 0.6, 0, top - 0.2, L - 0.2, top + 2.4);
  // 머리를 묶은 끈 (처음엔 낡은 끈, 이후 붉은 끈)
  vRound(has('ribbon') ? C.red : '#4a4038', L - 1.6, top + 0.8, 1.8, 2.6, 0.7);
  if (has('pin')) { vLine(C.gold, 0.45, [L - 2.4, top + 3.6, L + 0.6, top - 1.6]); vCircle(C.gold, L + 0.7, top - 1.8, 0.5); }   // 금 비녀 (묶은 곳에 꽂음)
  if (has('crown')) {
    vPath(C.gold, () => { ctx.moveTo(-2.4, top + 0.2); ctx.lineTo(-2.4, top - 2); ctx.lineTo(-1.2, top - 0.9); ctx.lineTo(0, top - 2.6); ctx.lineTo(1.2, top - 0.9); ctx.lineTo(2.4, top - 2); ctx.lineTo(2.4, top + 0.2); ctx.closePath(); });
  }

  // ----- 아래를 감싸는 천 -----
  if (has('scarf')) {
    // 두꺼운 붉은 목도리: 위는 밝고 아래는 어두운 천, 감긴 주름, 짠 결, 앞쪽 매듭
    vRound(C.robe, L - 0.2, -1.2, w + 0.4, 1.4, 0.8);                                         // 아래로 살짝 보이는 검은 겉옷
    const sg = ctx.createLinearGradient(0, sy - 0.4, 0, -0.6);
    sg.addColorStop(0, '#b54a46'); sg.addColorStop(0.55, C.red); sg.addColorStop(1, '#5e2224');
    vRound(sg, L - 0.6, sy - 0.4, w + 1.2, -sy - 0.4, 1.8);
    ctx.save(); ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(L - 0.6, sy - 0.4, w + 1.2, -sy - 0.4, 1.8); else ctx.rect(L - 0.6, sy - 0.4, w + 1.2, -sy - 0.4); ctx.clip();
    for (let i = L - 3; i < R + 2; i += 1.3) vLine('rgba(40,10,12,0.09)', 0.16, [i, sy - 0.4, i + 1.2, -0.6]);   // 짠 결 (은은한 사선)
    vCurve('rgba(40,10,12,0.45)', 0.4, L - 0.6, sy + 1.4, 0, sy + 2.2, R + 0.6, sy + 1.2);       // 감긴 주름
    vCurve('rgba(255,210,200,0.22)', 0.35, L - 0.6, sy + 0.4, 0, sy + 1, R + 0.6, sy + 0.2);     // 윗단의 빛
    ctx.restore();
    vRound('#7e2c2e', R - 3.4, sy - 0.2, 2.2, -sy - 0.6, 0.8);                                // 매듭
    vLine('rgba(255,210,200,0.25)', 0.3, [R - 3, sy + 0.4, R - 2.6, -1.2]);
  } else {
    vRound(wrap, L - 0.5, sy, w + 1, -sy + 0.2, 1.8);
    vLine('rgba(255,255,255,0.1)', 0.35, [L + 0.6, sy + 0.6, R - 0.6, sy + 0.6]);
    vLine('rgba(0,0,0,0.25)', 0.45, [L + 0.4, sy + 2.3, R - 0.4, sy + 2.1]);
    if (has('robe')) vLine(C.red, 0.35, [L + 0.2, -0.5, R - 0.2, -0.5]);                     // 겉옷 아랫단의 붉은 선
  }

  // ----- 눈: 가운데에서 빛남. 붉은 천 띠를 얻으면 한쪽이 가려져 외눈 -----
  const blink = (tick % 210) < 6;
  const eyeY = -hh / 2 - 0.6, gap = Math.max(1.5, w * 0.17), eh = blink ? 0.25 : 0.9;
  ctx.save(); ctx.shadowColor = C.eye; ctx.shadowBlur = 4;
  if (has('blindfold')) vPath(C.eye, () => ctx.ellipse(gap + 0.4, eyeY + 1.2, 0.6, eh, 0, 0, Math.PI * 2));
  else for (const s2 of [-1, 1]) vPath(C.eye, () => ctx.ellipse(s2 * gap, eyeY, 0.6, eh, 0, 0, Math.PI * 2));
  ctx.restore();
  if (has('blindfold')) {
    // 앞쪽 위(이마)에서 뒤쪽 아래로 비스듬히 내려오는 천. 뒤쪽 눈을 덮음
    ctx.save(); ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(L, top, w, hh, 1.6); else ctx.rect(L, top, w, hh); ctx.clip();
    // 아래 겹 (조금 어둡고, 살짝 다른 각도)
    vPath('#7e2e30', () => { ctx.moveTo(R + 0.4, top + 1.2); ctx.lineTo(R + 0.4, top + 3.2); ctx.lineTo(L - 0.4, eyeY + 3.8); ctx.lineTo(L - 0.4, eyeY + 1.4); ctx.closePath(); });
    vLine('rgba(0,0,0,0.3)', 0.3, [R + 0.4, top + 3, L - 0.4, eyeY + 3.6]);
    // 위 겹
    vPath(C.red, () => { ctx.moveTo(R + 0.4, top - 0.4); ctx.lineTo(R + 0.4, top + 1.9); ctx.lineTo(L - 0.4, eyeY + 2.4); ctx.lineTo(L - 0.4, eyeY - 0.1); ctx.closePath(); });
    vLine('rgba(255,210,200,0.28)', 0.3, [R + 0.4, top - 0.1, L - 0.4, eyeY + 0.2]);                // 위쪽 가장자리의 빛
    vLine(C.redDark, 0.35, [R + 0.4, top + 1.7, L - 0.4, eyeY + 2.2]);                               // 두 겹 사이의 그늘
    ctx.restore();
    vRibbon('#7e2e30', L + 0.2, eyeY + 2.6, L - 1.4, eyeY + 3.8 + wind, L - 2.6, eyeY + 5.8 - wind, 1.4, 0.8);   // 뒤로 늘어진 끝 (두 갈래)
    vRibbon(C.red, L + 0.2, eyeY + 1.4, L - 1.8, eyeY + 2 + wind, L - 3.4, eyeY + 4 - wind, 1.4, 0.8);
  }

  if (o.flash) { ctx.globalAlpha = 0.6; vRound('#ffffff', L, top, w, hh, 1.6); ctx.globalAlpha = 1; }
  ctx.restore();
}

/* ----- 흑수 그리기 (매끄러운 선과 면) -----
   모두 같은 정사각형 몸 + 삿갓 + 목도리. 동물 특징은 귀·뿔·꼬리 같은 작은 부분에만.
   오른쪽을 보는 모습으로 그리고, 왼쪽을 볼 때는 좌우를 뒤집음.
   원점(0,0)은 발밑 가운데. 위로 갈수록 y가 작아짐. */
const HK = {
  body: '#26222b', shade: '#1b1820', rim: '#3d3745',          // 검은 옷
  hat: '#3b3229', hatDark: '#2a231d', straw: '#5d4f3f',          // 삿갓
  band: '#34303a', bandLine: '#4a4552',                          // 검은 붕대
  bone: '#bfb39a', metal: '#8d8f98', wood: '#5a4634', steel: '#a9adb5',
};
// 흑수마다: 목도리 색, 붕대 여부, 외눈 여부
const HK_STYLE = {
  ja:   { scarf: '#4a4752', bandage: true },
  chuk: { scarf: '#6b5f4a', bandage: false },
  in:   { scarf: '#6e4a33', bandage: true },
  myo:  { scarf: '#6a6670', bandage: false, oneEye: true },
  jin:  { scarf: '#3f5d70', bandage: false },
  sa:   { scarf: '#5f4775', bandage: true, oneEye: true },
  o:    { scarf: '#45454d', bandage: false },
  mi:   { scarf: '#d6ceb6', bandage: false },
  sin:  { scarf: '#5e4734', bandage: false },
  yu:   { scarf: '#5a3430', bandage: true, oneEye: true },
  sul:  { scarf: '#4a5540', bandage: true },
  hae:  { scarf: '#6e5054', bandage: false },
};
// 작은 그리기 도구
function vPath(fill, fn) { ctx.beginPath(); fn(); ctx.fillStyle = fill; ctx.fill(); }
function vLine(color, lw, pts) { ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); }
function vCurve(color, lw, x0, y0, cx, cy, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.stroke(); }
function vCircle(fill, x, y, r) { vPath(fill, () => ctx.arc(x, y, r, 0, Math.PI * 2)); }
function vRound(fill, x, y, w, h, r) { vPath(fill, () => { if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }); }

// 끝으로 갈수록 가늘어지는 리본 (목도리 끝자락용). 곡선을 따라 폭을 줄여 가며 면을 만듦
function vRibbon(color, x0, y0, cx, cy, x1, y1, w0, w1) {
  const n = 10, left = [], right = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    const dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx), dy = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
    const len = Math.hypot(dx, dy) || 1, wd = (w0 + (w1 - w0) * t) / 2;
    left.push([x - dy / len * wd, y + dx / len * wd]); right.push([x + dy / len * wd, y - dx / len * wd]);
  }
  ctx.beginPath(); ctx.moveTo(left[0][0], left[0][1]);
  left.forEach(p => ctx.lineTo(p[0], p[1]));
  ctx.quadraticCurveTo(x1 + (x1 - cx) * 0.08, y1 + (y1 - cy) * 0.08, right[n][0], right[n][1]);   // 둥근 끝
  for (let i = n; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
  ctx.closePath(); ctx.fillStyle = color; ctx.fill();
}
function drawExprEyes(expr, ex, ey, gap, col) {
  for (const s2 of [-1, 1]) {
    const x = ex + s2 * gap;
    if (expr === 'happy') { ctx.beginPath(); ctx.arc(x, ey + 0.5, 0.75, Math.PI * 1.15, Math.PI * 1.85); ctx.strokeStyle = col; ctx.lineWidth = 0.4; ctx.lineCap = 'round'; ctx.stroke(); }
    else if (expr === 'closed') vLine(col, 0.4, [x - 0.7, ey, x + 0.7, ey]);
    else if (expr === 'pout') vLine(col, 0.4, [x + s2 * 0.6, ey - 0.7, x - s2 * 0.5, ey, x + s2 * 0.6, ey + 0.7]);   // 찡그린 눈 > <
    else if (expr === 'surprised') vPath(col, () => ctx.ellipse(x, ey, 0.85, 1.25, 0, 0, Math.PI * 2));
  }
}
function drawHeuksu(h, ox, oy) {
  const d = HEUKSU[h.id], st = HK_STYLE[h.id];
  const w = d.w, hh = d.h, A = d.accent, id = h.id;
  const X = (ox !== undefined ? ox : h.x) + w / 2, Y = (oy !== undefined ? oy : h.y) + hh;
  const f = h.face || 1;
  const t = tick * 0.12 + w;
  const wind = Math.sin(t) * 0.8;                 // 목도리·꼬리가 흔들리는 정도
  ctx.save();
  ctx.translate(X, Y);
  ctx.scale(f, 1);
  if (h.squish) ctx.scale(1 + h.squish * 0.12, 1 - h.squish * 0.12);   // 꼬집으면 찌그러짐
  const L = -w / 2, R = w / 2, top = -hh;         // 몸의 왼쪽(등)·오른쪽(얼굴)·윗면

  if (h.down > 0) {
    // 쓰러짐: 몸을 눕히고 삿갓이 옆에 떨어짐
    vRound(HK.body, L - 2, -4, w + 4, 4, 1.5);
    vPath(HK.hat, () => { ctx.moveTo(R - 1, 0); ctx.lineTo(R + 4, -5); ctx.lineTo(R + 9, 0); ctx.closePath(); });
    ctx.restore();
    if (tick % 60 < 40) text('z', X + w / 2 + 2, Y - 10, 6, '#c8bcd8', 'left', false);
    return;
  }

  // ===== 1. 몸 뒤쪽: 꼬리, 휘날리는 목도리 끝 =====
  switch (id) {
    case 'ja':   vCurve(HK.shade, 0.6, L, -1.5, L - 4, -1 + wind, L - 7, -3); break;
    case 'chuk': vCurve(HK.shade, 0.8, L, -5, L - 3, -2, L - 3, 0); vCircle(A, L - 3, 0, 1.1); break;
    case 'in':   vCurve(HK.shade, 1, L, -3, L - 4, -2 + wind, L - 5, -7);
                 for (let i = 0; i < 3; i++) vCircle(A, L - 2 - i * 1.3, -2.6 - i * 1.4 + wind * 0.3 * i, 0.35); break;
    case 'myo':  vCircle('#cfc8bb', L - 0.6, -2.5, 1.6); break;
    case 'jin': {  // 용 꼬리: 몸에서 뻗어 나와 끝이 위로 말리고, 등에 지느러미 가시와 하늘빛 털 뭉치
      const tx1 = L - 6.5, ty1 = -6 + wind;
      vPath(HK.shade, () => { ctx.moveTo(L + 0.5, -0.6); ctx.quadraticCurveTo(L - 5, 0.4, tx1, ty1); ctx.quadraticCurveTo(L - 3.4, -2.6, L + 0.5, -3.8); ctx.closePath(); });
      for (let k = 1; k <= 3; k++) { const px0 = L - k * 1.7, py0 = -1.2 - k * 0.9 + wind * k * 0.25; vPath(A, () => { ctx.moveTo(px0 - 0.5, py0); ctx.lineTo(px0 - 0.2, py0 - 1.2); ctx.lineTo(px0 + 0.5, py0 - 0.1); ctx.closePath(); }); }
      for (let k = 0; k < 4; k++) vCurve(k % 2 ? '#a9d4ea' : A, 0.55, tx1, ty1, tx1 - 1.4 - k * 0.3, ty1 - 0.6 + k * 0.7, tx1 - 2.2 - k * 0.2, ty1 - 1.6 + k * 1.1 - wind * 0.4);
      break;
    }
    case 'sa':   vCurve(HK.shade, 0.6, L, -1, L - 5, 0 + wind, L - 6, -4); break;
    case 'sin':  ctx.beginPath(); ctx.moveTo(L, -2); ctx.quadraticCurveTo(L - 5, -1, L - 5, -6); ctx.arc(L - 3.6, -6.5, 1.4, Math.PI, Math.PI * 2.6);
                 ctx.strokeStyle = HK.shade; ctx.lineWidth = 0.7; ctx.stroke(); break;
    case 'yu':   for (let k = 0; k < 3; k++) vCurve(k === 1 ? '#6e2e2a' : A, 1, L, -6 + k * 1.6, L - 5, -7 + k * 2 + wind, L - 9 - k, -4 + k * 2.4 - wind); break;
    case 'sul':  vCurve(HK.shade, 1.1, L, -6, L - 3, -8 + wind * 1.5, L - 4, -10 + wind * 2); break;
    case 'hae':  ctx.beginPath(); ctx.arc(L - 1.4, -4, 1.1, 0, Math.PI * 1.6); ctx.strokeStyle = A; ctx.lineWidth = 0.5; ctx.stroke(); break;
  }
  // 목도리 끝자락 (등 뒤로 날림)
  const sy = -Math.min(4.6, hh * 0.37);        // 목도리 윗선: 몸 아래쪽을 두껍게 감쌈 (다리 없음, 작은 흑수는 조금 얇게)
  const tailLen = id === 'sa' ? 9 : id === 'jin' ? 7 : 5;
  const sw = Math.max(1.6, -sy * 0.55);                                // 끝자락 폭 (목도리 두께에 맞춤)
  vRibbon(st.scarf, L + 1, sy + 1.2, L - tailLen * 0.5, sy + 0.4 + wind, L - tailLen, sy + 1.6 - wind, sw, sw * 0.45);
  if (id === 'sa' || id === 'jin') {
    vRibbon(st.scarf, L + 1, sy + 2, L - tailLen * 0.45, sy + 3.2 - wind, L - tailLen * 0.85, sy + 4.4 + wind * 0.8, sw * 0.9, sw * 0.4);
  }
  // 묘의 대직검 (등에 비스듬히)
  if (id === 'myo') {
    ctx.save(); ctx.translate(L + 2, top + 2); ctx.rotate(0.55);      // 오른쪽 어깨 위로 손잡이, 칼날은 등 뒤 아래로
    vRound(HK.hatDark, -1, -6, 2.2, 5, 0.4);
    vRound('#3a3442', -2, -1.4, 4, 1, 0.3);
    const g = ctx.createLinearGradient(0, 0, 0, 12);
    g.addColorStop(0, '#2c2930'); g.addColorStop(0.5, '#4a4430'); g.addColorStop(1, A);
    vRound(g, -1.5, -0.6, 3, 12, 0.5);
    ctx.restore();
  }

  // ===== 2. 몸 (정사각형) =====
  vRound(HK.body, L, top, w, hh, 1.6);
  vRound(HK.shade, L, top, 1.6, hh, 1.2);                        // 등 쪽 그늘
  vLine(HK.rim, 0.35, [L + 2, top + 0.5, R - 1, top + 0.5]);      // 위쪽 테두리 빛
  if (id === 'jin') {
    // 은은한 광택 (위에서 아래로 살짝 밝아졌다 어두워짐)
    const gl = ctx.createLinearGradient(0, top, 0, 0);
    gl.addColorStop(0, 'rgba(160,210,235,0.10)'); gl.addColorStop(0.5, 'rgba(0,0,0,0)'); gl.addColorStop(1, 'rgba(0,0,0,0.15)');
    vRound(gl, L, top, w, hh, 1.6);
    // 등 쪽의 작은 비늘 무늬
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
      ctx.beginPath(); ctx.arc(L + 1.4 + c * 1.6 + (r % 2) * 0.8, top + 3.2 + r * 1.5, 0.75, 0, Math.PI);
      ctx.strokeStyle = 'rgba(127,180,210,0.15)'; ctx.lineWidth = 0.25; ctx.stroke();
    }
    if (h.cheek) drawCheekStretch(h.cheek);   // 늘어난 볼: 몸과 이어지게 몸 바로 다음에 그림
  }
  // 검은 붕대 (몸에 비스듬히 감김)
  if (st.bandage) {
    ctx.save(); ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(L, top, w, hh, 1.6); else ctx.rect(L, top, w, hh); ctx.clip();
    // 붕대: 몸 위쪽 모서리에 비스듬히 한 줄 (눈을 가리지 않게)
    vPath(HK.band, () => { ctx.moveTo(L, top + 2.6); ctx.lineTo(L + 3.6, top - 0.2); ctx.lineTo(L + 5, top - 0.2); ctx.lineTo(L, top + 4); ctx.closePath(); });
    vLine(HK.bandLine, 0.25, [L, top + 3.1, L + 4.2, top - 0.1]);
    ctx.restore();
  }
  // 몸 앞쪽 특징
  if (id === 'mi') { vRound(st.scarf, L - 0.5, sy + 0.4, w + 1, 4.2, 1.6); for (let i = 0; i <= w; i += 1.6) { vCircle(st.scarf, L + i, sy + 0.8 + (i % 3.2 < 1.6 ? 0 : 0.4), 1.2); vCircle('#c8c0a6', L + i + 0.8, sy + 2.9, 0.9); } }   // 두툼한 양털 목도리

  // ===== 3. 목도리 (목에 감김) =====
  if (id !== 'mi') {
    vRound(st.scarf, L - 0.5, sy, w + 1, -sy + 0.2, 1.8);                                    // 두꺼운 목도리가 몸 아래를 전부 감쌈
    vLine('rgba(255,255,255,0.14)', 0.35, [L + 0.6, sy + 0.6, R - 0.6, sy + 0.6]);          // 윗단의 빛
    vLine('rgba(0,0,0,0.22)', 0.45, [L + 0.4, sy + 2.3, R - 0.4, sy + 2.1]);               // 감긴 주름
    vRound('rgba(0,0,0,0.18)', R - 3.2, sy + 0.8, 1.8, -sy - 1, 0.6);                      // 매듭 그늘
    if (id === 'sul') vCircle(HK.steel, R - 2.2, sy + 1.4, 0.75);            // 목줄 고리
  }

  // ===== 4. 삿갓 =====
  const by = top + 0.6;                                  // 챙 높이
  const hw = w / 2 + 3.4;                                // 챙 반폭
  const hp = 3.4;                                        // 삿갓 높이 (낮고 납작하게)
  // 삿갓 위 장식 중 뒤에 그릴 것 (뿔·귀)
  switch (id) {
    case 'ja':  for (const s2 of [-1, 1]) { vCircle(HK.body, s2 * (hw - 2.2), by - 1.4, 1.5); vCircle('#5a5260', s2 * (hw - 2.2), by - 1.4, 0.75); } break;
    case 'chuk': for (const s of [-1, 1]) { vCurve(HK.bone, 1.1, s * 3, by - 1.8, s * 5.6, by - 2.4, s * 6, by - 4.8); } break;
    case 'in':  for (const s of [-1, 1]) vPath(HK.body, () => { ctx.moveTo(s * 2, by - 2.4); ctx.lineTo(s * 3.6, by - 4.8); ctx.lineTo(s * 4.6, by - 1.8); ctx.closePath(); }); break;
    case 'jin': for (const s of [-1, 1]) {
                  const hg = ctx.createLinearGradient(0, by - 2, 0, by - 7.4);
                  hg.addColorStop(0, '#4f7f9a'); hg.addColorStop(1, '#bfe2f2');
                  vLine(hg, 0.95, [s * 1.5, by - 2.4, s * 2.2, by - 4.6, s * 3, by - 6.4, s * 3.4, by - 7.3]);   // 큰 줄기
                  vLine(hg, 0.7, [s * 2.1, by - 4.3, s * 3.6, by - 5, s * 4.6, by - 5.1]);                     // 바깥 갈래
                  vLine(hg, 0.6, [s * 2.7, by - 5.8, s * 1.8, by - 6.9]);                                     // 안쪽 갈래
                  vLine(hg, 0.5, [s * 3.5, by - 4.95, s * 4, by - 6]);                                        // 작은 끝 갈래
                  vCircle('#d8eef8', s * 3.4, by - 7.3, 0.35); vCircle('#d8eef8', s * 4.6, by - 5.1, 0.3);
                } break;
    case 'o':   for (const s of [-1, 1]) vPath(HK.body, () => { ctx.moveTo(s * 1.6, by - 2.6); ctx.lineTo(s * 2.5, by - 5.2); ctx.lineTo(s * 3.6, by - 2.2); ctx.closePath(); }); break;
    case 'sin': for (const s of [-1, 1]) vCircle('#6e5644', s * (hw - 1.5), by + 1, 1); break;
    case 'hae': for (const s of [-1, 1]) vPath('#7a5a5e', () => { ctx.moveTo(s * 2.5, by - 2.4); ctx.lineTo(s * 4.2, by - 4); ctx.lineTo(s * 4.8, by - 1.8); ctx.closePath(); }); break;
  }
  // 삿갓 본체: 원뿔 모양, 짚 결, 해진 챙
  vPath(HK.hat, () => { ctx.moveTo(-hw, by + 0.6); ctx.quadraticCurveTo(-hw * 0.45, by - 1.6, 0, by - hp); ctx.quadraticCurveTo(hw * 0.45, by - 1.6, hw, by + 0.6); ctx.quadraticCurveTo(0, by - 0.2, -hw, by + 0.6); });
  for (let i = -3; i <= 3; i++) vLine(HK.straw, 0.25, [0, by - hp + 0.3, i * hw / 3.3, by + 0.1 - Math.abs(i) * 0.1]);
  vLine(HK.hatDark, 0.5, [-hw + 0.3, by + 0.5, hw - 0.3, by + 0.5]);
  for (let i = -hw + 1.5; i < hw; i += 2.3) vLine(HK.hatDark, 0.3, [i, by + 0.6, i + 0.4, by + 1.4]);   // 해진 챙 끝
  vCircle(HK.hatDark, 0, by - hp + 0.2, 0.55);
  // 삿갓 장식 (앞쪽)
  const cord = id === 'o' ? HK.metal : A;
  if (id !== 'jin') vLine(cord, id === 'o' ? 0.8 : 0.4, [-hw * 0.6, by - 0.6, hw * 0.6, by - 0.6]);   // 삿갓 끈 (진은 없음)    // 오는 철판, 나머지는 색 끈
  switch (id) {
    case 'chuk': for (const s of [-1, 1]) { vLine('#4a4035', 0.3, [s * (hw - 1.2), by + 0.6, s * (hw - 1.2), by + 3.6]); vPath(A, () => { ctx.moveTo(s * (hw - 1.2), by + 4.6); ctx.lineTo(s * (hw - 1.9), by + 3.5); ctx.lineTo(s * (hw - 0.5), by + 3.5); ctx.closePath(); }); } break;
    case 'myo':  for (const s of [-1, 1]) { vRound('#1d1a21', s * (hw - 1.6) - 0.9, by, 1.8, 5, 0.8); vRound(A, s * (hw - 1.6) - 0.9, by + 3.4, 1.8, 2.6, 0.8); } break;   // 늘어진 토끼 귀 장식
    case 'mi':   for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * (hw - 1.6), by + 0.8, 1.6, 0, Math.PI * 2); ctx.strokeStyle = A; ctx.lineWidth = 0.9; ctx.stroke(); vCircle(A, s * (hw - 1.6) + s * 0.4, by + 1.2, 0.5); } break;   // 말린 양 뿔
    case 'yu':   for (let k = -2; k <= 2; k++) vPath(k % 2 ? '#6e2e2a' : A, () => { ctx.moveTo(k * 1 - 0.8, by - hp + 0.6); ctx.quadraticCurveTo(k * 1.5, by - hp - 2.4 - (2 - Math.abs(k)) * 0.9, k * 1.2 + 0.8, by - hp + 0.6); ctx.closePath(); }); break;   // 붉은 깃털 볏
    case 'sul':  for (const s of [-1, 1]) vRound('#1d1a21', s * (hw - 2) - 1, by, 2, 4.4, 1); break;   // 늘어진 개 귀
    case 'jin': { // 챙 앞쪽에 매달린 하늘빛 옥구슬과 술
      const bx2 = -hw + 1.6, swing = Math.sin(t * 0.8) * 0.4;   // 삿갓 뒤쪽 챙에 매달림
      vLine('#4a5a66', 0.25, [bx2, by + 0.6, bx2 + swing, by + 2.6]);
      ctx.save(); ctx.shadowColor = '#bfe2f2'; ctx.shadowBlur = 3; vCircle('#9fd0e8', bx2 + swing, by + 3.1, 0.65); ctx.restore();
      vCircle('#e8f6fc', bx2 + swing - 0.2, by + 2.9, 0.2);
      vLine(A, 0.3, [bx2 + swing, by + 3.7, bx2 + swing - 0.3, by + 5]); vLine(A, 0.3, [bx2 + swing, by + 3.7, bx2 + swing + 0.3, by + 5]);
      break;
    }
  }

  // ===== 5. 얼굴: 삿갓 그늘 속에서 빛나는 눈 =====
  vRound('rgba(0,0,0,0.3)', L + 0.5, top + 0.9, w - 1, 1.4, 0.7);       // 삿갓 그늘
  const blink = ((tick + id.length * 41) % 230) < 6;
  const eyeY = -hh / 2 - 0.6, eyeX = 0;                                 // 눈: 몸 정가운데
  const gap = Math.max(1.5, w * 0.17);
  ctx.save();
  ctx.shadowColor = A; ctx.shadowBlur = 4;
  const eh = blink ? 0.25 : (id === 'jin' ? 1.05 : 0.9);
  const eyeCol = A;
  if (h.expr) drawExprEyes(h.expr, eyeX, eyeY, gap, eyeCol);
  else if (st.oneEye) vPath(eyeCol, () => ctx.ellipse(eyeX, eyeY, 0.65, eh, 0, 0, Math.PI * 2));
  else for (const s2 of [-1, 1]) vPath(eyeCol, () => ctx.ellipse(eyeX + s2 * gap, eyeY, id === 'jin' ? 0.75 : 0.6, eh, 0, 0, Math.PI * 2));
  ctx.restore();
  if (id === 'jin') {
    vCurve(A, 0.35, R - 0.3, eyeY + 0.6, R + 3, eyeY + wind * 0.5, R + 5, eyeY + 2.4 + wind);           // 용 수염
    vCurve(A, 0.35, R - 0.3, eyeY + 1.2, R + 2.4, eyeY + 2.2, R + 3.6, eyeY + 4.4 + wind * 0.6);
  }
  if (id === 'hae') { vRound(A, -1.4, eyeY + 1.3, 2.8, 1.7, 0.8); vCircle('#6a4a50', -0.6, eyeY + 2.15, 0.3); vCircle('#6a4a50', 0.6, eyeY + 2.15, 0.3); }   // 돼지 코 (눈 아래 가운데)

  // ===== 6. 무기 (몸 앞쪽) =====
  const hx = R + 0.8, hy = -4;
  switch (id) {
    case 'ja':   vLine(HK.steel, 0.5, [hx, hy, hx + 2.6, hy - 0.8]); break;
    case 'chuk': vLine(HK.wood, 0.9, [hx, hy - 1, hx + 0.6, hy + 2.5]);                                         // 가시 철퇴
                 vCircle('#3d3843', hx + 0.8, hy + 4, 2);
                 for (let a = 0; a < 6; a++) vLine(HK.steel, 0.4, [hx + 0.8 + Math.cos(a) * 1.8, hy + 4 + Math.sin(a) * 1.8, hx + 0.8 + Math.cos(a) * 2.8, hy + 4 + Math.sin(a) * 2.8]); break;
    case 'in':   vLine(HK.steel, 0.5, [hx, hy, hx + 1.2, hy - 5]); vLine(HK.steel, 0.5, [hx - 1, hy + 0.5, hx + 2.6, hy - 3]); break;
    case 'jin': { const oy2 = top + 1.5 + Math.sin(t * 0.7) * 1.0;                                             // 여의주: 어깨 뒤 위쪽에 둥실 떠 있음
                  const hx = L - 9.2;
                  ctx.save(); ctx.shadowColor = '#bfe2f2'; ctx.shadowBlur = 5;
                  const g = ctx.createRadialGradient(hx + 2.4, oy2 - 0.6, 0.2, hx + 3, oy2, 2);
                  g.addColorStop(0, '#f4fbff'); g.addColorStop(1, '#94c2da');
                  vCircle(g, hx + 3, oy2, 1.8); ctx.restore();
                  ctx.beginPath(); ctx.arc(hx + 3, oy2, 2.6 + Math.sin(t) * 0.25, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(191,226,242,0.35)'; ctx.lineWidth = 0.3; ctx.stroke();   // 빛무리
                  ctx.beginPath(); ctx.arc(hx + 3, oy2, 0.9, t, t + Math.PI * 1.2); ctx.strokeStyle = 'rgba(90,150,185,0.7)'; ctx.lineWidth = 0.35; ctx.stroke();               // 안쪽 소용돌이
                  vCircle('#ffffff', hx + 2.4, oy2 - 0.7, 0.35);
                  if ((tick % 90) < 12) { const sp = (tick % 90) / 12; vLine('rgba(255,255,255,0.8)', 0.25, [hx + 4.6 - sp, oy2 - 2, hx + 4.6 + sp, oy2 - 2]); vLine('rgba(255,255,255,0.8)', 0.25, [hx + 4.6, oy2 - 2 - sp, hx + 4.6, oy2 - 2 + sp]); }   // 반짝
                  break; }
    case 'sa':   vLine('#3a3040', 0.5, [hx + 0.6, top - 1, hx + 0.6, 0]);                                          // 긴 창
                 vPath(A, () => { ctx.moveTo(hx + 0.6, top - 5.4); ctx.lineTo(hx + 1.6, top - 3.4); ctx.lineTo(hx + 0.9, top - 2.8); ctx.lineTo(hx + 1.4, top - 1.2); ctx.lineTo(hx + 0.1, top - 1); ctx.closePath(); }); break;
    case 'myo':  break;
    case 'o':    vLine(HK.wood, 0.55, [hx + 0.6, top - 1, hx + 0.6, 0]);                                           // 월도
                 vPath(HK.steel, () => { ctx.moveTo(hx + 0.6, top - 1); ctx.quadraticCurveTo(hx + 3.6, top - 2.6, hx + 2.4, top - 5.6); ctx.quadraticCurveTo(hx + 1.5, top - 3.2, hx + 0.6, top - 3); ctx.closePath(); }); break;
    case 'mi':   vLine(HK.wood, 0.8, [hx - 0.5, hy - 0.5, hx + 3, hy - 0.5]); vLine(HK.wood, 0.8, [hx + 0.6, hy - 0.5, hx + 0.6, hy + 1.6]); break;   // 톤파
    case 'sin':  vLine('#5a3e28', 0.7, [L - 4, sy + 2.4, R + 3.4, sy - 1.6]); vCircle('#c8a050', L - 4, sy + 2.4, 0.6); vCircle('#c8a050', R + 3.4, sy - 1.6, 0.6); break;   // 비스듬히 든 긴 봉
    case 'yu':   vLine('#4a3a30', 0.7, [hx, hy, hx + 0.8, hy - 1.6]);                                             // 혈염도 (불이 붙으면 칼날이 생김)
                 if (h.burnT > 0) { ctx.save(); ctx.shadowColor = '#d0503a'; ctx.shadowBlur = 5; vLine(tick % 6 < 3 ? '#c8503e' : '#d8884a', 0.9, [hx + 0.8, hy - 1.6, hx + 2.8, hy - 7]); ctx.restore(); } break;
    case 'sul':  vLine(HK.steel, 0.45, [hx, hy, hx + 2, hy - 1.5, hx + 3, hy - 0.5]); break;
    case 'hae':  vLine(HK.wood, 0.7, [hx + 0.5, top + 1, hx + 0.5, 0]); for (let k = 0; k < 4; k++) vLine(HK.metal, 0.35, [hx - 0.6 + k * 0.8, top + 1, hx - 0.6 + k * 0.8, top - 0.6]); break;
  }

  // 맞았을 때 하얗게 번쩍임
  if (h.hurtT > 0) { ctx.globalAlpha = 0.6; vRound('#ffffff', L, top, w, hh, 1.6); ctx.globalAlpha = 1; }
  // 공격 궤적
  if (h.atkFx > 0) {
    ctx.globalAlpha = h.atkFx / 10 * 0.8;
    ctx.beginPath(); ctx.arc(R, top + hh / 2, 6, -1.1, 1.1); ctx.strokeStyle = '#e8e0d0'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// 미니보스: 원래 모양을 발밑 기준으로 크게 키워서 그리고, 왕관·'!' 표시·남은 시간 막대를 더함
function drawMiniboss(e) {
  const M = e.mb, k = M.def.k, d = ENEMY[e.type];
  const fx = cxOf(e), fy = e.y + e.h;                          // 발밑 가운데 (확대 기준점)
  const p = Object.assign({}, e, { mb: null, w: d.w, h: d.h, x: fx - d.w / 2, y: fy - d.h, hp: e.maxHp, wind: M.state === 'tell' ? 1 : e.wind });
  ctx.save(); ctx.translate(fx, fy); ctx.scale(k, k); ctx.translate(-fx, -fy);
  drawEnemy(p);
  ctx.restore();
  if (e.spawnT > 0) return;
  // 왕관 (미니보스 표시)
  const cy = e.y - 5 + Math.sin(tick * 0.08);
  vPath('#ffd84a', () => { ctx.moveTo(fx - 5, cy + 3); ctx.lineTo(fx - 5, cy - 1); ctx.lineTo(fx - 2.5, cy + 1); ctx.lineTo(fx, cy - 2.5); ctx.lineTo(fx + 2.5, cy + 1); ctx.lineTo(fx + 5, cy - 1); ctx.lineTo(fx + 5, cy + 3); ctx.closePath(); });
}
function drawEnemy(e) {
  if (e.hidden) return;                                            // 암살자가 연기 속에 숨은 동안
  if (e.mb) return drawMiniboss(e);
  if (e.type === 'goblin') return drawGoblin(e);
  if (e.giantK && !e.proxy) {                                      // 거대 정예: 원래 모양을 발밑 기준으로 키워서 그림
    const d = ENEMY[e.type], fx = cxOf(e), fy = e.y + e.h;
    const p = Object.assign({}, e, { proxy: true, w: d.w, h: d.h, x: fx - d.w / 2, y: fy - d.h });
    ctx.save(); ctx.translate(fx, fy); ctx.scale(e.giantK, e.giantK); ctx.translate(-fx, -fy);
    drawEnemy(p);
    ctx.restore();
    return;
  }
  const d = ENEMY[e.type];
  if (e.stunT > 0) for (let k = 0; k < 3; k++) { const a = tick * 0.15 + k * 2.1; text('✦', cxOf(e) + Math.cos(a) * 6, e.y - 9 + Math.sin(a) * 2, 5, '#ffe066', 'center', false); }
  const x = Math.round(e.x), y = Math.round(e.y), w = e.w, h = e.h;
  if (e.spawnT > 0) {
    ctx.globalAlpha = 0.5; px(x + w / 2 - 1, y - 16 + e.spawnT % 6, 2, h + 16, '#ffe6a8'); ctx.globalAlpha = 1;
    if (Math.floor(e.spawnT / 3) % 2) return;
    ctx.globalAlpha = 0.6;
  }
  const flash = e.hurtT > 0;
  const warn = (e.wind > 0 || e.state === 'tell' || e.state === 'aim' || (e.pat && e.pat.tell > 0)) && tick % 6 < 3;
  const col = flash ? '#fff' : warn ? '#ff9a8a' : d.color;
  const dark = flash ? '#fff' : d.dark;
  const look = clamp(Math.sign(cxOf(katsu) - cxOf(e)), -1, 1);
  switch (e.type) {
    case 'slime': {
      const air = !e.onGround, sw = air ? w - 2 : w, sh = air ? h + 1 : h, sx = x + (w - sw) / 2, sy = y + (h - sh);
      blob(sx, sy, sw, sh, col); px(sx + 1, sy + sh - 1, sw - 2, 1, dark); px(sx + 2, sy + 2, 2, 1, '#d2ffc8');
      enemyEyes(sx + sw / 2, sy + 3, look, 2, false); break;
    }
    case 'thief':
      px(x, y, w, h, col); px(x, y, w, 3, '#3a3048'); px(x, y + 4, w, 2, '#2a2034');
      px(x + w / 2 + look * 2 - 2, y + 4, 1, 1, '#ffe8a0'); px(x + w / 2 + look * 2 + 1, y + 4, 1, 1, '#ffe8a0');
      px(look > 0 ? x + w : x - 2, y + 6, 2, 1, '#d0d8e0'); break;
    case 'bat': {
      const up = Math.sin(tick * 0.4) > 0;
      px(x - 3, y + (up ? 0 : 3), 3, 2, dark); px(x + w, y + (up ? 0 : 3), 3, 2, dark);
      blob(x, y, w, h, col); enemyEyes(x + w / 2, y + 2, look, 2, false); px(x + w / 2 - 1, y + h - 1, 1, 1, '#fff'); break;
    }
    case 'spear': {
      px(x, y, w, h, col); px(x, y + h - 2, w, 2, dark);
      px(x - 1, y, w + 2, 3, '#8a8f9a'); px(x + w / 2 - 1, y - 2, 2, 2, '#e05a4a');
      enemyEyes(x + w / 2, y + 5, look, 2, true);
      const fx = e.face > 0 ? x + w + 1 : x - 2;
      if (e.wind > 0 && e.wind < 5) px(e.face > 0 ? x + w : x - 9, y + 7, 9, 1, '#c8b890');
      else { px(fx, y - 3, 1, 14, '#a89870'); px(fx, y - 4, 1, 2, '#e8eef7'); }
      break;
    }
    case 'shield': {
      px(x, y, w, h, col); px(x, y + h - 2, w, 2, dark); px(x - 1, y, w + 2, 3, '#7a7f8a');
      enemyEyes(x + w / 2, y + 5, look, 2, true);
      const sx = e.face > 0 ? x + w - 1 : x - 3;
      px(sx, y + 2, 4, 10, flash ? '#fff' : '#d8c070'); px(sx + 1, y + 3, 2, 8, '#a08030'); px(sx + 1, y + 6, 2, 1, '#e8e0b0');
      break;
    }
    case 'archer': {
      px(x, y, w, h, col); px(x, y, w, 4, dark); px(x, y + h - 2, w, 2, dark);
      enemyEyes(x + w / 2, y + 5, look, 2, false);
      const fx = e.face > 0 ? x + w + 1 : x - 2;
      px(fx, y + 3, 1, 1, '#c09050'); px(fx + e.face, y + 4, 1, 5, '#c09050'); px(fx, y + 9, 1, 1, '#c09050'); px(fx, y + 4, 1, 5, 'rgba(255,255,255,0.5)');
      break;
    }
    case 'knight': case 'captain': {
      px(x, y, w, h, col); px(x, y + h - 3, w, 3, dark);
      px(x - 1, y + 6, 3, 3, dark); px(x + w - 2, y + 6, 3, 3, dark);
      px(x + 2, y + 4, w - 4, 4, '#2a2e3a');
      px(x + w / 2 + look * 2 - 3, y + 5, 2, 2, '#ffdf6a'); px(x + w / 2 + look * 2 + 1, y + 5, 2, 2, '#ffdf6a');
      px(x + w / 2 - 1, y - 3, 2, 3, e.type === 'captain' ? '#ff5a4a' : '#4a8ad0');
      if (e.type === 'captain') { px(x + 2, y - 1, w - 4, 1, '#ffd84a'); px(look > 0 ? x - 3 : x + w, y + 4, 3, h - 6, '#7a1a2a'); }
      px(e.face > 0 ? x + w + 1 : x - 3, y - 2, 2, 14, '#cfd6e0');
      break;
    }
    case 'assassin': {
      px(x, y, w, h, col); px(x, y, w, 4, '#1a1a2a'); px(x - 1, y + 2, w + 2, 1, '#8a2a3a');
      px(x + w / 2 + look * 2 - 2, y + 3, 2, 1, '#ff4a6a'); px(x + w / 2 + look * 2 + 1, y + 3, 2, 1, '#ff4a6a');
      px(look > 0 ? x - 3 : x + w, y + 3 + Math.round(Math.sin(tick * 0.3)), 3, 1, '#8a2a3a');
      break;
    }
    case 'boss': {
      px(look > 0 ? x - 4 : x + w, y + 6, 4, h - 6, flash ? '#fff' : '#8a1a2a');
      px(x, y, w, h, col); px(x, y + h - 3, w, 3, dark); px(x + 1, y + 1, 4, 1, 'rgba(255,255,255,0.25)');
      if (e.phase === 1) { px(x + 1, y + 10, w - 2, 8, flash ? '#fff' : '#6a7080'); px(x + 1, y + 10, w - 2, 1, '#9aa0b0'); }   // 갑옷
      px(x + 4, y - 3, w - 8, 3, '#c9a54a');
      px(x + 4, y - 6, 2, 3, '#c9a54a'); px(x + w / 2 - 1, y - 7, 2, 4, '#c9a54a'); px(x + w - 6, y - 5, 2, 2, '#c9a54a');
      px(x + w / 2 - 1, y - 2, 2, 1, '#5ac8ff');
      const ex = x + w / 2 + look * 3, ec = e.phase === 3 ? '#ffe04a' : '#ff4a4a';
      px(ex - 7, y + 4, 4, 3, ec); px(ex + 3, y + 4, 4, 3, ec);
      px(ex - 7, y + 2, 4, 1, '#140c18'); px(ex + 3, y + 2, 4, 1, '#140c18');
      for (let i = 0; i < 5; i++) px(x + 6 + i * 3, y + 20, 2, 2, '#f4f0ff');
      break;
    }
  }
  ctx.globalAlpha = 1;
  if (e.type !== 'boss' && e.hp < e.maxHp && e.spawnT <= 0) { px(x, y - 5, w, 1, '#3a1a1a'); px(x, y - 5, Math.max(1, w * e.hp / e.maxHp), 1, '#ff5a5a'); }
}

/* ---------- 25. 배경과 맵 그리기 ---------- */
function drawSilhouette(kind, layer, it, x, base, c) {
  switch (kind) {
    case 'house': case 'stall':
      px(x, base - it.h, it.w, it.h, c); tri(x - 2, base - it.h - 7, it.w + 4, 7, c);
      if (it.lit > 0.45) px(x + 3, base - it.h + 5, 2, 2, layer === 'far' ? '#6a5040' : '#e8b04a');
      if (kind === 'stall' && layer === 'near') { for (let i = 0; i < it.w; i += 4) px(x + i, base - it.h, 2, 3, '#8a3a3a'); }
      break;
    case 'tree':
      px(x + it.w / 2 - 1, base - it.h * 0.3, 3, it.h * 0.3, c);
      tri(x, base - it.h, it.w, Math.round(it.h * 0.55), c); tri(x - 3, base - it.h * 0.65, it.w + 6, Math.round(it.h * 0.5), c); break;
    case 'mount': tri(x - it.w, base - it.h * 1.6, it.w * 3, Math.round(it.h * 1.6), c); break;
    case 'castle':
      px(x, base - it.h, it.w, it.h, c); for (let k = 0; k < it.w; k += 4) px(x + k, base - it.h - 3, 2, 3, c);
      if (it.lit > 0.6) px(x + it.w / 2 - 1, base - it.h + 8, 2, 4, '#e8b04a'); break;
    case 'palace':
      px(x, base - it.h, it.w, it.h, c); tri(x - 1, base - it.h - 12, it.w + 2, 12, c);
      px(x + it.w / 2, base - it.h - 18, 1, 6, c); px(x + it.w / 2 + 1, base - it.h - 18, 4, 2, '#7a2a3a');
      if (it.lit > 0.5) px(x + it.w / 2 - 1, base - it.h + 10, 2, 3, '#e8b04a'); break;
  }
}
// 테마별 떠다니는 분위기 입자 (화면 기준, 시간에 따라 정해지는 위치라 따로 저장하지 않음)
const AMBIENT = {
  forest: 'firefly', garden: 'firefly', throne: 'ember', plaza: 'ember', sewer: 'drip', moat: 'drip', cave: 'drip',
  rampart: 'snow', rooftop: 'snow', slum: 'petal', market: 'petal', bridge: 'leaf', prison: 'dust',
};
function drawAmbient(kind) {
  if (!kind) return;
  for (let k = 0; k < 18; k++) {
    const r1 = hash2(k, 7), r2 = hash2(k, 13), sp = 0.3 + r2 * 0.5;
    let x, y, c, sz = 1, a = 0.8;
    switch (kind) {
      case 'firefly': x = (r1 * W + Math.sin(tick * 0.01 * sp + k) * 24) % W; y = 40 + r2 * 120 + Math.cos(tick * 0.013 + k * 2) * 10; c = '#d8f08a'; a = 0.35 + 0.45 * Math.max(0, Math.sin(tick * 0.04 + k * 3)); sz = 1.4; break;
      case 'ember':   y = H - ((tick * sp * 0.6 + r1 * H * 3) % (H + 20)); x = (r2 * W + Math.sin(tick * 0.02 + k) * 10) % W; c = k % 2 ? '#ffb04a' : '#ff7a3a'; a = 0.6; break;
      case 'drip':    x = r1 * W; y = ((tick * (1.2 + r2) + r2 * 400) % (H + 40)) - 20; c = '#7aa8b8'; a = 0.5; sz = 1; break;
      case 'snow':    y = ((tick * sp * 0.5 + r1 * H * 4) % (H + 10)) - 5; x = (r2 * W + Math.sin(tick * 0.015 + k) * 14 + tick * 0.1) % W; c = '#e8eef8'; a = 0.55; sz = 1.3; break;
      case 'petal':   y = ((tick * sp * 0.35 + r1 * H * 4) % (H + 10)) - 5; x = (r2 * W - tick * 0.2 * sp + W * 4) % W; c = '#e8a0b4'; a = 0.5; sz = 1.3; break;
      case 'leaf':    y = ((tick * sp * 0.4 + r1 * H * 4) % (H + 10)) - 5; x = (r2 * W - tick * 0.3 * sp + W * 4) % W; c = '#a8884a'; a = 0.55; sz = 1.4; break;
      case 'dust':    x = (r1 * W + tick * 0.05 * sp) % W; y = (r2 * H + Math.sin(tick * 0.01 + k) * 6) % H; c = '#c8bca8'; a = 0.25; break;
    }
    ctx.globalAlpha = a; vCircle(c, x, y, sz); ctx.globalAlpha = 1;
  }
}
// 멀리 보이는 대관원: 라운드가 진행될수록 커지고 가까워짐
function drawFarPalace(cam, horizon) {
  const prog = clamp((world.kind === 'stage' ? world.idx : save.stage) / 12, 0, 1);
  const sc = 0.5 + prog * 0.9, cx = W * 0.72 - cam.x * 0.04, by = horizon + 6;
  ctx.save(); ctx.translate(cx, by); ctx.scale(sc, sc);
  const c = 'rgba(30,22,40,0.55)';
  vRound(c, -30, -30, 60, 30, 1);
  for (const [x, w, h] of [[-44, 14, 44], [30, 14, 44], [-10, 20, 62]]) {
    vRound(c, x, -h, w, h, 1);
    vPath(c, () => { ctx.moveTo(x - 4, -h); ctx.quadraticCurveTo(x + w / 2, -h - 12, x + w + 4, -h); ctx.closePath(); });
  }
  vPath('rgba(255,210,120,0.55)', () => { ctx.moveTo(-2, -76); ctx.lineTo(0, -82); ctx.lineTo(2, -76); ctx.closePath(); });
  for (const x of [-38, 36, -2]) vRound('rgba(255,200,110,0.45)', x, -22, 3, 4, 0.5);
  ctx.restore();
}
function drawBackground() {
  const th = world.theme, cam = world.cam, m = world.map;
  const amb = world.kind === 'hub' ? 'petal' : AMBIENT[world.stage ? world.stage.theme : ''];
  if (th.inside) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a080c'); g.addColorStop(1, th.inside);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 벽돌 무늬 (멀리 있는 벽처럼 천천히 움직임)
    const ox = -(cam.x * 0.5) % 16, oy = -(cam.y * 0.5) % 8;
    for (let y = oy - 8; y < H; y += 8) for (let x = ox - 16 + ((Math.floor((y - oy) / 8) & 1) ? 8 : 0); x < W; x += 16) px(x, y, 15, 7, th.brick);
    if (th.bars) for (let x = -(cam.x * 0.5) % 40; x < W; x += 40) { px(x, 0, 2, H, '#2e2832'); px(x + 6, 0, 2, H, '#2e2832'); }
    // 천장에서 내려오는 빛줄기
    ctx.globalAlpha = th.carpet ? 0.09 : 0.05;
    for (let i = 0; i < 4; i++) { const lx = ((i * 97 - cam.x * 0.3) % (W + 80) + W + 80) % (W + 80) - 40; vPath('#ffe6a0', () => { ctx.moveTo(lx, 0); ctx.lineTo(lx + 22, 0); ctx.lineTo(lx + 60, H); ctx.lineTo(lx + 20, H); ctx.closePath(); }); }
    ctx.globalAlpha = 1;
    // 벽에 걸린 횃불 (일렁이는 빛)
    for (let i = -1; i < 4; i++) {
      const tx = ((-cam.x * 0.5) % 120 + 120) % 120 + i * 120, ty = 60 - ((cam.y * 0.5) % 60);   // 120픽셀마다 하나씩, 벽과 함께 천천히 움직임
      if (tx < -20 || tx > W + 20) continue;
      const fl = 0.5 + Math.sin(tick * 0.2 + i * 2) * 0.12;
      glow(tx, ty, 26, 'rgba(255,150,70,A)', fl * 0.4);
      vRound('#3a2a20', tx - 1, ty, 2, 8, 0.5);
      vPath(tick % 6 < 3 ? '#ff9a40' : '#ffc060', () => { ctx.moveTo(tx - 2.5, ty); ctx.quadraticCurveTo(tx, ty - 8 - Math.sin(tick * 0.3 + i) * 1.5, tx + 2.5, ty); ctx.closePath(); });
    }
    drawAmbient(amb);
    return;
  }
  // 하늘: 부드러운 그러데이션
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, th.sky[0]); g.addColorStop(0.55, th.sky[1]); g.addColorStop(1, th.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (th.stars) for (const s of world.deco.stars) if ((tick * 0.02 + s.b * 10) % 6 < 5) { ctx.globalAlpha = 0.5 + s.b * 0.5; vCircle(s.b > 0.7 ? '#fff6e0' : '#a89cb8', s.x, s.y, s.b > 0.8 ? 0.8 : 0.5); ctx.globalAlpha = 1; }
  if (th.moon) { glow(258, 24, 40, 'rgba(240,228,190,A)', 0.25); vCircle('#efe3c2', 258, 24, 8); vCircle('rgba(210,196,160,0.7)', 255, 22, 1.6); vCircle('rgba(210,196,160,0.6)', 261, 27, 1.1); }
  else glow(70, 30, 60, 'rgba(255,230,190,A)', 0.12);
  // 천천히 흘러가는 구름
  for (let k = 0; k < 5; k++) {
    const cx = ((k * 83 + tick * 0.05 * (1 + k * 0.2) - cam.x * 0.05) % (W + 120) + W + 120) % (W + 120) - 60, cy = 18 + k * 13;
    ctx.globalAlpha = 0.18;
    vPath(th.sky[2], () => { ctx.ellipse(cx, cy, 30 + k * 4, 5, 0, 0, Math.PI * 2); ctx.ellipse(cx + 14, cy - 3, 16, 5, 0, 0, Math.PI * 2); });
    ctx.globalAlpha = 1;
  }
  // 산·건물 실루엣: 카메라 높이에 따라 살짝 위아래로 움직임
  const maxY = Math.max(1, m.h * T - H);
  const base = 150 + (maxY - cam.y) * 0.08;
  drawFarPalace(cam, base - 40);
  for (const [layer, factor, color] of [['far', 0.15, th.far], ['near', 0.35, th.near]]) {
    const off = cam.x * factor;
    for (const it of world.deco[layer]) {
      const x = Math.round(it.x - off);
      if (x > W + 30 || x + it.w < -30) continue;
      drawSilhouette(th.deco, layer, it, x, base + (layer === 'near' ? 10 : 0), color);
    }
    if (layer === 'far') {   // 먼 실루엣과 가까운 실루엣 사이의 안개
      const mg = ctx.createLinearGradient(0, base - 30, 0, base + 10);
      mg.addColorStop(0, 'rgba(200,190,220,0)'); mg.addColorStop(1, 'rgba(200,190,220,0.08)');
      ctx.fillStyle = mg; ctx.fillRect(0, base - 30, W, 40);
    }
  }
  px(0, base + 10, W, H, th.near);
  drawAmbient(amb);
}
function drawTiles() {
  const m = world.map, th = world.theme, cam = world.cam;
  const x0 = Math.max(0, Math.floor(cam.x / T)), x1 = Math.min(m.w - 1, Math.floor((cam.x + W) / T));
  const y0 = Math.max(0, Math.floor(cam.y / T)), y1 = Math.min(m.h - 1, Math.floor((cam.y + H) / T));
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const t = m.g[ty * m.w + tx];
    if (!t) continue;
    const x = tx * T, y = ty * T;
    if (t === 1) {
      px(x, y, T, T, th.solid);
      if (tileAt(tx, ty - 1) !== 1) { px(x, y, T, 2, th.top); if (th.carpet) px(x, y + 2, T, 2, '#9a2232'); }
      const r = hash2(tx, ty);
      if (r < 0.35) px(x + Math.floor(r * 20) % 7, y + 3 + Math.floor(r * 50) % 4, 1, 1, 'rgba(0,0,0,0.25)');
      if (r > 0.8) px(x + Math.floor(r * 30) % 7, y + 4, 2, 1, 'rgba(255,255,255,0.06)');
    } else {
      px(x, y, T, 3, th.plat); px(x, y, T, 1, th.top); px(x, y + 3, T, 1, 'rgba(0,0,0,0.35)');
      if ((tx % 4) === 0) px(x + 2, y + 3, 1, 3, th.plat);
    }
  }
  // 하수도·수로의 물
  if (th.water) {
    ctx.globalAlpha = 0.35;
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (tileAt(tx, ty) === 0 && tileAt(tx, ty + 1) === 1 && tileAt(tx, ty - 1) === 0) {
        px(tx * T, ty * T + 5 + Math.round(Math.sin((tick + tx * 8) * 0.05)), T, 3, '#3a8a8a');
      }
    }
    ctx.globalAlpha = 1;
  }
}

/* ---------- 26. 화면 그리기 ---------- */
// 개발자 모드 설정 (js/dev.js에서 바꿈). god: 주인공·흑수 무적, clash: 합 항상 발동
const DEV = { god: false, clash: false };
let muteNoteT = 0;                     // N키로 소리를 껐다 켰을 때 잠깐 크게 알림
// 소리가 꺼져 있으면 화면 오른쪽 아래에 항상 작게 표시 (실수로 N키를 눌러 꺼진 걸 알 수 있게)
function drawMuteNote() {
  const off = !audio.musicOn && !audio.sfxOn;
  if (muteNoteT > 0) { muteNoteT--; text(off ? '소리 꺼짐 (N키로 다시 켜기)' : '소리 켜짐', W / 2, H / 2 - 30, 9, off ? '#ff9a9a' : '#7dffa0', 'center'); }
  if (off) text('소리 꺼짐 · N', W - 5, H - 11, 6, '#ff9a9a', 'right');
}
function render() { renderScene(); drawMuteNote(); }
function renderScene() {
  // 진 교류 화면·선물 팝업·메뉴가 열려 있으면 채팅 기록을 잠시 숨김 (그림을 가리지 않게)
  const cover = state === 'hub' && world && (world.jinView || world.popup || menu);
  if (chatLogEl.classList.contains('hide') !== !!cover) chatLogEl.classList.toggle('hide', !!cover);
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.imageSmoothingEnabled = false;
  switch (state) {
    case 'title': return drawTitle();
    case 'naming': drawPanelBg('slum'); text('대관원으로', W / 2, 22, 20, '#ffe066', 'center'); return;
    case 'intro': return drawIntro();
    case 'result': return drawResult();
    case 'ending': return drawEnding();
    case 'hub': drawWorldScene(); drawHubHUD(); if (world.jinView) drawJinView(); if (menu) drawMenu(); if (world.popup) drawPopup(); return;
  }
  drawWorldScene();
  drawHUD();
  if (world.choice) drawChoice();
  if (world.popup) drawPopup();
  if (state === 'gameover') drawGameOver();
  else if (paused) { px(0, 0, W, H, 'rgba(10,6,16,0.6)'); text('일시정지', W / 2, 70, 16, '#fff', 'center'); text('P 키로 계속하기', W / 2, 92, 8, '#c8bcd8', 'center'); }
}

function drawWorldScene() {
  drawBackground();
  const sx = world.shake > 0 ? Math.round(rand(-1, 1) * world.shake * 0.5) : 0;
  const sy = world.shake > 0 ? Math.round(rand(-1, 1) * world.shake * 0.5) : 0;
  ctx.save();
  ctx.translate(-Math.round(world.cam.x) + sx, -Math.round(world.cam.y) + sy);
  const th = world.theme;
  // 숲의 거대한 나무 기둥 (배경)
  // 거목 줄기는 핵심 전장(거목 맵)에서만
  if (th.trunk && world.final) { px(26 * T, 8 * T, 12 * T, 78 * T, '#2a2418'); for (let y = 10; y < 86; y += 5) px(28 * T + (y % 3) * 8, y * T, 3, 10, '#3a3020'); }
  drawTiles();
  if (world.kind === 'stage') { drawObstacle(); drawCommandMarks(); }
  // 구역 표시 (채팅 중이거나 굴 번호)
  if (world.kind === 'stage') {
    if (chatOpen) for (const z of world.zones) {
      const r = { x: z.rect[0] * T, y: z.rect[1] * T, w: z.rect[2] * T, h: z.rect[3] * T };
      ctx.globalAlpha = 0.12; px(r.x, r.y, r.w, r.h, '#9ad8ff'); ctx.globalAlpha = 1;
      text(z.name, r.x + r.w / 2, r.y + 2, 7, '#9ad8ff', 'center');
    }
    (world.info.labels || []).forEach(([s, tx, ty]) => { blob(tx * T - 1, ty * T - 1, 9, 9, '#ffe066'); text(s, tx * T + 3.5, ty * T, 7, '#140c18', 'center', false); });
    if (world.info.beacon) {
      const b = world.info.beacon, fx = (b[0] + b[2] / 2) * T, fy = (b[1] + b[3]) * T;
      px(fx - 3, fy - 8, 6, 8, '#5a4a3a');
      const lit = world.survive / world.stage.surviveTime;
      if (lit > 0) { blob(fx - 4, fy - 14 - lit * 6, 8, 6 + lit * 6, tick % 6 < 3 ? '#ff8a3a' : '#ffd04a'); }
      ctx.globalAlpha = 0.15; px(b[0] * T, b[1] * T, b[2] * T, b[3] * T, '#ffd04a'); ctx.globalAlpha = 1;
    }
    // 출구
    if (world.exit) {
      const ex = world.exit, open = exitOpen();
      px(ex.x - 2, ex.y - 2, ex.w + 4, ex.h + 2, '#2a2030');
      if (open) { px(ex.x, ex.y, ex.w, ex.h, '#ffd27a'); px(ex.x + 2, ex.y + 2, ex.w - 4, ex.h - 2, '#fff0c0'); text('출구', ex.x + ex.w / 2, ex.y - 12 + Math.round(Math.sin(tick * 0.15) * 2), 7, '#ffe8a0', 'center'); }
      else { px(ex.x, ex.y, ex.w, ex.h, '#140e1c'); for (let i = 0; i < 4; i++) px(ex.x + 2 + i * 3, ex.y, 1, ex.h, '#6a6070'); }
    }
    // 보물 상자
    for (const c of world.chests) {
      px(c.x, c.y, c.w, c.h, c.open ? '#5a4030' : '#9a6a30'); px(c.x, c.y + 3, c.w, 1, '#ffd84a');
      if (!c.open) { px(c.x + 4, c.y + 2, 1, 3, '#ffe8a0'); if (tick % 50 < 6) px(c.x + 7, c.y - 2, 1, 1, '#fff'); }
    }
    for (const p of world.pickups) {
      if (p.kind === 'gold') { vCircle('#a8842a', p.x + 0.5, p.y + 0.5, 2.6); vCircle('#e8c25a', p.x + 0.5, p.y + 0.5, 2.1); px(p.x, p.y, 1.2, 1.2, '#6a4a1a'); }   // 가운데 구멍 난 엽전
      else { px(p.x - 2, p.y - 2, 5, 5, '#6a3aa0'); px(p.x - 1, p.y - 1, 3, 3, '#c89aff'); px(p.x - 1, p.y - 1, 1, 1, '#fff'); }
    }
  } else {
    drawHubProps();
  }
  world.enemies.forEach(drawEnemy);
  if (world.kind === 'stage') { drawPatternFx(); drawRogueWorld(); }   // 위험 표시 · 준비 동작 · 기연 · 정예 표시
  // 투사체
  for (const p of world.projs) {
    if (drawPatternProj(p)) continue;                               // 특수 공격 투사체 (patterns.js)
    switch (p.kind) {
      case 'arrow': px(p.x, p.y, 6, 2, '#e0d2a8'); px(p.vx > 0 ? p.x + 5 : p.x, p.y - 1, 1, 4, '#fff'); break;
      case 'dagger': px(p.x, p.y, 5, 2, '#d0d8e8'); break;
      case 'feather': px(p.x, p.y, 5, 2, '#ff8a6a'); px(p.x + 1, p.y, 2, 1, '#fff'); break;
      case 'rock': px(p.x, p.y, 3, 3, '#9a8a7a'); break;
      case 'wave': px(p.x, p.y, p.w, p.h, tick % 4 < 2 ? 'rgba(255,200,120,0.9)' : 'rgba(255,240,200,0.9)'); break;
    }
  }
  // 잔상 (묘·유)
  for (const p of world.parts) if (p.ghost) { ctx.globalAlpha = p.life / p.max * 0.45; drawHeuksu({ id: p.ghost, face: p.face, hurtT: 0, down: 0, atkFx: 0 }, p.x, p.y); }
  ctx.globalAlpha = 1;
  // 분신 (작은 그림자)
  for (const c of world.clones) {
    ctx.globalAlpha = Math.min(1, c.life / 30) * 0.75;
    const A = HEUKSU[c.owner.id].accent;
    blob(c.x, c.y, c.w, c.h, '#17121e'); tri(c.x - 1, c.y - 2, c.w + 2, 3, '#2e2638');
    px(c.x + (c.face > 0 ? 3 : 1), c.y + 2, 1, 1, A); px(c.x + (c.face > 0 ? 5 : 3), c.y + 2, 1, 1, A);
  }
  ctx.globalAlpha = 1;
  world.heuksu.forEach(h => {
    // 흑수화 중: 몸 주위에 색 기운이 일렁임
    // 집중 명령 중: 발밑에서 단계 색의 불티가 피어오름 (단계가 높을수록 많이)
    const fo = h.order && h.order.focus && h.order.focusT > 0 && h.down <= 0 ? h.order.focus : 0;
    if (fo && tick % (8 - fo * 2) === 0) world.parts.push({ x: h.x + rand(0, h.w), y: h.y + h.h - rand(0, 4), vx: rand(-0.2, 0.2), vy: -rand(0.4, 0.9), life: 18, max: 18, color: FOCUS[fo].color, size: 1, grav: 0 });
    if (h.transT > 0 && h.down <= 0) { ctx.globalAlpha = 0.5; for (let i = 0; i < 6; i++) { const a = tick * 0.15 + i * 1.05; px(cxOf(h) + Math.cos(a) * (h.w / 2 + 3), cyOf(h) + Math.sin(a) * (h.h / 2 + 3), 1, 2, HEUKSU[h.id].accent); } ctx.globalAlpha = 1; }
    if (h.fade !== undefined && h.fade < 1) ctx.globalAlpha = Math.max(0.05, h.fade);
    if (world.ride && world.ride.h === h) { drawRideFx(h); drawRideHorse(h); }   // 태우고 있으면 말 모습 (뒤에 바람 줄 · 잔상 · 눈빛 꼬리)
    else drawHeuksu(h, h.x + (h.liftX || 0), h.y - (h.liftY || 0));
    ctx.globalAlpha = 1;
    // 사의 뱀 팔, 신의 늘어나는 봉
    if (h.lashes) { h.lashes.forEach(l => { const n = 8; for (let i = 1; i <= n; i++) px(cxOf(h) + (l.x - cxOf(h)) * i / n, cyOf(h) + (l.y - cyOf(h)) * i / n + Math.sin(i + tick * 0.5) * 1.5, 2, 2, HEUKSU.sa.accent); l.t--; }); h.lashes = h.lashes.filter(l => l.t > 0); if (!h.lashes.length) h.lashes = null; }
    if (h.staff) { for (let r = 4; r < h.staff.len; r += 1) px(cxOf(h) + h.staff.ux * r, cyOf(h) + h.staff.uy * r, 1, 1, r % 12 < 2 ? '#ffd84a' : '#a05a2a'); if (--h.staff.t <= 0) h.staff = null; }
    if (h.id === 'yu' && h.burnT > 0 && tick % 3 === 0) world.parts.push({ x: cxOf(h) + h.face * 7, y: h.y + 2, vx: 0, vy: -0.6, life: 10, max: 10, color: pick(['#ff3a3a', '#ffb04a']), size: 1, grav: 0 });
  });
  if (katsu.shield) { ctx.globalAlpha = 0.35 + Math.sin(tick * 0.1) * 0.15; ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cxOf(katsu), cyOf(katsu), 10, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
  if (katsu.hideT > 0) ctx.globalAlpha = 0.4 + Math.sin(tick * 0.2) * 0.1;
  if (!world.dying && !(katsu.inv > 0 && tick % 6 < 3)) {
    if (world.ride) drawRider();
    else drawKatsu(katsu.x, katsu.y, katsu.face, save.rank);
  }
  else if (world.dying > 50) drawKatsu(katsu.x, katsu.y, katsu.face, save.rank, { flash: tick % 4 < 2 });
  ctx.globalAlpha = 1;
  // 흑수의 말풍선과 이름표
  for (const h of world.heuksu) {
    if (h.say) {
      ctx.font = `7px ${FONT}`;
      const tw = Math.min(140, ctx.measureText(h.say.text).width + 8);
      const ridden = world.ride && world.ride.h === h;
      const topY = ridden ? katsu.y - RIDE_LIFT - 4 : h.y;                   // 말을 탔으면 주인공 머리 위에 띄움
      const bx = clamp(cxOf(h) - tw / 2, world.cam.x + 2, world.cam.x + W - tw - 2), by = Math.max(world.cam.y + 2, topY - 18);
      frame(bx, by, tw, 11, '#f4eee0', '#2a2030');
      text(h.say.text, bx + tw / 2, by + 2, 7, '#2a2030', 'center', false);
    }
    if (world.kind === 'hub' && Math.abs(cxOf(h) - cxOf(katsu)) < 30 && !h.say) text(heuksuName(h.id), cxOf(h), h.y - 10, 6, HEUKSU[h.id].accent, 'center');
  }
  for (const p of world.parts) { if (p.ghost) continue; ctx.globalAlpha = clamp(p.life / p.max * 1.5, 0, 1); px(p.x, p.y, p.size, p.size, p.color); }
  ctx.globalAlpha = 1;
  for (const t of world.texts) { ctx.globalAlpha = clamp(t.life / 20, 0, 1); text(t.str, t.x, t.y, t.size, t.color, 'center'); }
  ctx.globalAlpha = 1;
  if (world.kind === 'stage') drawMinibossMark();
  ctx.restore();
}

// 위쪽 상태 표시
// 재화 표시: 흑수환(흑수 강화), 골드(물건 사기)
function drawCurrency(x, y) {
  px(x, y + 1, 5, 5, '#6a3aa0'); px(x + 1, y + 2, 3, 3, '#c89aff');        // 흑수환 아이콘
  text(`흑수환 ${save.hwan}`, x + 7, y - 1, 7, '#d8b8ff');
  vCircle('#e8c25a', x + 54.5, y + 3.5, 2.8); px(x + 53.5, y + 2.5, 2, 2, '#2a2030');   // 엽전(골드) 아이콘
  text(`골드 ${save.gold || 0}`, x + 59, y - 1, 7, '#ffd84a');
}
function drawHUD() {
  const K = katsu;
  text('{이름}', 5, 3, 7, '#ffd6d6');
  ctx.font = `7px ${FONT}`;
  const bx = Math.round(5 + ctx.measureText(HERO).width + 5);        // 이름 길이만큼 체력바를 오른쪽으로 비킴
  px(bx - 1, 4, 52, 7, '#120c18'); px(bx, 5, 50, 5, '#4a1a24');
  const hw = Math.round(50 * K.hp / K.maxHp);
  px(bx, 5, hw, 5, '#e8484f'); px(bx, 5, hw, 1, '#ff9a9a');
  text(`${K.hp}/${K.maxHp}`, bx + 54, 3, 7, '#fff');
  drawCurrency(5, 14);
  // 흑수 목록: 이름 첫 글자 + 체력바 (채팅 중에는 지금 명령도 표시)
  world.heuksu.forEach((h, i) => {
    const col = Math.floor(i / 6), row = i % 6;
    const x = 5 + col * (chatOpen ? 110 : 34), y = 25 + row * 9;
    const d = HEUKSU[h.id];
    text(d.sign, x, y - 1, 7, h.down > 0 ? '#6a5c80' : d.accent);
    px(x + 9, y + 2, 20, 3, '#120c18');
    px(x + 9, y + 2, Math.round(20 * h.hp / h.maxHp), 3, h.down > 0 ? '#5a4a60' : '#7dd87a');
    const fo = h.down <= 0 && h.order && h.order.focus && h.order.focusT > 0 ? h.order.focus : 0;   // 집중 명령 단계: 체력바 아래 작은 칸
    if (fo) for (let k = 0; k < fo; k++) px(x + 9 + k * 4, y + 6, 3, 1, FOCUS[fo].color);
    if (chatOpen) text(h.down > 0 ? '쓰러짐' : (h.transT > 0 ? '[흑수화] ' : '') + (fo ? `[${FOCUS[fo].name}] ` : '') + h.order.label + (isFighting(h) ? '' : ' (소극적)'), x + 32, y - 1, 6.5, h.transT > 0 ? '#ffb04a' : isFighting(h) ? '#e8e0f0' : '#9a8cb0');
  });
  // 오른쪽 위: 라운드와 목표
  text(`ROUND ${world.idx + 1}/13 · ${world.stage.name} (${world.area + 1}/${world.areaTotal})`, W - 5, 3, 7, '#e8e0f0', 'right');
  text(goalText(), W - 5, 13, 6.5, '#ffe8a0', 'right');
  drawMinimap();
  if (world.mb && !world.mb.dead && world.mb.spawnT <= 0) {           // 미니보스 체력바
    const e = world.mb, M = e.mb, bw = 110, bx = W / 2 - bw / 2;
    const st = M.state === 'tell' ? ' · 큰 공격 준비!' : M.state === 'groggy' ? ' · 휘청임' : '';
    text(`미니보스 ${M.def.name}${st}`, W / 2, 22, 6.5, M.state === 'tell' ? '#ff9a8a' : '#ffd84a', 'center');
    px(bx - 1, 31, bw + 2, 5, '#120c18'); px(bx, 32, bw, 3, '#4a1a24');
    px(bx, 32, Math.max(0, Math.round(bw * e.hp / e.maxHp)), 3, M.state === 'groggy' ? '#ffe066' : '#e8484f');
    if (M.state === 'tell') {                                          // 지금 해야 할 명령 + 남은 시간
      const A = HEUKSU[M.def.who].accent, l2 = `엔터 → "${M.def.cmd}"`;
      ctx.font = `7.5px ${FONT}`; const tw = ctx.measureText(fmt(l2)).width + 14;
      const fx = Math.round(W / 2 - tw / 2), blink = tick % 30 < 15;
      frame(fx, 38, tw, 14, 'rgba(20,14,30,0.94)', blink ? A : '#ffffff');
      text(l2, W / 2, 41, 7.5, '#ffe8a0', 'center', false);
      px(fx + 2, 49, Math.max(1, (tw - 4) * M.t / M.tellMax), 1, M.t / M.tellMax < 0.35 ? '#ff5a5a' : A);
    }
  }
  if (world.banner) { ctx.globalAlpha = clamp(world.banner.t / 30, 0, 1); text(world.banner.text, W / 2, world.mb && !world.mb.dead ? (chatOpen ? 68 : 58) : 52, 10, '#fff', 'center'); ctx.globalAlpha = 1; }
  drawObstacleHelp();
  drawRogueHud();                                                   // 고른 길 · 축복
  // 지금 켜져 있는 능력 효과
  const fx = [];
  if (world.scoutT > 0) fx.push(`정찰 ${Math.ceil(world.scoutT / 60)}초`);
  if (world.cryT > 0) fx.push(`함성 ${Math.ceil(world.cryT / 60)}초`);
  if (katsu.hideT > 0) fx.push(`숨기 ${Math.ceil(katsu.hideT / 60)}초`);
  if (world.ride) fx.push('오를 타는 중');
  if (fx.length) text(fx.join(' · '), W - 5, 74, 6.5, '#9ad8ff', 'right');
  const mbTell = world.mb && !world.mb.dead && world.mb.mb.state === 'tell';      // 미니보스 명령 안내(38~52)가 떠 있으면 그 아래로
  if (chatOpen) text('명령 중 · 시간이 느려져요', W / 2, mbTell ? 56 : 40, 7, '#9ad8ff', 'center');
  else if (world.time < 600 && world.idx === 0 && !world.mb && !(world.ob && world.ob.tipped && !world.ob.solved)) text('엔터: 명령하기', W / 2, 30, 7, '#9ad8ff', 'center');
}
function drawMinimap() {
  const m = world.map;
  const s = Math.min(70 / m.w, 44 / m.h);
  const mw = m.w * s, mh = m.h * s, mx = W - 5 - mw, my = 24;
  px(mx - 1, my - 1, mw + 2, mh + 2, 'rgba(10,6,16,0.6)');
  ctx.drawImage(world.mini, mx, my, mw, mh);
  const dot = (b, c, sz = 1.5) => px(mx + cxOf(b) / T * s - sz / 2, my + cyOf(b) / T * s - sz / 2, sz, sz, c);
  for (const e of world.enemies) if (!e.dead && (world.scoutT > 0 || e.aggro || Math.hypot(cxOf(e) - cxOf(katsu), cyOf(e) - cyOf(katsu)) < 220)) dot(e, e.aggro ? '#ff6a4a' : '#a86a4a', world.scoutT > 0 ? 2 : 1.5);
  for (const h of world.heuksu) dot(h, HEUKSU[h.id].accent);
  for (const c of world.chests) if (!c.open) dot(c, '#ffd84a', 1.5);   // 아직 열지 않은 보물 상자는 항상 표시 (흑수 점과 같은 작은 크기)
  if (world.exit) dot(world.exit, exitOpen() ? '#ffe8a0' : '#6a6070', 2);
  if (tick % 30 < 20) dot(katsu, '#ffffff', 2);
  // 카메라가 보는 범위
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.5;
  ctx.strokeRect(mx + world.cam.x / T * s, my + world.cam.y / T * s, W / T * s, H / T * s);
}

/* ---------- 27. 휴식처 그리기 ---------- */
// 메뉴 항목 위치 계산 (그리기와 터치 판정에 같이 씀)
function menuRows() {
  const m = menu, n = m.items.length;
  const rowH = n > 8 ? 11 : 14;
  const start = Math.max(0, Math.min(m.sel - 4, n - 9));
  const vis = m.items.slice(n > 9 ? start : 0, n > 9 ? start + 9 : n);
  const off = n > 9 ? start : 0;
  return vis.map((it, k) => ({ x: 34, y: 46 + k * rowH, w: 252, h: rowH, i: k + off }));
}
function drawMenu() {
  const m = menu;
  px(0, 0, W, H, 'rgba(10,6,16,0.7)');
  frame(26, 10, 268, 162, '#1e1628', '#5a4a6e');
  text(m.title, 36, 16, 11, '#ffe8a0');
  if (m.sub) text(m.sub, 36, 31, 6.5, '#b8aacb', 'left', false);
  text('✕', 284, 14, 9, '#a89cb8', 'center', false);
  drawCurrency(178, 18);
  const rows = menuRows();
  rows.forEach(r => {
    const it = m.items[r.i], sel = r.i === m.sel;
    if (sel) px(r.x - 4, r.y - 1, r.w + 8, r.h, '#3a2a4e');
    if (it.icon) drawGiftIcon(it.icon, r.x + 4, r.y + 4.5, 0.62);
    text(it.label, r.x + (it.icon ? 12 : 0), r.y, 7.5, it.disabled ? '#6a5c80' : (it.color || (sel ? '#ffe8a0' : '#ffffff')), 'left', false);
    if (sel && it.sub) text(it.sub, r.x + r.w, r.y + 1, 6, '#c8bcd8', 'right', false);
  });
  text('↑↓ 또는 눌러서 고르기 · E 키나 더블 클릭으로 확인 · Esc 뒤로', W / 2, 162, 6.5, '#c8bcd8', 'center', false);
  if (m.toast) { ctx.globalAlpha = clamp(m.toast.t / 30, 0, 1); text(m.toast.msg, W / 2, 150, 7, m.toast.color, 'center'); ctx.globalAlpha = 1; }
}

/* ---------- 28. 그 밖의 화면 ---------- */
function drawPanelBg(theme) {
  const th = THEMES[theme];
  if (th.inside) px(0, 0, W, H, th.inside);
  else { px(0, 0, W, 62, th.sky[0]); px(0, 62, W, 48, th.sky[1]); px(0, 110, W, 70, th.sky[2]); }
  px(0, 0, W, H, 'rgba(12,8,20,0.72)');
}
function drawTitle() {
  drawPanelBg('slum');
  // 멀리 보이는 대관원
  const cx = 250;
  px(cx - 26, 96, 52, 84, '#1a1222');
  for (let k = 0; k < 7; k++) px(cx - 26 + k * 8, 92, 4, 4, '#1a1222');
  px(cx - 34, 70, 14, 110, '#1a1222'); px(cx + 20, 70, 14, 110, '#1a1222');
  tri(cx - 36, 56, 18, 14, '#1a1222'); tri(cx + 18, 56, 18, 14, '#1a1222');
  px(cx - 4, 112, 8, 12, tick % 60 < 40 ? '#ffd27a' : '#e8b04a');
  tri(cx - 6, 40, 12, 14, '#ffd84a');
  px(0, 150, W, 30, '#3a2c30'); px(0, 150, W, 2, '#7a5f45');
  drawKatsu(60, 138 - Math.round(Math.abs(Math.sin(tick * 0.05))), 1, 0, { level: 0 });
  drawHeuksu({ id: 'jin', face: 1, hurtT: 0, down: 0, atkFx: 0 }, 44, 139);
  text('대관원으로', 26, 22, 26, '#ffe066');
  text('흑수와 함께 군주가 되기까지', 30, 58, 10, '#ffffff');
  text('말로 명령하는 픽셀 전술 액션 · 13라운드', 30, 74, 7, '#c8bcd8');
  const opts = titleOptions();
  opts.forEach((o, i) => {
    const y = 112 + i * 16, sel = i === titleMenu.sel;
    if (sel) px(W / 2 - 70, y - 2, 140, 14, o.danger ? '#4e2a34' : '#3a2a4e');
    text(o.label, W / 2, y, o.danger ? 8 : 9, o.danger ? (sel ? '#ffb0b0' : '#c88a8a') : sel ? '#ffe8a0' : '#ffffff', 'center');
  });
  if (titleMenu.resetDone > 0) text('진행 상황을 모두 지웠어요. "새로 시작"으로 처음부터 할 수 있어요.', W / 2, 100, 7, '#9ad8ff', 'center');
  text('↑↓ 고르기 · 스페이스/엔터 시작 · 화면 터치', W / 2, 166, 6.5, '#a89cb8', 'center');
  text('v0.2', 5, 3, 6.5, '#6a5c80');
}
function drawIntro() {
  const S = STAGES[save.stage];
  drawPanelBg(S.theme);
  text(`ROUND ${save.stage + 1} / 13`, W / 2, 14, 9, '#c8bcd8', 'center');
  text(S.name, W / 2, 28, 18, '#ffe066', 'center');
  let y = 58;
  if (save.stage === 0) {
    ['빈민가에서 하루하루를 버티던 {이름}.', '그의 곁에는 늘 말없는 벗, 흑수 - 진이 있었다.', '두 사람은 대관원을 향해 첫걸음을 내딛는다.'].forEach(l => { text(l, W / 2, y, 7, '#ffffff', 'center'); y += 11; });
    y += 4;
  }
  text('전술', 30, y, 8, '#9ad8ff'); y += 12;
  wrapText(S.tactic, 260, 7).forEach(l => { text(l, 30, y, 7, '#ffffff'); y += 10; });
  y += 4;
  const nG = areaCount(save.stage), aNow = save.area || 0;
  text(aNow > 0 ? `구역 ${aNow + 1}/${nG + 1}부터 이어서 해요` : `구역 ${nG + 1}곳: 바깥 길 ${nG}곳을 지나 핵심 전장으로`, W / 2, 44, 7, '#c8bcd8', 'center');
  const OBi = OBSTACLES[save.stage];
  if (OBi) { text(`관문: ${OBi.name}`, 30, y, 8, HEUKSU[OBi.who].accent); text(`${OBi.why} → "${OBi.cmd}"`, 30, y + 11, 6.5, '#e8e0f0'); y += 26; }
  text('명령 예시', 30, y, 8, '#9ad8ff'); y += 12;
  wrapText(S.hint, 260, 7).forEach(l => { text(l, 30, y, 7, '#e8e0f0'); y += 10; });
  text(`흑수 ${save.team.length}명 · 흑수환 ${save.hwan}개 · 골드 ${save.gold || 0}`, W / 2, 152, 7, '#c8bcd8', 'center');
  if (screenT > 20 && tick % 50 < 36) text('스페이스 / 엔터 / 화면 터치로 출발', W / 2, 164, 7, '#ffe8a0', 'center');
}
function drawResult() {
  const r = result;
  drawPanelBg(STAGES[save.stage - 1].theme);
  text(`ROUND ${save.stage} 클리어!`, W / 2, 14, 16, '#ffe066', 'center');
  // 글자가 상자 밖으로 넘치지 않게: 줄 수에 맞춰 상자 높이를 정함
  let y = 36;
  text(`흑수환 +${r.hwan}  ·  골드 +${r.gold || 0}  ·  사용한 재갈(명령) ${r.cmds || 0}번`, W / 2, y, 8, '#ffffff', 'center'); y += 13;
  if (r.mvp) { text(`이번 라운드 MVP: ${heuksuName(r.mvp)}`, W / 2, y, 7.5, HEUKSU[r.mvp].accent, 'center'); y += 11; }
  const newOutfit = OUTFITS.find(o => o.at === save.stage);
  if (newOutfit) { text(`새 복장: ${newOutfit.name} (${newOutfit.desc})`, W / 2, y, 7, '#e8a0a0', 'center'); y += 11; }
  if (r.rankUp) { text(`{이름}의 칭호가 올랐다: ${RANKS[save.rank].title} (최대 체력 +2, 흑수 공격력 +5%)`, W / 2, y, 7, '#ffe8a0', 'center'); y += 11; }
  if (r.recruit) {
    const d = HEUKSU[r.recruit];
    y += 3;
    const bx = 34, bw = 252, tx = bx + 54, tw = bw - 54 - 8;          // 상자 위치·폭, 글자 시작 위치·폭
    const sk = wrapText(d.skill, tw, 6.5).slice(0, 3);
    const ab = wrapText(`능력: "${UTILS[r.recruit].cmd}" — ${UTILS[r.recruit].desc}`, tw, 6.5).slice(0, 2);
    const bh = Math.max(46, 30 + sk.length * 8 + 3 + ab.length * 8 + 4);
    frame(bx, y, bw, bh, '#231a30', d.accent);
    ctx.save(); ctx.translate(bx + 14, y + bh / 2 - 10); ctx.scale(2, 2);
    drawHeuksu({ id: r.recruit, face: 1, hurtT: 0, down: 0, atkFx: 0 }, 0, 0);
    ctx.restore();
    text(`${jo(heuksuName(r.recruit), '이', '가')} 합류했다! (${d.animal})`, tx, y + 5, 8, d.accent);
    text(`역할: ${d.role}`, tx, y + 17, 7, '#ffffff');
    sk.forEach((l, i) => text(l, tx, y + 28 + i * 8, 6.5, '#c8bcd8', 'left', false));
    ab.forEach((l, i) => text(l, tx, y + 28 + sk.length * 8 + 3 + i * 8, 6.5, '#9ad8ff', 'left', false));
    y += bh + 4;
  }
  if (screenT > 30 && tick % 50 < 36) text('휴식처로 가기 (스페이스 / 엔터 / 터치)', W / 2, Math.max(166, Math.min(171, y + 2)), 7, '#ffe8a0', 'center');
}
function drawGameOver() {
  px(0, 0, W, H, `rgba(10,4,12,${Math.min(0.82, screenT / 40)})`);
  if (screenT < 15) return;
  text('군주 실패...', W / 2, 40, 20, '#ff8a8a', 'center');
  text(`{이름는} ${world.stage.name}에서 쓰러졌습니다.`, W / 2, 72, 8, '#ffffff', 'center');
  text('라운드를 시작할 때의 상태로 다시 도전할 수 있어요.', W / 2, 86, 7, '#c8bcd8', 'center');
  if (screenT > 40) {
    text('다시 도전: 스페이스 / 엔터 (화면 위쪽 터치)', W / 2, 108, 8, '#ffe8a0', 'center');
    text('처음 화면: Esc (화면 아래쪽 터치)', W / 2, 132, 7, '#a89cb8', 'center');
  }
}
function drawEnding() {
  drawPanelBg('throne');
  px(0, 150, W, 30, '#6a5a3a'); px(0, 150, W, 2, '#c9a54a'); px(0, 152, W, 3, '#9a2232');
  const tx = W / 2;
  px(tx - 18, 106, 36, 44, '#c9a54a'); px(tx - 14, 110, 28, 30, '#9a2232'); px(tx - 22, 130, 44, 20, '#b08a3a');
  ctx.save(); ctx.translate(tx - 10, 104); ctx.scale(2, 2); drawKatsu(0, 0, 1, 4); ctx.restore();
  // 진은 바로 옆, 나머지 흑수는 양옆에 줄지어
  drawHeuksu({ id: 'jin', face: -1, hurtT: 0, down: 0, atkFx: 0 }, tx + 26, 139);
  save.team.filter(id => id !== 'jin').forEach((id, i) => {
    const side = i % 2 === 0 ? -1 : 1, k = Math.floor(i / 2);
    const d = HEUKSU[id];
    drawHeuksu({ id, face: -side, hurtT: 0, down: 0, atkFx: 0 }, tx + side * (46 + k * 18) - d.w / 2, 150 - d.h - Math.round(Math.abs(Math.sin(tick * 0.08 + i)) * 2));
  });
  for (let i = 0; i < 30; i++) { const x = (i * 53 + tick * 0.6) % W, y = (i * 29 + tick * (0.4 + (i % 5) * 0.1)) % 150; px(x, y, 2, 2, ['#ffe066', '#ff8aa8', '#8ad8ff', '#fff'][i % 4]); }
  text('{이름}, 군주가 되다!', W / 2, 12, 16, '#ffe066', 'center');
  text('허름한 떠돌이였던 {이름는} 열두 흑수와 함께 대관원에 올라', W / 2, 36, 7, '#fff', 'center');
  text('마침내 진짜 왕관을 썼습니다.', W / 2, 47, 7, '#fff', 'center');
  text(`${heuksuName('jin')}: "...잘했다, {이름}. 아니, 이제 군주라고 불러야 하나."`, W / 2, 64, 7, HEUKSU.jin.accent, 'center');
  const sec = Math.floor(save.time / 60);
  text(`걸린 시간 ${Math.floor(sec / 60)}분 ${sec % 60}초 · 쓰러뜨린 적 ${save.kills} · 진의 호감도 ${save.jin.aff}`, W / 2, 78, 6.5, '#e8d8b0', 'center');
  if (screenT > 120 && tick % 50 < 34) text('처음 화면으로 (스페이스 / 터치)', W / 2, 168, 7, '#ffe8a0', 'center');
}

/* ---------- 29. 게임 루프 ---------- */
let acc = 0, last = performance.now();
const STEP = 1000 / 60;
function loop(now) {
  acc += Math.min(100, now - last);
  last = now;
  requestAnimationFrame(loop);
  try {
    music.play(sceneTrack());
    music.tick();
    while (acc >= STEP) { update(); input.endFrame(); acc -= STEP; }
    render();
  } catch (err) { acc = 0; console.error(err); }
}
// 페이지가 새 버전으로 바뀌어도 저장된 진행 상황에서 이어서 시작
function boot(data) {
  if (data && data.save) { save = Object.assign(defaultSave(), data.save); setHero(save.name); if (save.inHub) buildHub(); else startIntro(); }
  fitCanvas();                                                    // 화면 크기에 맞는 해상도로
  if (window.ResizeObserver) new ResizeObserver(fitCanvas).observe(canvas);
  last = performance.now();
  requestAnimationFrame(loop);
}
const hot = window.claude && window.claude.hot;
if (hot && typeof hot.snapshot === 'function') hot.snapshot(() => ({ save: state === 'title' ? null : save }));
// patterns.js · rogue.js가 모두 읽힌 뒤에 시작
function whenLoaded(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
if (hot && typeof hot.ready === 'function') whenLoaded(() => hot.ready(boot));
else whenLoaded(() => boot((hot && hot.data) || {}));
