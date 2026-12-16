'use strict';
/* =============================================================
   patterns.js — 적의 공격 패턴 · 투사체 · 위험 표시
   - 적마다 2가지 안팎의 특수 공격이 있고, 모두 "준비 동작(빨갛게 번쩍 + 위험 표시)" 뒤에 나감
   - 특수 공격은 주로 주인공을 노림 → 주인공은 이동 · 점프 · 회피(Shift)로 피해야 함
   - 한꺼번에 특수 공격을 하는 적 수는 제한 (라운드가 오를수록 조금씩 늘어남)
   ============================================================= */

/* ---------- 1. 공통 도구 ---------- */
// 화면 안(또는 가장자리 pad 안)에 있는 적인지: 화면 밖 적은 특수 공격을 하지 않음 (억울한 피격 방지)
function onScreen(e, pad = 0) {
  const c = world.cam;
  return cxOf(e) > c.x - pad && cxOf(e) < c.x + W + pad && cyOf(e) > c.y - pad && cyOf(e) < c.y + H + pad;
}
// 동시에 특수 공격을 할 수 있는 적의 수 (1~3라운드 1마리, 3라운드마다 1마리씩 늘어 13라운드 5마리)
function patternSlots() { return 1 + Math.floor(enemyLevel() / 3); }
// 지금 특수 공격을 시작해도 되는지
function canPattern(e) {
  if (e.pat || e.cd > 0 || e.hidden || !onScreen(e, -6) || katsu.hideT > 0 || world.won || world.dying) return false;
  let n = 0;
  for (const o of world.enemies) if (o.pat && !o.dead) n++;
  return n < patternSlots();
}
// 특수 공격 시작: tell = 준비 동작 시간 (프레임)
function startPat(e, name, tell, extra) {
  e.pat = Object.assign({ name, t: 0, tell, tellMax: tell, hitSet: new Set() }, extra || {});
  e.vx *= 0.3;
}
// 특수 공격 끝: cd 프레임 뒤에 다시 쓸 수 있음
function endPat(e, cd) {
  e.pat = null;
  e.cd = cd * rand(0.85, 1.2) / (e.elite === 'swift' ? 1.3 : 1);
}
// 주인공까지의 거리 정보
function toHero(e) {
  const K = katsu, dx = cxOf(K) - cxOf(e), dy = cyOf(K) - cyOf(e);
  return { dx, dy, d: Math.hypot(dx, dy) };
}
// 몸통 박치기 판정: 이번 특수 공격 동안 같은 대상은 한 번만 맞음
function bodySlam(e, box, dmg, knock = 0) {
  const p = e.pat, dir = Math.sign(cxOf(katsu) - cxOf(e)) || e.face;
  if (!p.hitSet.has(katsu) && overlap(box, katsu)) {
    p.hitSet.add(katsu);
    hurtKatsu(dmg, dir, e);
    if (knock && katsu.dodge <= 0) { katsu.vx = dir * knock; katsu.vy = -2.4; }
  }
  for (const h of world.heuksu) {
    if (h.down > 0 || p.hitSet.has(h) || !overlap(box, h)) continue;
    p.hitSet.add(h); hurtHeuksu(h, dmg + 1, Math.sign(cxOf(h) - cxOf(e)) || 1);
  }
}
// 적 투사체 만들기 (heroOnly: 흑수는 통과하고 주인공만 맞음 → 주인공이 직접 피해야 함)
const PROJ_SIZE = { acid: [4, 4], star: [4, 4], sonic: [8, 8], javelin: [9, 2], orb: [5, 5], arrow: [6, 2], rock: [6, 6] };
function shoot(kind, x, y, vx, vy, o = {}) {
  const [w, h] = PROJ_SIZE[kind] || [4, 4];
  world.projs.push(Object.assign({ kind, team: 'enemy', x: x - w / 2, y: y - h / 2, w, h, vx, vy, dmg: 1, life: 180, heroOnly: true }, o));
}
// 중력을 받아 포물선으로 날아가 (tx, ty)에 떨어지도록 속도 계산
function lobVel(x, y, tx, ty, g) {
  const dist = Math.abs(tx - x);
  const tt = clamp(dist / 2.2, 28, 60);                       // 날아가는 시간 (프레임)
  return { vx: (tx - x) / tt, vy: (ty - y - 0.5 * g * tt * tt) / tt };
}
// (x, y) 아래쪽 첫 바닥의 높이(px). 없으면 y 그대로
function groundBelow(x, y) {
  const tx = Math.floor(x / T);
  for (let ty = Math.floor(y / T); ty < Math.floor(y / T) + 24; ty++) if (tileAt(tx, ty) !== 0 && tileAt(tx, ty - 1) === 0) return ty * T;
  return y;
}

/* ---------- 2. 위험 표시(warn)와 바닥 함정(hazard) ---------- */
// 위험 표시: 붉은 구역이 차오르다가 다 차면 fire()가 실행됨
function addWarn(x, y, w, h, t, fire, color = '#ff4a4a') {
  if (!world.warns) world.warns = [];
  world.warns.push({ x, y, w, h, t, max: t, fire, color });
}
// 바닥 함정: life 동안 남아서 밟은 주인공에게 피해 (산성 웅덩이 등)
function addHazard(x, y, w, h, life, kind, dmg = 1) {
  if (!world.hazards) world.hazards = [];
  world.hazards.push({ x, y, w, h, life, max: life, kind, dmg });
}
function updatePatternFx() {
  if (world.warns) {
    for (const z of world.warns) if (--z.t <= 0) z.fire(z);
    world.warns = world.warns.filter(z => z.t > 0);
  }
  if (world.hazards) {
    for (const z of world.hazards) {
      z.life--;
      if (overlap(z, katsu)) hurtKatsu(z.dmg, Math.sign(katsu.vx) || 1);
      if (tick % 8 === 0) world.parts.push({ x: z.x + rand(0, z.w), y: z.y, vx: 0, vy: -rand(0.2, 0.6), life: 14, max: 14, color: z.kind === 'fire' ? '#ff9a4a' : '#9aff6a', size: 1, grav: 0 });
    }
    world.hazards = world.hazards.filter(z => z.life > 0);
  }
}
// 투사체가 벽·바닥에 닿았을 때: 산성은 웅덩이를 남기고, 창은 꽂혀서 사라짐
function projLand(p) {
  if (p.kind === 'acid') {
    const gy = groundBelow(p.x + p.w / 2, p.y - 4);
    addHazard(p.x + p.w / 2 - 10, gy - 3, 20, 3, 200, 'acid');
    burst(p.x, p.y, '#9aff6a', 6, 1);
  }
  if (p.kind === 'rock') { burst(p.x, p.y, '#b0a090', 8, 1.4); world.shake = Math.max(world.shake, 2); }
}

/* ---------- 3. 적마다 특수 공격 시작 조건 ---------- */
// 고를 수 있는 공격 중 하나를 골라 시작. 시작했으면 true
const PAT_START = {
  slime(e) {
    const h = toHero(e);
    if (h.d > 30 && h.d < 150 && Math.random() < 0.03) { startPat(e, 'spit', 34); return true; }
    return false;
  },
  thief(e) {
    const h = toHero(e), opts = [];
    if (Math.abs(h.dy) < 14 && h.d > 26 && h.d < 120) opts.push('dash');
    if (h.d > 60 && h.d < 170 && lineClear(cxOf(e), cyOf(e), cxOf(katsu), cyOf(katsu))) opts.push('stars');
    if (!opts.length || Math.random() > 0.04) return false;
    const n = pick(opts);
    e.face = Math.sign(h.dx) || 1;
    startPat(e, n, n === 'dash' ? 26 : 22, { dir: e.face });
    return true;
  },
  bat(e) {
    const h = toHero(e), opts = [];
    if (h.d < 150) opts.push('dive');
    if (h.d > 50 && h.d < 160 && lineClear(cxOf(e), cyOf(e), cxOf(katsu), cyOf(katsu))) opts.push('sonic');
    if (!opts.length || Math.random() > 0.03) return false;
    const n = pick(opts);
    startPat(e, n, n === 'dive' ? 0 : 26, { stage: 'rise' });
    return true;
  },
  spear(e) {
    const h = toHero(e), opts = [];
    if (Math.abs(h.dy) < 14 && h.d < 60) opts.push('lunge');
    if (h.d > 70 && h.d < 210 && lineClear(cxOf(e), e.y, cxOf(katsu), katsu.y - 20)) opts.push('javelin');
    if (!opts.length || Math.random() > 0.04) return false;
    const n = pick(opts);
    e.face = Math.sign(h.dx) || 1;
    startPat(e, n, n === 'lunge' ? 22 : 30, { dir: e.face });
    return true;
  },
  shield(e) {
    const h = toHero(e);
    if (Math.abs(h.dy) < 14 && h.d > 20 && h.d < 130 && Math.random() < 0.03) {
      e.face = Math.sign(h.dx) || 1;
      startPat(e, 'bash', 32, { dir: e.face });
      return true;
    }
    return false;
  },
  archer(e) {
    const h = toHero(e), opts = [];
    if (h.d < 230) opts.push('rain');
    if (h.d > 50 && h.d < 200 && lineClear(cxOf(e), cyOf(e), cxOf(katsu), cyOf(katsu))) opts.push('triple');
    if (!opts.length || Math.random() > 0.025) return false;
    const n = pick(opts);
    startPat(e, n, n === 'rain' ? 36 : 30);
    return true;
  },
  knight(e) {
    const h = toHero(e), opts = [];
    if (Math.abs(h.dy) < 18 && h.d > 30 && h.d < 170) opts.push('charge');
    if (h.d > 40 && h.d < 140 && e.onGround) opts.push('leap');
    if (!opts.length || Math.random() > 0.03) return false;
    const n = pick(opts);
    e.face = Math.sign(h.dx) || 1;
    startPat(e, n, n === 'charge' ? 36 : 26, { dir: e.face });
    return true;
  },
  captain(e) {
    const h = toHero(e), opts = [];
    if (h.d > 50 && h.d < 200) opts.push('fan');
    if (h.d > 40 && h.d < 140 && e.onGround) opts.push('leap');
    if (!opts.length || Math.random() > 0.03) return false;
    const n = pick(opts);
    e.face = Math.sign(h.dx) || 1;
    startPat(e, n, n === 'fan' ? 30 : 26, { dir: e.face });
    return true;
  },
  assassin(e) {
    const h = toHero(e);
    if (h.d < 200 && !nearestHeuksuTo(cxOf(e), cyOf(e), 60) && Math.random() < 0.02) { startPat(e, 'blink', 0, { stage: 'vanish' }); return true; }
    return false;
  },
};

/* ---------- 4. 특수 공격 진행 ---------- */
const PAT_RUN = {
  // 슬라임: 몸을 부풀린 뒤 산성 침을 포물선으로 뱉음 → 떨어진 곳에 산성 웅덩이
  spit(e, p) {
    const K = katsu, sx = cxOf(e), sy = e.y + 2;
    const v = lobVel(sx, sy, cxOf(K), K.y + K.h - 2, 0.12);
    shoot('acid', sx, sy, v.vx, v.vy, { grav: 0.12, life: 200 });
    sfx.shoot();
    endPat(e, 220);
  },
  // 도적: 웅크렸다가 앞으로 빠르게 돌진하며 벰
  dash(e, p) {
    if (p.t - p.tellMax === 1) sfx.jump();
    e.face = p.dir; e.vx = p.dir * 4.2;
    bodySlam(e, { x: e.x - 2, y: e.y, w: e.w + 4, h: e.h }, 1);
    if (p.t - p.tellMax > 18 || e.hitWall) { e.vx = 0; endPat(e, 170); }
  },
  // 도적: 표창 3개를 부채꼴로 던짐
  stars(e, p) {
    const h = toHero(e), a = Math.atan2(h.dy, h.dx);
    for (const da of [-0.2, 0, 0.2]) shoot('star', cxOf(e), cyOf(e), Math.cos(a + da) * 2.6, Math.sin(a + da) * 2.6, { life: 120 });
    sfx.shoot();
    endPat(e, 210);
  },
  // 박쥐: 주인공 머리 위로 올라가 → 노려보고(붉은 선) → 비스듬히 내리꽂음
  dive(e, p) {
    const K = katsu;
    if (p.stage === 'rise') {
      const tx = cxOf(K) - (Math.sign(cxOf(K) - cxOf(e)) || 1) * 30, ty = K.y - 46;
      e.vx += ((tx - cxOf(e)) * 0.05 - e.vx) * 0.2; e.vy += ((ty - cyOf(e)) * 0.05 - e.vy) * 0.2;
      if (Math.hypot(tx - cxOf(e), ty - cyOf(e)) < 12 || p.t > 70) { p.stage = 'aim'; p.at = p.t; p.tx = cxOf(K); p.ty = K.y + K.h; }
      return;
    }
    if (p.stage === 'aim') {
      e.vx *= 0.7; e.vy *= 0.7;
      if (p.t - p.at > 22) {
        p.stage = 'go'; p.at = p.t;
        const dx = p.tx - cxOf(e), dy = p.ty - cyOf(e), d = Math.hypot(dx, dy) || 1;
        p.vx = dx / d * 4.2; p.vy = dy / d * 4.2;
        sfx.jump();
      }
      return;
    }
    e.vx = p.vx; e.vy = p.vy;
    bodySlam(e, e, 1);
    if (p.t - p.at > 30 || e.hitWall || !bodyFree(e.x + p.vx, e.y + p.vy, e.w, e.h)) { e.vx = 0; e.vy = -1; endPat(e, 220); }
  },
  // 박쥐: 초음파 고리를 쏨 (흑수는 통과, 주인공만 맞음)
  sonic(e, p) {
    const h = toHero(e);
    shoot('sonic', cxOf(e), cyOf(e), h.dx / (h.d || 1) * 1.7, h.dy / (h.d || 1) * 1.7, { life: 150 });
    sfx.shoot();
    endPat(e, 240);
  },
  // 창병: 창을 뒤로 당겼다가 길게 찌르며 돌진
  lunge(e, p) {
    e.face = p.dir; e.vx = p.dir * 3.4;
    const reach = { x: p.dir > 0 ? e.x + e.w - 2 : e.x - 20, y: e.y + 3, w: 22, h: 7 };
    bodySlam(e, reach, 1);
    if (p.t - p.tellMax > 11) { e.vx = 0; endPat(e, 150); }
  },
  // 창병: 창을 높이 던짐 (포물선)
  javelin(e, p) {
    const K = katsu, sx = cxOf(e), sy = e.y;
    const v = lobVel(sx, sy, cxOf(K), cyOf(K), 0.06);
    shoot('javelin', sx, sy, v.vx, v.vy, { grav: 0.06, life: 200 });
    sfx.shoot();
    endPat(e, 240);
  },
  // 방패병: 방패를 세우고 돌진, 부딪히면 크게 밀려남
  bash(e, p) {
    e.face = p.dir; e.vx = p.dir * 3.2;
    bodySlam(e, { x: e.x - 2, y: e.y, w: e.w + 4, h: e.h }, 1, 4.5);
    if (tick % 3 === 0) dust(cxOf(e) - p.dir * 6, e.y + e.h, 2);
    if (p.t - p.tellMax > 36 || e.hitWall) { if (e.hitWall) world.shake = 3; e.vx = 0; endPat(e, 240); }
  },
  // 궁수: 활을 하늘로 쏘아 올림 → 주인공 발밑에 붉은 구역 → 잠시 뒤 화살 비
  rain(e, p) {
    const K = katsu, cx = cxOf(K), gy = groundBelow(cx, K.y + K.h - 2);
    sfx.shoot();
    addWarn(cx - 26, gy - 40, 52, 40, 56, z => {
      for (let i = 0; i < 6; i++) shoot('arrow', z.x + 4 + i * 9, z.y - 70 - rand(0, 20), 0, 4.6, { life: 70, rain: true });
    });
    endPat(e, 320);
  },
  // 궁수: 조준선을 겨눈 뒤 3연발
  triple(e, p) {
    const n = p.t - p.tellMax;
    if (n % 9 === 1) {
      const h = toHero(e);
      shoot('arrow', cxOf(e), e.y + 5, h.dx / (h.d || 1) * 2.9, h.dy / (h.d || 1) * 2.9, { life: 160 });
      sfx.shoot();
    }
    if (n > 20) endPat(e, 220);
  },
  // 중갑병: 몸을 낮췄다가 땅을 울리며 돌진
  charge(e, p) {
    e.face = p.dir; e.vx = p.dir * 2.8;
    bodySlam(e, e, 2, 3.5);
    if (tick % 3 === 0) dust(cxOf(e) - p.dir * 7, e.y + e.h, 2);
    if (p.t - p.tellMax > 48 || e.hitWall) { if (e.hitWall) { world.shake = 4; groundSlam(e, 1.8); } e.vx = 0; endPat(e, 260); }
  },
  // 중갑병·대장: 주인공 쪽으로 높이 뛰어 내려찍음 → 착지하면 양쪽으로 충격파
  leap(e, p) {
    const n = p.t - p.tellMax;
    if (n === 1) {
      const K = katsu;
      e.vy = -5.2; e.vx = clamp((cxOf(K) - cxOf(e)) / 42, -2.6, 2.6);
      const gx = cxOf(e) + e.vx * 42, gy = groundBelow(gx, K.y);
      addWarn(gx - 18, gy - 8, 36, 8, 40, () => {}, '#ff7a4a');                 // 떨어질 곳 표시
      return;
    }
    if (n > 4 && e.onGround) { groundSlam(e, 2.2); world.shake = Math.max(world.shake, 4); sfx.boom(); endPat(e, 260); }
    else if (n > 120) endPat(e, 200);
  },
  // 경비대장: 깃발을 휘둘러 붉은 구슬 5개를 부채꼴로 날림
  fan(e, p) {
    const h = toHero(e), a = Math.atan2(h.dy, h.dx);
    for (let i = -2; i <= 2; i++) shoot('orb', cxOf(e), cyOf(e), Math.cos(a + i * 0.2) * 2.2, Math.sin(a + i * 0.2) * 2.2, { life: 150 });
    sfx.shoot();
    endPat(e, 230);
  },
  // 암살자: 연기와 함께 사라짐 → 주인공 등 뒤에 붉은 고리 → 나타나서 벰
  blink(e, p) {
    const K = katsu;
    if (p.stage === 'vanish') {
      smoke(cxOf(e), cyOf(e)); e.hidden = true; p.stage = 'wait'; p.at = p.t;
      p.tx = cxOf(K) - K.face * 20; p.ty = K.y + K.h;
      addWarn(p.tx - 9, p.ty - 14, 18, 14, 34, () => {}, '#c88aff');
      return;
    }
    if (p.stage === 'wait') {
      e.vx = 0; e.vy = 0;
      if (p.t - p.at > 34) {
        const s = findStand(p.tx, p.ty - 10, 6);
        if (s) { e.x = s.x - e.w / 2; e.y = s.y - e.h; }
        e.hidden = false; smoke(cxOf(e), cyOf(e));
        e.face = Math.sign(cxOf(K) - cxOf(e)) || 1;
        p.stage = 'slash'; p.at = p.t;
      }
      return;
    }
    e.vx *= 0.7;
    if (p.t - p.at === 12) bodySlam(e, { x: e.x - 12, y: e.y - 4, w: e.w + 24, h: e.h + 8 }, 1);
    if (p.t - p.at > 16) endPat(e, 300);
  },
};

// 특수 공격 진행 중이면 true (원래 AI는 쉬게 함)
function runPattern(e) {
  const p = e.pat;
  if (!p) return false;
  p.t++;
  if (p.t <= p.tellMax) {                                   // 준비 동작: 멈춰 서서 빨갛게 번쩍임
    p.tell = p.tellMax - p.t;
    e.vx *= 0.6;
    if (ENEMY[e.type].fly) e.vy *= 0.8;
    if (p.name === 'dash' || p.name === 'bash' || p.name === 'charge' || p.name === 'lunge') e.face = p.dir;
    return true;
  }
  p.tell = 0;
  const run = PAT_RUN[p.name];
  if (run) run(e, p); else e.pat = null;
  return true;
}

/* ---------- 5. 기존 AI에 특수 공격을 덧붙임 ---------- */
const BASE_AI = Object.assign({}, ENEMY_AI);
for (const type of Object.keys(PAT_START)) {
  ENEMY_AI[type] = function (e, d, tgt, dx, dy, dist) {
    if (runPattern(e)) return;
    if (canPattern(e) && PAT_START[type](e)) return;
    (BASE_AI[type] || walkAI)(e, d, tgt, dx, dy, dist);
  };
}

/* ---------- 6. 최종 보스 추가 패턴 ---------- */
// 원형 탄막: 몸 주위로 구슬을 둥글게 퍼뜨림
function bossBarrage(e, phase) {
  const n = phase === 3 ? 16 : 12, off = Math.random() * Math.PI;
  for (let i = 0; i < n; i++) { const a = off + i / n * Math.PI * 2; shoot('orb', cxOf(e), cyOf(e), Math.cos(a) * 1.8, Math.sin(a) * 1.8, { life: 200 }); }
  world.shake = 4; sfx.boom();
}
// 낙석: 주인공 자리를 포함해 바닥 3곳에 붉은 표시 → 바위가 떨어짐
function bossRockfall(e) {
  const K = katsu, xs = [cxOf(K), cxOf(K) + rand(50, 90), cxOf(K) - rand(50, 90)];
  for (const x of xs) {
    const gy = groundBelow(x, K.y - 20);
    addWarn(x - 12, gy - 30, 24, 30, 60, z => { shoot('rock', z.x + 12, world.cam.y - 4, 0, 5, { life: 90, dmg: 2 }); });
  }
  sfx.boom();
}

/* ---------- 7. 그리기 ---------- */
// 투사체 모양
function drawPatternProj(p) {
  switch (p.kind) {
    case 'acid': vCircle('#3a8a2a', p.x + 2, p.y + 2, 2.6); vCircle('#9aff6a', p.x + 1.5, p.y + 1.5, 1.4); return true;
    case 'star': {
      ctx.save(); ctx.translate(p.x + 2, p.y + 2); ctx.rotate(tick * 0.5);
      vPath('#d8e0ec', () => { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.lineTo(Math.cos(a) * 3.2, Math.sin(a) * 3.2); ctx.lineTo(Math.cos(a + 0.78) * 1, Math.sin(a + 0.78) * 1); } ctx.closePath(); });
      ctx.restore(); return true;
    }
    case 'sonic': {
      const r = 3 + Math.sin(tick * 0.4) * 0.8;
      ctx.beginPath(); ctx.arc(p.x + 4, p.y + 4, r, 0, Math.PI * 2); ctx.strokeStyle = '#d0a0ff'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x + 4, p.y + 4, r + 2, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(208,160,255,0.4)'; ctx.lineWidth = 0.8; ctx.stroke();
      return true;
    }
    case 'javelin': {
      ctx.save(); ctx.translate(p.x + 4.5, p.y + 1); ctx.rotate(Math.atan2(p.vy, p.vx));
      vLine('#8a6a48', 1, [-5, 0, 3, 0]); vPath('#d8dce4', () => { ctx.moveTo(3, -1.3); ctx.lineTo(6, 0); ctx.lineTo(3, 1.3); ctx.closePath(); });
      ctx.restore(); return true;
    }
    case 'orb': vCircle('rgba(255,90,74,0.35)', p.x + 2.5, p.y + 2.5, 4); vCircle('#ff5a4a', p.x + 2.5, p.y + 2.5, 2.4); vCircle('#ffd0c0', p.x + 2, p.y + 2, 1); return true;
    case 'rock': if (p.team === 'enemy') { vCircle('#5a4c40', p.x + 3, p.y + 3, 3.6); vCircle('#8a7a6a', p.x + 2.2, p.y + 2.2, 1.6); return true; } return false;
    case 'arrow': if (p.rain) { px(p.x + 2, p.y - 4, 1, 7, '#e0d2a8'); px(p.x + 1, p.y + 2, 3, 2, '#fff'); return true; } return false;
  }
  return false;
}
// 위험 표시 · 바닥 함정 · 적의 준비 동작 표시
function drawPatternFx() {
  for (const z of world.hazards || []) {
    ctx.globalAlpha = Math.min(1, z.life / 30) * 0.85;
    vRound(z.kind === 'fire' ? '#ff7a3a' : '#6ad84a', z.x, z.y, z.w, z.h, 1.4);
    vRound('rgba(255,255,255,0.35)', z.x + 3, z.y, z.w * 0.4, 1, 0.5);
    ctx.globalAlpha = 1;
  }
  for (const z of world.warns || []) {
    const k = 1 - z.t / z.max;
    ctx.globalAlpha = 0.18 + (tick % 10 < 5 ? 0.12 : 0);
    px(z.x, z.y, z.w, z.h, z.color);
    ctx.globalAlpha = 0.55;
    px(z.x, z.y + z.h - 2, z.w * k, 2, z.color);                 // 다 차면 공격
    ctx.globalAlpha = 1;
    ctx.strokeStyle = z.color; ctx.lineWidth = 0.6; ctx.strokeRect(z.x + 0.3, z.y + 0.3, z.w - 0.6, z.h - 0.6);
  }
  for (const e of world.enemies) {
    const p = e.pat;
    if (e.dead || !p) continue;
    const telling = p.tell > 0 || (p.name === 'dive' && p.stage === 'aim');
    if (!telling) continue;
    // 머리 위 붉은 '!'
    const bx = cxOf(e), by = e.y - 9 + Math.sin(tick * 0.4);
    vCircle('#120c18', bx, by, 3.6); vCircle('#ff4a4a', bx, by, 3);
    px(bx - 0.5, by - 2, 1, 2.6, '#fff'); px(bx - 0.5, by + 1.2, 1, 1, '#fff');
    ctx.globalAlpha = 0.25 + (tick % 8 < 4 ? 0.15 : 0);
    if (p.name === 'dash' || p.name === 'bash' || p.name === 'charge') {
      const len = p.name === 'dash' ? 76 : p.name === 'bash' ? 110 : 130;
      px(p.dir > 0 ? e.x + e.w : e.x - len, e.y + 2, len, e.h - 2, '#ff4a4a');
    } else if (p.name === 'lunge') {
      px(p.dir > 0 ? e.x + e.w : e.x - 54, e.y + 3, 54, 7, '#ff4a4a');
    } else if (p.name === 'triple' || p.name === 'sonic' || p.name === 'stars' || p.name === 'fan') {
      ctx.globalAlpha = 0.6; vLine('#ff4a4a', 0.5, [cxOf(e), cyOf(e), cxOf(katsu), cyOf(katsu)]);
    } else if (p.name === 'dive') {
      ctx.globalAlpha = 0.6; vLine('#ff4a4a', 0.7, [cxOf(e), cyOf(e), p.tx, p.ty]);
    }
    ctx.globalAlpha = 1;
  }
  // 궁수의 기본 조준(aim)도 붉은 선으로 보여 줌
  for (const e of world.enemies) if (!e.dead && e.type === 'archer' && e.state === 'aim' && tick % 6 < 4) {
    ctx.globalAlpha = 0.5; vLine('#ff4a4a', 0.4, [cxOf(e), e.y + 5, cxOf(katsu), cyOf(katsu)]); ctx.globalAlpha = 1;
  }
}
