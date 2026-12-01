'use strict';
/* =============================================================
   areas.js — 맵 검사 도구와 탐험 구역 자동 생성
   1) 맵 검사: 주인공의 실제 이동 능력(점프 4칸, 몸 폭 2칸, 묘의 업어 넘기기)으로
      출구까지 갈 수 있는지, 빠지면 못 나오는 구덩이가 있는지, 못 여는 보물 상자가 있는지 확인
   2) 탐험 구역: 라운드마다 기존 맵 앞에 붙는 넓은 구역을 테마에 맞춰 만들고,
      검사를 통과한 것만 사용
   ============================================================= */

/* ---------- 1. 맵 검사 ---------- */
// 맵 m의 칸 값 (맵 밖은 벽)
function tAt(m, x, y) {
  if (x < 0 || x >= m.w || y < 0 || y >= m.h) return 1;
  return m.g[y * m.w + x];
}
// 주인공이 서 있을 수 있는 칸: 비어 있고, 머리 위가 벽이 아니고, 발밑이 땅·발판이고, 몸 폭(2칸)이 들어갈 자리
function heroStand(m, x, y) {
  if (tAt(m, x, y) !== 0 || tAt(m, x, y - 1) === 1 || tAt(m, x, y + 1) === 0) return false;
  const side = d => tAt(m, x + d, y) !== 1 && tAt(m, x + d, y - 1) !== 1;
  return side(-1) || side(1);
}
// (x, y)에서 아래로 떨어지면 처음 서게 되는 칸의 y (없으면 -1)
function heroFall(m, x, y) {
  for (let yy = y; yy < m.h - 1; yy++) { if (tAt(m, x, yy) === 1) return -1; if (heroStand(m, x, yy)) return yy; }
  return -1;
}
// 묘가 업어서 내려 줄 곳 (게임 속 carryTarget과 같은 방식)
function carryLand(m, kx, ky, dir) {
  if (dir === 'up') {
    for (let up = 3; up < 16; up++) for (let dx = 0; dx <= 14; dx++) for (const s of dx === 0 ? [0] : [-dx, dx]) {
      const tx = kx + s, ty = ky - up;
      if (tAt(m, tx, ty) === 0 && tAt(m, tx, ty - 1) === 0 && tAt(m, tx, ty + 1) !== 0 && heroStand(m, tx, ty)) return [tx, ty];
    }
    return null;
  }
  let start = 8;
  for (let d = 1; d <= 26; d++) { const tx = kx + dir * d; if (tx <= 0 || tx >= m.w - 1) break; if (tAt(m, tx, ky) === 1 || tAt(m, tx, ky - 1) === 1) { start = d + 1; break; } }
  for (let d = start; d <= start + 18; d++) {
    const tx = kx + dir * d;
    if (tx <= 0 || tx >= m.w - 1) break;
    if (tAt(m, tx, ky) === 1 || tAt(m, tx, ky - 1) === 1) continue;
    for (const dy of [0, -1, 1, -2, 2, -3, 3, 4, 5, 6]) if (heroStand(m, tx, ky + dy) && heroStand(m, tx + dir, ky + dy)) return [tx + dir, ky + dy];
  }
  return null;
}
// 주인공의 길 지도: 칸 번호 → 갈 수 있는 칸 번호 목록
function heroGraph(m, carry) {
  const E = new Map(), id = (x, y) => y * m.w + x;
  const UPX = { 1: 4, 2: 4, 3: 3, 4: 2 };            // 오르는 높이별로 옆으로 갈 수 있는 거리
  for (let y = 1; y < m.h - 1; y++) for (let x = 1; x < m.w - 1; x++) {
    if (!heroStand(m, x, y)) continue;
    const out = new Set();
    for (const s of [-1, 1]) {
      const nx = x + s;
      if (heroStand(m, nx, y)) out.add(id(nx, y));
      else if (tAt(m, nx, y) !== 1 && tAt(m, nx, y - 1) !== 1) { const fy = heroFall(m, nx, y + 1); if (fy > 0) out.add(id(nx, fy)); }
    }
    if (tAt(m, x, y + 1) === 2) { const fy = heroFall(m, x, y + 2); if (fy > 0) out.add(id(x, fy)); }
    for (let dy = 1; dy <= 4; dy++) {
      if (tAt(m, x, y - dy - 1) === 1) break;
      for (let dx = -UPX[dy]; dx <= UPX[dy]; dx++) {
        const tx = x + dx, ty = y - dy;
        if (!heroStand(m, tx, ty)) continue;
        let ok = true;
        for (let xx = Math.min(x, tx); xx <= Math.max(x, tx); xx++) if (tAt(m, xx, ty - 1) === 1 || (xx !== tx && tAt(m, xx, ty) === 1)) { ok = false; break; }
        if (ok) out.add(id(tx, ty));
      }
    }
    for (const s of [-1, 1]) for (let dx = 2; dx <= 5; dx++) {
      let ok = true;
      for (let k = 1; k < dx; k++) if (tAt(m, x + s * k, y) === 1 || tAt(m, x + s * k, y - 1) === 1) { ok = false; break; }
      if (!ok) break;
      for (let dy = 0; dy <= 3; dy++) if (heroStand(m, x + s * dx, y + dy)) { out.add(id(x + s * dx, y + dy)); break; }
    }
    if (carry) for (const dir of [-1, 1, 'up']) { const l = carryLand(m, x, y, dir); if (l) out.add(id(l[0], l[1])); }
    E.set(id(x, y), [...out]);
  }
  return E;
}
// 맵 검사. info: { start, exit, chests, beacon } (타일 좌표). opts.carry: 묘의 업어 넘기기 사용 가능
function validateLevel(m, info, opts = {}) {
  const E = heroGraph(m, !!opts.carry), id = (x, y) => y * m.w + x;
  const nodeNear = (tx, ty) => { for (let dy = 0; dy <= 3; dy++) for (const dx of [0, -1, 1]) { const k = id(tx + dx, ty + dy); if (E.has(k)) return k; } return -1; };
  const start = nodeNear(info.start[0], info.start[1]);
  const issues = [];
  if (start < 0) return { ok: false, issues: ['시작 위치에 설 수 없음'] };
  // 시작점에서 갈 수 있는 칸
  const reach = new Set([start]), q = [start];
  for (let i = 0; i < q.length; i++) for (const n of E.get(q[i]) || []) if (!reach.has(n)) { reach.add(n); q.push(n); }
  // 목표 칸 (출구 또는 봉화대)
  const goals = [];
  if (info.exit) { for (let dy = -2; dy <= 0; dy++) for (let dx = -1; dx <= 1; dx++) { const k = id(info.exit[0] + dx, info.exit[1] + dy); if (E.has(k)) goals.push(k); } }
  if (info.beacon) { const b = info.beacon; for (let y = b[1]; y < b[1] + b[3]; y++) for (let x = b[0]; x < b[0] + b[2]; x++) if (E.has(id(x, y))) goals.push(id(x, y)); }
  if (goals.length) {
    if (!goals.some(g => reach.has(g))) issues.push('출구(목표)에 갈 수 없음');
    // 출구로 돌아갈 수 없는 칸 (한 번 들어가면 갇히는 곳)
    const rev = new Map();
    for (const [a, outs] of E) for (const b of outs) { if (!rev.has(b)) rev.set(b, []); rev.get(b).push(a); }
    const back = new Set(goals), q2 = goals.slice();
    for (let i = 0; i < q2.length; i++) for (const n of rev.get(q2[i]) || []) if (!back.has(n)) { back.add(n); q2.push(n); }
    const traps = [...reach].filter(n => !back.has(n));
    if (traps.length) issues.push(`갇히는 곳 ${traps.length}칸 (예: ${traps.slice(0, 4).map(n => `(${n % m.w},${Math.floor(n / m.w)})`).join(' ')})`);
  }
  // 보물 상자: 벽 속에 묻혔거나 닿을 수 없는 것
  (info.chests || []).forEach(([tx, ty]) => {
    if (tAt(m, tx, ty) === 1) { issues.push(`상자 (${tx},${ty}) 벽 속에 묻힘`); return; }
    let ok = false;
    for (let dx = -1; dx <= 1 && !ok; dx++) if (reach.has(id(tx + dx, ty))) ok = true;
    if (!ok) issues.push(`상자 (${tx},${ty}) 닿을 수 없음`);
  });
  return { ok: !issues.length, issues, reach: reach.size };
}

/* ---------- 2. 탐험 구역 자동 생성 ----------
   땅 높이를 조금씩(3칸 이하) 바꾸며 이어 가고, 계단 발판으로 오르는 높은 길과 상자, 적 무리를 배치.
   만든 뒤 validateLevel을 통과해야만 사용 (실패하면 다른 시드로 다시 만듦) */
// 라운드별로 탐험 구역에 나오는 적
const AREA_POOLS = [
  ['slime', 'thief'], ['slime', 'thief', 'spear'], ['slime', 'thief', 'spear'], ['bat', 'slime', 'thief'],
  ['thief', 'spear', 'slime', 'bat'], ['shield', 'spear', 'archer'], ['bat', 'thief', 'spear', 'shield'],
  ['spear', 'archer', 'shield', 'bat'], ['knight', 'shield', 'spear', 'archer'], ['slime', 'spear', 'knight', 'archer', 'bat'],
  ['archer', 'spear', 'shield', 'thief'], ['knight', 'archer', 'spear', 'shield'], ['knight', 'shield', 'archer', 'bat'],
];
const AREA_NAMES = {
  slum: ['장터로 가는 샛길', '빨래 널린 골목'], market: ['천막 사이 골목', '창고 뒤편'], sewer: ['바깥 수로', '무너진 배수관'],
  forest: ['안개 낀 오솔길', '이끼 덮인 비탈'], cave: ['굴 입구', '박쥐 둥지'], bridge: ['절벽 길', '협곡 언저리'],
  moat: ['물 빠진 수로', '쇠사슬 다리 밑'], rampart: ['성벽 바깥 길', '망루 아래'], prison: ['감옥 마당', '간수 숙소'],
  plaza: ['왕도 외곽', '불탄 시장 거리'], rooftop: ['처마 밑 골목', '종루 가는 길'], garden: ['연못가 정원', '대나무 숲길'],
  throne: ['대관원 회랑', '금빛 계단'],
};
function areaCount(stageIdx) { return stageIdx === 0 ? 1 : 2; }
function generateArea(stageIdx, areaNo, seed0) {
  for (let tryNo = 0; tryNo < 20; tryNo++) {
    const g = buildAreaOnce(stageIdx, areaNo, seed0 + tryNo * 101, tryNo >= 14);
    const r = validateLevel(g.map, g.info, { carry: false });
    if (r.ok) return g;
  }
  return buildAreaOnce(stageIdx, areaNo, seed0, true);   // 마지막 수단: 가장 단순한 지형
}
function buildAreaOnce(stageIdx, areaNo, seed, simple) {
  const rnd = mulberry32(seed);
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const theme = STAGES[stageIdx].theme, inside = !!THEMES[theme].inside;
  const Wd = Math.min(260, 190 + stageIdx * 6), Hd = 48;
  const M = makeMap(Wd, Hd);
  M.border();
  // 땅 높이: 구간마다 3칸 이내로 오르내림, 가끔 얕은 구덩이(깊이 3)
  const ground = new Array(Wd).fill(36);
  let x = 1, gy = 36;
  while (x < Wd - 1) {
    let len = ri(6, 14);
    if (x < 10) len = 10 - x;
    else if (x > Wd - 18) len = Wd - 1 - x;
    else if (!simple) {
      const roll = rnd();
      if (roll < 0.12) {                              // 얕은 구덩이
        const pw = ri(3, 5);
        for (let k = 0; k < pw && x + k < Wd - 1; k++) ground[x + k] = Math.min(44, gy + 3);
        x += pw; continue;
      }
      gy = Math.max(24, Math.min(42, gy + ri(-3, 3)));
    }
    for (let k = 0; k < len && x + k < Wd - 1; k++) ground[x + k] = gy;
    x += len;
  }
  for (let c = 1; c < Wd - 1; c++) M.fill(c, ground[c], 1, Hd - ground[c]);
  // 실내 테마는 천장 (땅에서 14~17칸 위, 부드럽게 오르내림)
  if (inside) {
    let ch = 15;
    for (let c = 1; c < Wd - 1; c++) {
      if (c % 6 === 0) ch = Math.max(14, Math.min(17, ch + ri(-1, 1)));
      const top = Math.max(1, Math.min(...ground.slice(Math.max(1, c - 2), Math.min(Wd - 1, c + 3))) - ch);
      M.fill(c, 1, 1, top - 1);
    }
  }
  const info = { start: [4, ground[4] - 1], exit: [Wd - 7, ground[Wd - 7] - 1], groups: [], chests: [] };
  const pool = AREA_POOLS[stageIdx];
  const groupSize = () => Math.min(5, 2 + Math.floor(stageIdx / 3) + ri(0, 1));
  const makeGroup = (gx, gyStand) => { const list = []; for (let k = 0, n = groupSize(); k < n; k++) list.push(pool[ri(0, pool.length - 1)]); info.groups.push({ at: [gx, gyStand], list }); };
  // 계단 발판으로 오르는 높은 길 (위에 상자나 적 무리)
  let c = 18;
  while (c < Wd - 26) {
    if (!simple && rnd() < 0.6) {
      const base = Math.min(ground[c], ground[c + 3], ground[c + 6]);
      const flatOK = Math.max(...ground.slice(c, c + 16)) - Math.min(...ground.slice(c, c + 16)) <= 3;
      if (flatOK) {
        const top = Math.min(...ground.slice(c, c + 16));
        M.plat(c, top - 3, 4); M.plat(c + 3, top - 6, 4);
        const wlen = ri(6, 12);
        M.plat(c + 6, top - 9, wlen);                  // 높은 길
        if (rnd() < 0.55) info.chests.push([c + 6 + wlen - 2, top - 10]);
        else makeGroup(c + 6 + Math.floor(wlen / 2), top - 10);
        void base;
        c += 6 + wlen + ri(8, 14);
        continue;
      }
    }
    c += ri(8, 14);
  }
  // 땅 위의 적 무리 (시작과 출구 근처는 비움)
  for (let gx = 26; gx < Wd - 16; gx += ri(22, 32)) {
    // 구덩이나 턱이 없는 평평한 곳을 찾아 적 무리를 놓음 (앞뒤로 조금 옮겨 봄)
    let px0 = -1;
    for (const d of [0, 2, -2, 4, -4, 6, -6]) { const q = gx + d; if (q > 20 && q < Wd - 12 && ground.slice(q - 3, q + 4).every(v => v === ground[q]) && Math.min(...ground.slice(q - 8, q + 9)) >= ground[q] - 1) { px0 = q; break; } }
    if (px0 > 0) makeGroup(px0, ground[px0] - 1);
  }
  // 작은 바위·상자 더미 (2칸 높이, 넘어갈 수 있음)
  if (!simple) for (let k = 0; k < 6; k++) {
    const bx = ri(14, Wd - 20), gy = ground[bx];
    // 바위 양옆 5칸까지 땅이 평평하고 다른 바위·벽이 없어야 함 (좁은 틈이 생겨 적이 갇히지 않게)
    let ok = true;
    for (let x = bx - 5; x <= bx + 6 && ok; x++) if (ground[x] !== gy || tAt(M, x, gy - 1) !== 0 || tAt(M, x, gy - 2) !== 0) ok = false;
    // 적 무리 바로 옆에는 두지 않음
    if (ok && info.groups.some(g => Math.abs(g.at[0] - bx) < 8 && Math.abs(g.at[1] - (gy - 1)) < 3)) ok = false;
    if (ok) M.fill(bx, gy - 2, 2, 2);
  }
  // 땅 위 상자가 하나도 없으면 하나는 둠
  if (!info.chests.length) { const cx = Math.floor(Wd / 2); info.chests.push([cx, ground[cx] - 1]); }
  // 상자 자리가 막히지 않게 비움 (바위 더미와 겹친 경우)
  info.chests = info.chests.filter(([tx, ty]) => tAt(M, tx, ty) === 0 && tAt(M, tx, ty + 1) !== 0);
  const names = AREA_NAMES[theme] || ['바깥 길', '샛길'];
  return { map: M, info, name: names[areaNo % names.length] };
}
