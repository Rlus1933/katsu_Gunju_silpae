'use strict';
/* =============================================================
   rogue.js — 매번 다른 판을 만드는 무작위 요소
   1) 갈림길: 구역을 지날 때마다 다음 길을 3장 중 1장 고름 (축복 · 황금 · 정예 · 기연 · 휴식 · 광기)
   2) 축복: 라운드 동안만 유지되는 강화. 6가지 속성, 같은 속성 2개면 「공명」 효과
   3) 정예 적: 무작위 변이(거대 · 신속 · 분열 · 폭발 · 재생 · 가시)를 가진 강한 적
   4) 보물 도깨비: 가끔 나타나 도망치는 적. 잡으면 골드가 쏟아짐
   5) 기연: 떠돌이 상인 · 수상한 제단 · 도박 항아리 · 맑은 샘 · 저주받은 상자
   탐험 구역의 지형도 들어갈 때마다 새로 만들어짐
   ============================================================= */

/* ---------- 1. 축복 (라운드 동안 유지) ---------- */
const ELEMENTS = {
  fire:    { name: '화염',   color: '#ff8a4a', set: '공명: 화상 피해 2배, 폭발 범위 1.5배' },
  poison:  { name: '독',     color: '#7ad86a', set: '공명: 독·화상에 걸린 적이 받는 피해 +25%' },
  thunder: { name: '번개',   color: '#8ad8ff', set: '공명: 번개 확률 2배, 회피하면 주변 적 2명에게 번개' },
  shadow:  { name: '그림자', color: '#b08aff', set: '공명: 공격을 아슬아슬하게 회피하면 주변 적이 1.5초 기절' },
  gold:    { name: '황금',   color: '#ffd84a', set: '공명: 줍는 골드 +50%' },
  life:    { name: '생명',   color: '#7dffa0', set: '공명: 주인공 최대 체력 +3' },
};
const BOONS = [
  { id: 'emberclaw', el: 'fire',    name: '불씨 발톱',   desc: '흑수의 공격이 25% 확률로 적을 불태움 (3초 동안 화상)' },
  { id: 'blastcore', el: 'fire',    name: '폭염의 핵',   desc: '적이 쓰러질 때 터져서 주변 적에게 피해 3' },
  { id: 'firesoul',  el: 'fire',    name: '타오르는 혼', desc: '흑수 공격력 +15%' },
  { id: 'venom',     el: 'poison',  name: '독 묻은 발톱', desc: '흑수의 공격이 25% 확률로 적을 중독시킴 (5초)' },
  { id: 'plague',    el: 'poison',  name: '역병 주머니', desc: '중독된 적이 쓰러지면 주변 적에게 독이 옮음' },
  { id: 'antidote',  el: 'poison',  name: '해독 향낭',   desc: '주인공이 받는 공격을 25% 확률로 막음' },
  { id: 'chain',     el: 'thunder', name: '번개 고리',   desc: '흑수의 공격이 15% 확률로 주변 적 2명에게 번개 (피해의 60%)' },
  { id: 'gale',      el: 'thunder', name: '질풍 신발',   desc: '주인공 이동 속도 +15%, 회피 대기시간 -40%' },
  { id: 'warddrum',  el: 'thunder', name: '천둥 북',     desc: '흑수의 공격 간격 -15%' },
  { id: 'cloak',     el: 'shadow',  name: '그림자 망토', desc: '회피 무적 시간 2배' },
  { id: 'ambush',    el: 'shadow',  name: '암습 비수',   desc: '기절했거나 등을 보인 적에게 흑수 피해 +50%' },
  { id: 'soul',      el: 'shadow',  name: '흡혼',        desc: '흑수가 적을 쓰러뜨리면 그 흑수 체력 2 회복' },
  { id: 'goldhand',  el: 'gold',    name: '황금 손',     desc: '적을 쓰러뜨릴 때마다 골드 +2' },
  { id: 'greed',     el: 'gold',    name: '탐욕의 인장', desc: '가진 골드 100마다 흑수 공격력 +4% (최대 +32%)' },
  { id: 'lucky',     el: 'gold',    name: '행운 엽전',   desc: '보물 상자 유물 확률 2배, 정예를 쓰러뜨리면 흑수환 +2' },
  { id: 'bone',      el: 'life',    name: '굳센 뼈',     desc: '흑수 최대 체력 +30%' },
  { id: 'dew',       el: 'life',    name: '생명의 이슬', desc: '흑수 자연 회복 4배, 주인공은 15초마다 체력 1 회복' },
  { id: 'phoenix',   el: 'life',    name: '불사조 깃털', desc: '흑수가 쓰러지면 구역마다 한 번, 바로 절반 체력으로 일어남' },
];
const boonById = id => BOONS.find(b => b.id === id);
function myBoons() { if (!save.boons) save.boons = []; return save.boons; }
function hasBoon(id) { return !!save.boons && save.boons.includes(id); }
function elCount(el) { return myBoons().filter(id => (boonById(id) || {}).el === el).length; }
function resonance(el) { return elCount(el) >= 2; }

// 흑수 능력치에 축복 반영 (heuksuStats에서 부름)
function boonStats(st) {
  if (!save.boons || !save.boons.length) return st;
  if (hasBoon('firesoul')) st.dmg *= 1.15;
  if (hasBoon('warddrum')) st.cd = Math.round(st.cd * 0.85);
  if (hasBoon('bone')) st.maxHp = Math.round(st.maxHp * 1.3);
  if (hasBoon('dew')) st.regen *= 4;
  return st;
}
function boonHeroHp() { return resonance('life') ? 3 : 0; }
function heroSpeedMul() { return hasBoon('gale') ? 1.15 : 1; }
function dashCdMul() { return hasBoon('gale') ? 0.6 : 1; }
function dodgeBonus() { return hasBoon('cloak') ? 10 : 0; }
function rogueBlockHit() { return hasBoon('antidote') && Math.random() < 0.25; }
// 축복을 얻으면 흑수 능력치와 주인공 최대 체력을 다시 계산
function refreshStats() {
  if (!world || world.kind !== 'stage') return;
  world.heuksu.forEach(h => { const hp = h.hp, old = h.maxHp; h.st = heuksuStats(h.id); h.maxHp = h.st.maxHp; h.hp = Math.min(h.maxHp, hp + Math.max(0, h.maxHp - old)); });
  const om = katsu.maxHp; katsu.maxHp = katsuMaxHp(); katsu.hp = Math.min(katsu.maxHp, katsu.hp + Math.max(0, katsu.maxHp - om));
}
function gainBoon(id) {
  const B = boonById(id), E = ELEMENTS[B.el];
  const before = resonance(B.el);
  myBoons().push(id);
  refreshStats();
  chatLog('축복', `「${B.name}」(${E.name}) — ${B.desc}`, E.color);
  if (!before && resonance(B.el)) { banner(`${E.name} 공명!`); chatLog('축복', `${E.name} ${E.set}`, E.color); }
  sfx.gift();
}
// 축복 3장 중 1장 고르기. 이미 가진 속성일수록 잘 나옴 (공명을 노리기 쉽게)
function offerBoons(title, then) {
  const left = BOONS.filter(b => !hasBoon(b.id));
  if (!left.length) { save.hwan += 10; chatLog('축복', '모든 축복을 이미 가졌어요. 대신 흑수환 10개를 얻었어요.', '#c89aff'); if (then) then(); return; }
  const pool = left.slice(), picks = [];
  while (picks.length < 3 && pool.length) {
    const ws = pool.map(b => 1 + elCount(b.el) * 1.5);
    let r = Math.random() * ws.reduce((a, b) => a + b, 0), i = 0;
    while (r > ws[i]) r -= ws[i++];
    picks.push(pool.splice(Math.min(i, pool.length - 1), 1)[0]);
  }
  openChoice(title || '축복을 하나 고르세요', '이 라운드가 끝날 때까지 유지돼요. 같은 속성 2개 = 공명',
    picks.map(b => ({ tag: ELEMENTS[b.el].name + (elCount(b.el) ? ` (${elCount(b.el)}→${elCount(b.el) + 1})` : ''), name: b.name, desc: b.desc, color: ELEMENTS[b.el].color, act: () => { gainBoon(b.id); if (then) then(); } })));
}

/* ---------- 2. 고르기 화면 (카드 / 목록) ---------- */
function openChoice(title, sub, cards, layout = 'cards') {
  if (chatOpen) closeChat();
  world.choice = { title, sub, cards, layout, sel: Math.max(0, cards.findIndex(c => !c.disabled)), t: 0 };
}
function pickChoice(i) {
  const C = world.choice, c = C && C.cards[i];
  if (!c || c.disabled) { sfx.tick && sfx.tick(); return; }
  world.choice = null;
  sfx.pick();
  c.act();
}
function updateChoice() {
  const C = world.choice;
  C.t++;
  const n = C.cards.length;
  const prev = C.layout === 'cards' ? 'left' : 'up', next = C.layout === 'cards' ? 'right' : 'down';
  if (input.pressed(prev) || input.pressed(C.layout === 'cards' ? 'up' : 'left')) C.sel = (C.sel + n - 1) % n;
  if (input.pressed(next) || input.pressed(C.layout === 'cards' ? 'down' : 'right')) C.sel = (C.sel + 1) % n;
  if (C.t > 15 && (input.pressed('ok') || input.pressed('interact') || input.pressed('enter'))) pickChoice(C.sel);
}
function choiceRects() {
  const C = world.choice, n = C.cards.length;
  if (C.layout === 'cards') {
    const cw = 92, gap = 8, x0 = (W - (n * cw + (n - 1) * gap)) / 2;
    return C.cards.map((c, i) => ({ x: x0 + i * (cw + gap), y: 42, w: cw, h: 104 }));
  }
  const rw = 236, rh = 22, y0 = 52;
  return C.cards.map((c, i) => ({ x: (W - rw) / 2, y: y0 + i * (rh + 4), w: rw, h: rh }));
}
// 화면을 누르면: 한 번 누르면 고르기, 고른 것을 한 번 더 누르면 확정
function choiceTap(lx, ly) {
  const C = world.choice;
  if (C.t < 15) return;
  const i = choiceRects().findIndex(r => lx >= r.x && lx < r.x + r.w && ly >= r.y && ly < r.y + r.h);
  if (i < 0) return;
  if (C.sel === i) pickChoice(i); else { C.sel = i; sfx.tick && sfx.tick(); }
}
function drawChoice() {
  const C = world.choice;
  px(0, 0, W, H, 'rgba(8,5,12,0.78)');
  text(C.title, W / 2, 12, 10, '#ffe066', 'center');
  if (C.sub) text(C.sub, W / 2, 27, 6.5, '#c8bcd8', 'center', false);
  const R = choiceRects();
  C.cards.forEach((c, i) => {
    const r = R[i], on = i === C.sel, col = c.disabled ? '#5a5068' : (c.color || '#c9a54a');
    const lift = on && C.layout === 'cards' ? -3 : 0;
    frame(r.x, r.y + lift, r.w, r.h, on ? 'rgba(46,34,62,0.98)' : 'rgba(28,20,38,0.96)', on ? '#ffffff' : col);
    if (on) { ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(r.x - 1.5, r.y + lift - 1.5, r.w + 3, r.h + 3); }
    if (C.layout === 'cards') {
      if (c.tag) { const tw = Math.min(r.w - 8, c.tag.length * 6 + 8); vRound(col, r.x + r.w / 2 - tw / 2, r.y + lift + 5, tw, 9, 3); text(c.tag, r.x + r.w / 2, r.y + lift + 6, 6, '#160e1e', 'center', false); }
      text(c.name, r.x + r.w / 2, r.y + lift + 20, 8, c.disabled ? '#7a7088' : '#ffe8a0', 'center');
      wrapText(c.desc, r.w - 10, 6.5).slice(0, 7).forEach((l, k) => text(l, r.x + r.w / 2, r.y + lift + 36 + k * 9, 6.5, c.disabled ? '#7a7088' : '#e8e0f0', 'center', false));
    } else {
      text(c.name, r.x + 8, r.y + 3, 7.5, c.disabled ? '#7a7088' : col, 'left', false);
      if (c.desc) text(c.desc, r.x + 8, r.y + 12, 6, c.disabled ? '#6a6078' : '#d8d0e4', 'left', false);
    }
  });
  if (C.t > 15 && tick % 50 < 36) text(C.layout === 'cards' ? '←→ 고르기 · E / 엔터 / 스페이스로 결정 (화면을 두 번 눌러도 돼요)' : '↑↓ 고르기 · E / 엔터 / 스페이스로 결정', W / 2, H - 14, 6, '#a89cb8', 'center', false);
}

/* ---------- 3. 갈림길 ---------- */
const PATHS = {
  boon:  { name: '축복의 길', color: '#ffe066', tag: '보상', desc: '지금 바로 축복 1개를 고름 (3장 중 1장)' },
  gold:  { name: '황금의 길', color: '#ffd84a', tag: '재화', desc: '다음 구역: 적이 떨어뜨리는 골드 2배, 보물 도깨비가 꼭 나타남' },
  elite: { name: '정예의 길', color: '#ff8a6a', tag: '위험 · 보상', desc: '다음 구역: 정예 적이 많이 나옴. 구역을 끝내면 흑수환 +8, 골드 +60' },
  event: { name: '기연의 길', color: '#c89aff', tag: '기연', desc: '다음 구역: 떠돌이 상인 · 제단 · 도박 항아리 · 샘 · 저주받은 상자 중 2곳이 나타남' },
  rest:  { name: '휴식의 길', color: '#7dffa0', tag: '회복', desc: '지금 바로 주인공과 흑수의 체력을 모두 회복' },
  curse: { name: '광기의 길', color: '#ff5a7a', tag: '도박', desc: '다음 구역: 적이 25% 빠르고 사나워짐. 대신 지금 축복 2개를 고름' },
};
function rollPaths() {
  const lowHp = katsu.hp < katsu.maxHp * 0.5 || world.heuksu.some(h => h.down > 0 || h.hp < h.maxHp * 0.4);
  const w = { boon: 3, gold: 2, elite: 2, event: 2, rest: lowHp ? 3 : 0.8, curse: 1.4 };
  const out = [];
  while (out.length < 3) {
    const keys = Object.keys(w).filter(k => !out.includes(k));
    let r = Math.random() * keys.reduce((a, k) => a + w[k], 0), i = 0;
    while (r > w[keys[i]]) r -= w[keys[i++]];
    out.push(keys[Math.min(i, keys.length - 1)]);
  }
  return out;
}
// 다음 구역(area)으로 가는 길을 고름. done()은 고르고 나서 실행
function openPathChoice(area, done) {
  const last = area >= world.areaTotal - 1;
  const where = last ? '핵심 전장' : `구역 ${area + 1}`;
  openChoice(`갈림길 — ${where}(으)로 가는 길`, '어느 길로 갈까요?', rollPaths().map(id => {
    const P = PATHS[id];
    return { tag: P.tag, name: P.name, desc: P.desc, color: P.color, act: () => {
      save.pathMod = { round: world.idx, area, id };
      chatLog('갈림길', `${P.name}을(를) 골랐어요. ${P.desc}`, P.color);
      if (id === 'boon') offerBoons('축복의 길 — 축복을 하나 고르세요', done);
      else if (id === 'curse') offerBoons('광기의 길 — 첫 번째 축복', () => offerBoons('광기의 길 — 두 번째 축복', done));
      else {
        if (id === 'rest') { katsu.hp = katsu.maxHp; world.heuksu.forEach(h => { h.down = 0; h.hp = h.maxHp; }); burst(cxOf(katsu), cyOf(katsu), '#7dffa0', 16, 1.6); }
        done();
      }
    } };
  }));
}
// 라운드 시작: 첫 구역으로 가는 길을 고름 (같은 라운드를 다시 도전할 때는 이미 고른 길을 그대로 씀)
function rogueStageStart(idx, area) {
  if (save.pathMod && save.pathMod.round === idx) return;
  save.boons = [];
  openPathChoice(area, () => {
    stageSave = JSON.stringify(save);
    writeSave();
    buildStage(idx, area);
  });
}
// 탐험 구역 출구에 닿음: 보상 정리 → 다음 길 고르기 → 다음 구역
function rogueExit() {
  if (world.leaving) return;
  world.leaving = true;
  pathReward();
  openPathChoice(world.area + 1, () => advanceArea());
}
// 정예의 길을 끝냈을 때 보상
function pathReward() {
  if (world.mod !== 'elite' || world.modPaid) return;
  world.modPaid = true;
  save.hwan += 8; save.gold = (save.gold || 0) + 60;
  chatLog('정예의 길', '정예의 길을 끝냈어요! 흑수환 +8, 골드 +60', '#ff8a6a');
  popText(cxOf(katsu), katsu.y - 14, '흑수환 +8 · 골드 +60', '#ffd84a', 7);
}
function rogueFinish() { pathReward(); save.boons = []; save.pathMod = null; }

/* ---------- 4. 구역을 만든 뒤: 정예 · 도깨비 · 기연 배치 ---------- */
// 주인공 시작점에서 걸어서 갈 수 있는 무작위 자리 (발 위치)
function reachableSpots() {
  const N = world.nav, K = katsu, start = navNodeAt(cxOf(K), K.y + K.h);
  if (start < 0) return [];
  const seen = new Set([start]), q = [start];
  for (let i = 0; i < q.length && q.length < 9000; i++) for (const m of N.edges.get(q[i]) || []) if (!seen.has(m)) { seen.add(m); q.push(m); }
  return q.map(k => ({ x: (k % N.w) * T + T / 2, y: (Math.floor(k / N.w) + 1) * T }));
}
function randomSpot(spots, minFromHero, taken) {
  const K = katsu;
  for (let tries = 0; tries < 80 && spots.length; tries++) {
    const s = pick(spots);
    if (Math.hypot(s.x - cxOf(K), s.y - (K.y + K.h)) < minFromHero) continue;
    if (world.exit && Math.abs(s.x - cxOf(world.exit)) < 30 && Math.abs(s.y - (world.exit.y + world.exit.h)) < 30) continue;
    if (taken.some(t => Math.hypot(t.x - s.x, t.y - s.y) < 50)) continue;
    if (!bodyFree(s.x - 8, s.y - 16, 16, 16)) continue;
    taken.push(s);
    return s;
  }
  return null;
}
function rogueAfterBuild() {
  if (world.kind !== 'stage') return;
  const pm = save.pathMod;
  world.mod = pm && pm.round === world.idx && pm.area === world.area ? pm.id : null;
  world.goldMul = world.mod === 'gold' ? 2 : 1;
  world.events = [];
  world.bolts = [];
  const eliteChance = world.mod === 'elite' ? 0.4 : 0.04 + world.idx * 0.01;
  world.enemies.forEach(e => { maybeElite(e, eliteChance); if (world.mod === 'curse') curseEnemy(e); });
  const spots = reachableSpots(), taken = [];
  // 보물 도깨비: 탐험 구역에서 15% 확률, 황금의 길이면 반드시
  if (world.mod === 'gold' || (!world.final && Math.random() < 0.15)) {
    const s = randomSpot(spots, 90, taken);
    if (s) {
      const e = createEnemy('goblin', s.x - 5, s.y - ENEMY.goblin.h);
      e.spawnT = 0; e.aggro = false; e.life = 1500;
      world.enemies.push(e);
    }
  }
  // 기연: 기연의 길이면 2곳, 탐험 구역이면 35% 확률로 1곳
  const nEv = world.mod === 'event' ? 2 : (!world.final && Math.random() < 0.35 ? 1 : 0);
  const kinds = Object.keys(EVENTS);
  for (let i = 0; i < nEv; i++) {
    const s = randomSpot(spots, 70, taken);
    if (!s) break;
    const kind = pick(kinds.filter(k => !world.events.some(v => v.kind === k)));
    world.events.push({ kind, x: s.x - 7, y: s.y - 16, w: 14, h: 16, used: false });
  }
  if (world.mod) banner(`${PATHS[world.mod].name} · ROUND ${world.idx + 1} (${world.area + 1}/${world.areaTotal})`);
}
// 웨이브 등으로 새로 나타난 적에게도 정예 · 광기 적용
function rogueOnSpawn(e) {
  if (world.kind !== 'stage') return;
  maybeElite(e, (world.mod === 'elite' ? 0.3 : 0.03 + world.idx * 0.008));
  if (world.mod === 'curse') curseEnemy(e);
}
function curseEnemy(e) {
  if (e.cursed || e.type === 'goblin') return;
  e.cursed = true;
  e.stats = Object.assign({}, e.stats || ENEMY[e.type]);
  e.stats.speed *= 1.25; e.tempo = (e.tempo || 1) * 1.25;
}

/* ---------- 5. 정예 변이 ---------- */
const AFFIXES = {
  giant:    { name: '거대',  color: '#ff9a5a', desc: '크고 단단함' },
  swift:    { name: '신속',  color: '#8ad8ff', desc: '빠름' },
  split:    { name: '분열',  color: '#7ad86a', desc: '쓰러지면 슬라임 2마리' },
  volatile: { name: '폭발',  color: '#ff5a4a', desc: '쓰러지면 잠시 뒤 폭발' },
  regen:    { name: '재생',  color: '#7dffa0', desc: '체력이 계속 회복' },
  thorns:   { name: '가시',  color: '#d0b0ff', desc: '때린 흑수가 가끔 다침' },
};
function maybeElite(e, chance) {
  if (e.elite || e.mb || ['boss', 'goblin'].includes(e.type) || Math.random() > chance) return;
  const a = pick(Object.keys(AFFIXES));
  e.elite = a;
  e.tagsNow = [...new Set((ENEMY[e.type].tags || []).concat(['elite']))];
  e.stats = Object.assign({}, e.stats || ENEMY[e.type]);
  if (a === 'giant') {
    const k = 1.35, foot = e.y + e.h;
    e.w = Math.round(e.w * k); e.h = Math.round(e.h * k); e.y = foot - e.h; e.giantK = k;
    e.hp = e.maxHp = Math.round(e.maxHp * 2.5); e.stats.dmg += 1;
  } else if (a === 'swift') {
    e.stats.speed *= 1.5; e.tempo = (e.tempo || 1) * 1.5; e.hp = e.maxHp = Math.round(e.maxHp * 1.4);
  } else e.hp = e.maxHp = Math.round(e.maxHp * 1.6);
}

/* ---------- 6. 싸움 중 효과 (game.js의 피해 · 처치 계산에서 부름) ---------- */
let procLock = false;                                  // 번개 · 폭발이 끝없이 이어지지 않게
const isHeuksu = by => !!(by && by.order && HEUKSU[by.id]);
// 흑수가 주는 피해에 축복 반영
function boonDamage(e, dmg, by) {
  if (!isHeuksu(by) || !save.boons || !save.boons.length) return dmg;
  let m = 1;
  if (hasBoon('greed')) m *= 1 + Math.min(0.32, Math.floor((save.gold || 0) / 100) * 0.04);
  if (hasBoon('ambush') && (e.stunT > 0 || (e.mb && e.mb.state === 'groggy') || Math.sign(cxOf(by) - cxOf(e)) === -e.face)) m *= 1.5;
  if (resonance('poison') && (e.poisonT > 0 || e.burnT > 0)) m *= 1.25;
  return Math.max(1, Math.round(dmg * m));
}
// 흑수가 때린 뒤: 화상 · 독 · 번개 · 가시
function boonOnHit(e, dmg, by) {
  if (!isHeuksu(by) || procLock) return;
  if (e.elite === 'thorns' && Math.random() < 0.3) hurtHeuksu(by, 1, Math.sign(cxOf(by) - cxOf(e)) || 1);
  if (e.dead || !save.boons || !save.boons.length) return;
  if (hasBoon('emberclaw') && Math.random() < 0.25) { e.burnT = 180; e.burnBy = by; }
  if (hasBoon('venom') && Math.random() < 0.25) { e.poisonT = Math.max(e.poisonT, 300); e.poisonDmg = Math.max(e.poisonDmg || 0, 1); e.poisonBy = by; }
  if (hasBoon('chain') && Math.random() < (resonance('thunder') ? 0.3 : 0.15)) lightning(cxOf(e), cyOf(e), 70, 2, Math.max(2, Math.round(dmg * 0.6)), by, e);
}
// 번개: (x, y) 근처 적 n명에게 피해
function lightning(x, y, range, n, dmg, by, skip) {
  const list = world.enemies.filter(o => !o.dead && o !== skip && !o.hidden && o.spawnT <= 0 && Math.hypot(cxOf(o) - x, cyOf(o) - y) < range)
    .sort((a, b) => Math.hypot(cxOf(a) - x, cyOf(a) - y) - Math.hypot(cxOf(b) - x, cyOf(b) - y)).slice(0, n);
  procLock = true;
  for (const o of list) {
    world.bolts.push({ x1: x, y1: y, x2: cxOf(o), y2: cyOf(o), life: 10 });
    hurtEnemy(o, dmg, Math.sign(cxOf(o) - x) || 1, false, by, 0.3);
  }
  procLock = false;
  if (list.length) sfx.shoot();
}
// 적이 쓰러졌을 때: 축복 · 정예 변이 · 보물 도깨비 · 저주받은 상자
function rogueOnKill(e, by) {
  if (world.kind !== 'stage') return;
  const cx = cxOf(e), cy = cyOf(e);
  if (hasBoon('blastcore') && !procLock) {
    const r = resonance('fire') ? 39 : 26;
    for (let a = 0; a < 12; a++) world.parts.push({ x: cx, y: cy, vx: Math.cos(a / 12 * Math.PI * 2) * r / 14, vy: Math.sin(a / 12 * Math.PI * 2) * r / 14, life: 14, max: 14, color: '#ff8a4a', size: 2, grav: 0 });
    procLock = true;
    for (const o of world.enemies) if (!o.dead && o !== e && o.spawnT <= 0 && Math.hypot(cxOf(o) - cx, cyOf(o) - cy) < r) hurtEnemy(o, 3, Math.sign(cxOf(o) - cx) || 1, false, by, 0.5);
    procLock = false;
  }
  if (hasBoon('plague') && e.poisonT > 0) for (const o of world.enemies) if (!o.dead && o !== e && Math.hypot(cxOf(o) - cx, cyOf(o) - cy) < 44) { o.poisonT = Math.max(o.poisonT, 240); o.poisonDmg = Math.max(o.poisonDmg || 0, 1); o.poisonBy = by; }
  if (hasBoon('goldhand')) { const g = 2 * world.goldMul; save.gold = (save.gold || 0) + g; popText(cx, e.y - 10, `+${g}G`, '#ffd84a', 6); }
  if (hasBoon('lucky') && e.elite) { save.hwan += 2; popText(cx, e.y - 16, '흑수환 +2', '#c89aff', 6); }
  if (hasBoon('soul') && isHeuksu(by) && by.down <= 0) by.hp = Math.min(by.maxHp, by.hp + 2);
  // 정예 변이
  if (e.elite === 'split') spawnAt([Math.floor(cx / T), Math.floor((e.y + e.h) / T) - 1], ['slime', 'slime']);
  if (e.elite === 'volatile') {
    addWarn(cx - 26, cy - 22, 52, 34, 48, z => {
      const zx = z.x + 26, zy = z.y + 17;
      burst(zx, zy, '#ff5a4a', 24, 2.6); world.shake = 6; sfx.boom();
      if (Math.hypot(cxOf(katsu) - zx, cyOf(katsu) - zy) < 30) hurtKatsu(2, Math.sign(cxOf(katsu) - zx) || 1);
      for (const h of world.heuksu) if (h.down <= 0 && Math.hypot(cxOf(h) - zx, cyOf(h) - zy) < 30) hurtHeuksu(h, 3, Math.sign(cxOf(h) - zx) || 1);
    });
    popText(cx, e.y - 8, '곧 터져요!', '#ff7a6a', 7);
  }
  // 보물 도깨비: 골드가 쏟아짐
  if (e.type === 'goblin') {
    for (let i = 0; i < 12; i++) world.pickups.push({ kind: 'gold', amount: 4, x: cx + rand(-6, 6), y: cy, vx: rand(-1.8, 1.8), vy: rand(-3.4, -1.4), w: 5, h: 5, onGround: false, life: 1500 });
    for (let i = 0; i < 3; i++) world.pickups.push({ kind: 'hwan', x: cx + rand(-6, 6), y: cy, vx: rand(-1, 1), vy: rand(-2.5, -1), w: 5, h: 5, onGround: false, life: 1500 });
    banner('보물 도깨비를 잡았다!'); sfx.gift();
  }
}
// 매 프레임 적에게: 화상 · 재생
function rogueEnemyTick(e) {
  if (e.burnT > 0) {
    e.burnT--;
    if (e.burnT % 30 === 0) {
      const d = resonance('fire') ? 2 : 1;
      e.hp -= d; popText(cxOf(e), e.y - 2, String(d), '#ff9a4a', 6);
      if (e.hp <= 0) { killEnemy(e, e.burnBy); return; }
    }
    if (tick % 5 === 0) world.parts.push({ x: cxOf(e) + rand(-4, 4), y: e.y + rand(0, 4), vx: 0, vy: -0.6, life: 14, max: 14, color: '#ff8a3a', size: 1, grav: 0 });
  }
  if (e.elite === 'regen' && tick % 60 === 0 && e.hp < e.maxHp) { const n = Math.max(1, Math.round(e.maxHp * 0.04)); e.hp = Math.min(e.maxHp, e.hp + n); popText(cxOf(e), e.y - 4, '+' + n, '#7dffa0', 6); }
}
// 보물 도깨비 AI: 가까운 상대에게서 도망치고, 시간이 지나면 사라짐
function goblinAI(e, d) {
  e.life--;
  if (e.life <= 0) { e.dead = true; e.escaped = true; smoke(cxOf(e), cyOf(e)); popText(cxOf(e), e.y - 8, '도망쳤다...', '#ffd84a', 7); return; }
  let threat = null, td = 100;
  for (const b of [katsu, ...world.heuksu.filter(h => h.down <= 0)]) { const dd = Math.hypot(cxOf(b) - cxOf(e), cyOf(b) - cyOf(e)); if (dd < td) { td = dd; threat = b; } }
  if (threat) {
    const away = Math.sign(cxOf(e) - cxOf(threat)) || 1;
    e.face = away; e.vx += (away * d.speed - e.vx) * 0.2;
    if (e.onGround && (e.hitWall || Math.random() < 0.02)) e.vy = -4.8;
    if (e.hitWall && e.onGround && Math.random() < 0.05) e.vx = -away * 3;
    if (!e.aggro) e.aggro = true;
  } else {
    e.vx *= 0.9;
    if (e.onGround && Math.random() < 0.01) { e.face = pick([-1, 1]); e.vx = e.face * 1.2; e.vy = -2.5; }
  }
  if (tick % 10 === 0) world.parts.push({ x: cxOf(e) + rand(-3, 3), y: e.y + rand(0, 4), vx: 0, vy: -0.3, life: 18, max: 18, color: '#ffe066', size: 1, grav: 0 });
}
ENEMY_AI.goblin = goblinAI;

// 주인공 회피: 번개 공명이면 회피할 때 주변 적에게 번개
function onHeroDash() {
  if (resonance('thunder')) lightning(cxOf(katsu), cyOf(katsu), 80, 2, 3, null, null);
}
// 아슬아슬한 회피 성공: 그림자 공명이면 주변 적 기절
function onHeroDodge() {
  if (!resonance('shadow')) return;
  for (const o of world.enemies) if (!o.dead && !o.mb && o.type !== 'boss' && Math.hypot(cxOf(o) - cxOf(katsu), cyOf(o) - cyOf(katsu)) < 60) o.stunT = Math.max(o.stunT || 0, 90);
  burst(cxOf(katsu), cyOf(katsu), '#b08aff', 14, 1.8);
}
// 불사조 깃털: 쓰러질 때 구역마다 한 번 바로 일어남
function rogueRevive(h) {
  if (!hasBoon('phoenix') || h.revived) return false;
  h.revived = true; h.hp = Math.ceil(h.maxHp / 2);
  burst(cxOf(h), cyOf(h), '#ff9a4a', 18, 2); popText(cxOf(h), h.y - 10, '불사조!', '#ffb04a', 8);
  return true;
}

/* ---------- 7. 기연 ---------- */
const EVENTS = {
  peddler: { name: '떠돌이 상인', color: '#ffd84a' },
  altar:   { name: '수상한 제단', color: '#ff5a5a' },
  jar:     { name: '도박 항아리', color: '#c89aff' },
  spring:  { name: '맑은 샘',     color: '#7ad8ff' },
  cursed:  { name: '저주받은 상자', color: '#b04aff' },
};
const hasGold = n => (save.gold || 0) >= n;
function nearEvent() {
  const K = katsu;
  return (world.events || []).find(v => !v.used && Math.abs(cxOf(v) - cxOf(K)) < 16 && Math.abs((v.y + v.h) - (K.y + K.h)) < 20);
}
function openEvent(v) {
  const K = katsu, leave = { name: '그냥 지나간다', desc: '', color: '#a89cb8', act: () => {} };
  switch (v.kind) {
    case 'peddler': {
      v.bought = v.bought || {};
      const opt = (key, name, desc, cost, fn) => ({ name: `${name} — 골드 ${cost}`, desc, color: '#ffd84a', disabled: v.bought[key] || !hasGold(cost),
        act: () => { save.gold -= cost; v.bought[key] = true; sfx.coin(); fn(); } });
      openChoice('떠돌이 상인', `"좋은 물건 있수다." (가진 골드 ${save.gold || 0})`, [
        opt('boon', '축복 하나 고르기', '3장 중 1장 (이 라운드 동안)', 90, () => offerBoons('떠돌이 상인의 축복')),
        opt('heal', '흑수 모두 치료', '쓰러진 흑수도 일으키고 체력을 가득 채움', 40, () => { world.heuksu.forEach(h => { h.down = 0; h.hp = h.maxHp; }); chatLog('떠돌이 상인', '흑수들의 상처를 모두 치료했어요.', '#ffd84a'); }),
        opt('hwan', '흑수환 6개', '흑수 강화에 쓰는 흑수환', 60, () => { save.hwan += 6; chatLog('떠돌이 상인', '흑수환 6개를 샀어요.', '#ffd84a'); }),
        leave,
      ], 'list');
      break;
    }
    case 'altar':
      openChoice('수상한 제단', '붉은 불꽃이 무언가를 바라고 있다...', [
        { name: '피를 바친다 (주인공 체력 -3)', desc: '축복을 하나 고름', color: '#ff6a6a', disabled: K.hp <= 3,
          act: () => { v.used = true; K.hp -= 3; popText(cxOf(K), K.y - 6, '-3', '#ff7b7b'); sfx.hurt(); offerBoons('제단의 축복'); } },
        { name: '흑수환 8개를 바친다', desc: '무작위 유물 (유물을 모두 가졌다면 흑수환 16개)', color: '#c89aff', disabled: save.hwan < 8,
          act: () => { v.used = true; save.hwan -= 8; altarRelic(); } },
        leave,
      ], 'list');
      break;
    case 'jar':
      openChoice('도박 항아리', `"넣으면 불어나고, 아니면 그만이지." (가진 골드 ${save.gold || 0})`, [
        { name: '골드 30을 넣는다', desc: '55% 확률로 골드 80이 나옴', color: '#ffd84a', disabled: !hasGold(30),
          act: () => { v.used = true; save.gold -= 30; if (Math.random() < 0.55) jarWin('골드 80!', () => { save.gold += 80; }); else jarLose(false); } },
        { name: '골드 80을 넣는다', desc: '45% 확률로 축복 고르기, 실패하면 적이 튀어나옴', color: '#ff9a6a', disabled: !hasGold(80),
          act: () => { v.used = true; save.gold -= 80; if (Math.random() < 0.45) jarWin('축복!', () => offerBoons('항아리의 축복')); else jarLose(true); } },
        leave,
      ], 'list');
      break;
    case 'spring':
      v.used = true;
      K.hp = K.maxHp; world.heuksu.forEach(h => { h.down = 0; h.hp = h.maxHp; });
      burst(cxOf(v), v.y, '#7ad8ff', 24, 1.8); sfx.solve();
      banner('맑은 샘: 모두 기운을 되찾았다!');
      chatLog('기연', '맑은 샘물로 주인공과 흑수 모두 체력을 회복했어요.', '#7ad8ff');
      break;
    case 'cursed':
      openChoice('저주받은 상자', '쇠사슬이 감긴 상자에서 살기가 느껴진다...', [
        { name: '연다', desc: '정예 적 3마리가 나타남 → 모두 쓰러뜨리면 축복 고르기 + 골드 50', color: '#b04aff',
          act: () => { v.used = true; cursedFight(v); } },
        leave,
      ], 'list');
      break;
  }
}
function jarWin(what, fn) { burst(cxOf(katsu), katsu.y, '#ffd84a', 18, 1.8); banner(`항아리 대박! ${what}`); sfx.gift(); fn(); }
function jarLose(spawn) {
  banner('항아리가 깨졌다... 꽝!'); sfx.fail ? sfx.fail() : sfx.hurt();
  if (spawn) spawnAt([Math.floor(cxOf(katsu) / T) + 3, Math.floor((katsu.y + katsu.h) / T) - 1], enemyPool().slice(0, 3));
}
function altarRelic() {
  const left = RELICS.filter(r => !hasRelic(r.id));
  if (!left.length) { save.hwan += 16; chatLog('제단', '흑수환 16개가 되돌아왔어요.', '#c89aff'); return; }
  const R = pick(left);
  save.relics.push(R.id);
  if (R.id === 'jade') { katsu.maxHp = katsuMaxHp(); katsu.hp += 3; }
  refreshStats();
  world.popup = { title: '제단이 유물을 내렸다!', icon: 'relic:' + R.id, name: R.name, desc: R.desc, t: 0 };
  chatLog('제단', `유물 「${R.name}」을(를) 얻었어요! ${R.desc}`, '#ffe066');
  sfx.gift();
}
// 이 라운드에 어울리는 적 종류 (라운드가 오를수록 강한 종류가 섞임)
function enemyPool() {
  const i = world.idx, all = ['thief', 'spear', 'archer', 'slime', 'bat'];
  if (i >= 3) all.push('shield');
  if (i >= 5) all.push('knight');
  return all.sort(() => Math.random() - 0.5);
}
function cursedFight(v) {
  const list = enemyPool().slice(0, 3);
  const before = new Set(world.enemies);
  spawnAt([Math.floor(cxOf(v) / T), Math.floor((v.y + v.h) / T) - 1], list);
  v.foes = world.enemies.filter(e => !before.has(e));
  v.foes.forEach(e => { e.elite = null; maybeElite(e, 1); e.aggro = true; });
  banner('저주받은 상자: 정예 적이 튀어나왔다!'); sfx.boom(); world.shake = 5;
}
// 매 프레임: 기연 상호작용, 저주받은 상자 싸움 결과, 주인공 회복(생명의 이슬), 번개 효과
function updateRogue() {
  if (world.kind !== 'stage') return;
  const v = nearEvent();
  if (v && input.pressed('interact')) openEvent(v);
  for (const ev of world.events || []) if (ev.foes && !ev.paid && ev.foes.every(e => e.dead)) {
    ev.paid = true; save.gold = (save.gold || 0) + 50;
    chatLog('저주받은 상자', '정예를 모두 물리쳤어요! 골드 +50', '#b04aff');
    offerBoons('저주받은 상자의 축복');
  }
  if (hasBoon('dew') && world.time % 900 === 0 && katsu.hp < katsu.maxHp) { katsu.hp++; popText(cxOf(katsu), katsu.y - 8, '+1', '#7dffa0', 6); }
  for (const b of world.bolts || []) b.life--;
  if (world.bolts) world.bolts = world.bolts.filter(b => b.life > 0);
}

/* ---------- 8. 그리기 ---------- */
// 정예 적 표시: 색 기운 + 머리 위 이름표
function drawEliteMark(e) {
  const A = AFFIXES[e.elite];
  if (!A || e.dead || e.hidden) return;
  ctx.globalAlpha = 0.35 + Math.sin(tick * 0.15) * 0.15;
  ctx.strokeStyle = A.color; ctx.lineWidth = 1; ctx.strokeRect(e.x - 1.5, e.y - 1.5, e.w + 3, e.h + 3);
  ctx.globalAlpha = 1;
  if (Math.hypot(cxOf(e) - cxOf(katsu), cyOf(e) - cyOf(katsu)) < 110) text(A.name, cxOf(e), e.y - 15, 5.5, A.color, 'center');
}
function drawGoblin(e) {
  const x = e.x, y = e.y, f = e.face || 1, b = Math.abs(Math.sin(tick * 0.4)) * (e.onGround ? 1 : 0);
  ctx.globalAlpha = e.life < 180 && tick % 8 < 4 ? 0.5 : 1;
  vRound('#6a4a1a', x + (f > 0 ? -3 : e.w - 2), y + 1 - b, 5, 7, 2);                 // 등에 멘 자루
  vCircle('#ffd84a', x + (f > 0 ? -1 : e.w), y + 1 - b, 1.2);
  vRound(e.hurtT > 0 ? '#fff' : '#e8c04a', x, y + 2 - b, e.w, e.h - 2, 3);           // 몸
  vPath('#c08a2a', () => { ctx.moveTo(x + 2, y + 3 - b); ctx.lineTo(x + 3.5, y - 1.5 - b); ctx.lineTo(x + 5, y + 3 - b); ctx.closePath(); });   // 뿔
  px(x + e.w / 2 + f * 1.5 - 1, y + 5 - b, 1, 1.4, '#1a120a'); px(x + e.w / 2 + f * 1.5 + 1.5, y + 5 - b, 1, 1.4, '#1a120a');
  px(x + 2, y + e.h - 1, 2, 1, '#6a4a1a'); px(x + e.w - 4, y + e.h - 1, 2, 1, '#6a4a1a');
  ctx.globalAlpha = 1;
}
function drawEvent(v) {
  const E = EVENTS[v.kind], x = v.x, y = v.y, cx = x + v.w / 2, by = y + v.h;
  ctx.globalAlpha = v.used ? 0.45 : 1;
  switch (v.kind) {
    case 'peddler':
      vRound('#5a4632', cx - 7, by - 12, 7, 9, 2);                                          // 짐 보따리
      vRound('#3a2e4a', cx - 2, by - 13, 8, 13, 3);                                         // 두건 쓴 몸
      vCircle('#e8d0b0', cx + 2, by - 10, 2.2); vPath('#2a2038', () => { ctx.moveTo(cx - 2, by - 9); ctx.lineTo(cx + 2, by - 15); ctx.lineTo(cx + 6, by - 9); ctx.closePath(); });
      vCircle(tick % 40 < 20 ? '#ffd84a' : '#ffb84a', cx + 7, by - 6, 1.6); vLine('#8a7a5a', 0.4, [cx + 6, by - 9, cx + 7, by - 7.5]);
      break;
    case 'altar':
      vRound('#6a6070', cx - 7, by - 7, 14, 7, 1); vRound('#8a8094', cx - 8, by - 8, 16, 2, 1);
      vPath('#ff5a3a', () => { const f = Math.sin(tick * 0.3); ctx.moveTo(cx - 3, by - 8); ctx.quadraticCurveTo(cx - 2, by - 13 - f, cx, by - 16 - f); ctx.quadraticCurveTo(cx + 2, by - 13 + f, cx + 3, by - 8); ctx.closePath(); });
      vCircle('#ffd0a0', cx, by - 10, 1);
      break;
    case 'jar':
      vPath('#8a5a3a', () => ctx.ellipse(cx, by - 6, 6, 6.5, 0, 0, Math.PI * 2)); vRound('#6a422a', cx - 3.5, by - 14, 7, 3, 1);
      vPath('#a06a44', () => ctx.ellipse(cx - 2, by - 8, 1.6, 3, 0, 0, Math.PI * 2));
      if (!v.used) text('?', cx, by - 25 + Math.sin(tick * 0.1) * 1.5, 7, '#ffd84a', 'center');
      break;
    case 'spring':
      vPath('#5a6a7a', () => ctx.ellipse(cx, by - 2, 8, 3, 0, 0, Math.PI * 2));
      vPath(v.used ? '#3a5a6a' : '#6ad0ff', () => ctx.ellipse(cx, by - 2.5, 6.5, 2, 0, 0, Math.PI * 2));
      if (!v.used && tick % 20 === 0) world.parts.push({ x: cx + rand(-5, 5), y: by - 3, vx: 0, vy: -0.4, life: 24, max: 24, color: '#bff0ff', size: 1, grav: 0 });
      break;
    case 'cursed':
      vRound('#3a2048', cx - 6, by - 9, 12, 9, 1.5); vRound('#5a3078', cx - 6, by - 10, 12, 3, 1.5);
      vLine('#9a9aa8', 0.8, [cx - 6, by - 4, cx + 6, by - 7]); vLine('#9a9aa8', 0.8, [cx - 6, by - 7, cx + 6, by - 4]);
      vCircle(v.used ? '#4a3060' : (tick % 30 < 15 ? '#e070ff' : '#a040d0'), cx, by - 5.5, 1.4);
      break;
  }
  ctx.globalAlpha = 1;
  if (!v.used && Math.abs(cx - cxOf(katsu)) < 60 && Math.abs(by - (katsu.y + katsu.h)) < 40) {
    const near = nearEvent() === v;
    text(near ? `E: ${E.name}` : E.name, cx, y - 14, 6.5, near ? '#ffe8a0' : E.color, 'center');
  }
}
// 월드 위에 그리는 것들 (game.js의 drawWorldScene에서 부름)
function drawRogueWorld() {
  if (world.kind !== 'stage') return;
  for (const v of world.events || []) drawEvent(v);
  for (const e of world.enemies) if (e.elite) drawEliteMark(e);
  for (const b of world.bolts || []) {
    ctx.globalAlpha = b.life / 10;
    const mx = (b.x1 + b.x2) / 2 + rand(-4, 4), my = (b.y1 + b.y2) / 2 + rand(-4, 4);
    vLine('#bfeaff', 1, [b.x1, b.y1, mx, my, b.x2, b.y2]);
    ctx.globalAlpha = 1;
  }
}
// 화면 오른쪽: 지금 고른 길과 축복 (채팅 중에는 축복 이름까지)
function drawRogueHud() {
  if (world.kind !== 'stage') return;
  let y = 84;
  if (world.mod) { text(PATHS[world.mod].name, W - 5, y, 6.5, PATHS[world.mod].color, 'right'); y += 9; }
  const b = myBoons();
  if (!b.length) return;
  const parts = Object.keys(ELEMENTS).filter(el => elCount(el)).map(el => ({ el, n: elCount(el) }));
  let x = W - 5;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i], E = ELEMENTS[p.el], s = `${E.name}${p.n}${p.n >= 2 ? '★' : ''}`;
    ctx.font = `6.5px ${FONT}`; const w = ctx.measureText(s).width;
    text(s, x, y, 6.5, E.color, 'right'); x -= w + 5;
  }
  text('축복', x, y, 6.5, '#e8e0f0', 'right');
  if (chatOpen) b.forEach((id, i) => { const B = boonById(id); text(`${B.name}: ${B.desc}`, W - 5, y + 10 + i * 8, 5.5, ELEMENTS[B.el].color, 'right'); });
}
