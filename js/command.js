'use strict';
/* =============================================================
   command.js — 채팅 명령을 알아듣고 흑수에게 일을 나눠 주는 부분
   예) "진, 왼쪽을 맡아라" → 진에게 '왼쪽 구역 사수' 명령
       "오른쪽 적을 우선으로 죽여라" → AI가 상성·거리를 따져 알맞은 흑수를 골라 보냄
   ※ 인터넷 AI를 쓰지 않고, 정해 둔 낱말 규칙으로 문장을 해석함 (빠르고 오프라인에서도 동작)
   ============================================================= */

/* ---------- 1. 낱말 규칙 ---------- */
const WORDS = {
  guardMe: /(나를|날\s|날$|내\s?곁|내\s?옆|호위)/,
  attack: /(죽여|죽이|처치|처리|잡아|잡으|공격|때려|때리|패\s?줘|조져|족쳐|쳐라|쳐|베어|베라|없애|박살|해치워|물어|노려|덮쳐|쓸어|끝내|부숴|쫓아|추격|들이받|태워|쏴|쏘아|싸워|싸우|싸움)/,
  hold: /(맡아|맡겨|맡을|맡고|지켜|막아|막고|사수|담당|버텨|지키|봉쇄|틀어막|가\s?있어|가라|이동|올라가|내려가|가서)/,
  follow: /(따라|모여|돌아와|돌아|집합|이리\s?와|복귀|후퇴|물러)/,
  wait: /(멈춰|기다려|대기|거기\s?있어|가만히|멈추|정지|서\s?있어)/,
  free: /(알아서|마음대로|맘대로|자유롭게|자유)/,
  praise: /(잘했|고마워|고맙|수고|최고|믿는다|믿어|든든|훌륭|멋지|대단|좋았)/,
  all: /(모두|다들|전원|전부|너희|흑수들|다\s?같이|모든)/,
  priority: /(우선|먼저|최우선|부터)/,
  transform: /(흑수화|변신|본모습|비장의)/,
  rest: /(나머지|남은\s?흑수|남은\s?애들|남는|싸우지\s?않|안\s?싸우|쉬고\s?있|쉬는|놀고\s?있|노는|한가한|일\s?없는|할\s?일\s?없|대기\s?중)/,
  carry: /(데려다|데려가|데려\s?가|업어|업고|넘겨\s?줘|넘겨줘|태워\s?줘|옮겨\s?줘|건너\s?줘)/,
  fetch: /(냄새|찾아\s?와|찾아\s?줘|주워|줍|주어\s?와|가져와|가져\s?와|챙겨|수집|모아\s?와|상자.{0,3}열|열어\s?와|보물|보상|흑수환)/,
};
// 방향 낱말
const DIRS = [
  ['both', /(양쪽|양\s?옆|좌우|양편)/],
  ['left', /(왼쪽|왼편|좌측|서쪽)/],
  ['right', /(오른쪽|오른편|우측|동쪽)/],
  ['up', /(위층|위쪽|윗층|윗길|위에|위로|위를|위의|위\s|위$|상층|천장)/],
  ['down', /(아래|밑|하층|아랫)/],
  ['center', /(가운데|중앙|중간)/],
  ['here', /(여기|이곳|이\s?자리)/],
  ['front', /(앞쪽|앞에|앞의|앞을|앞\s)/],
  ['back', /(뒤쪽|뒤에|뒤를|등\s?뒤|뒤\s)/],
];
const DIR_NAME = { left: '왼쪽', right: '오른쪽', up: '위쪽', down: '아래쪽', center: '가운데', here: '{이름} 곁', front: '앞쪽', back: '뒤쪽' };
// 적의 특징 낱말
const TAG_WORDS = [
  ['flying', /(날아|날짐승|나는\s?놈|하늘|공중|박쥐)/, '날아다니는 적'],
  ['ranged', /(궁수|활|원거리|멀리서|쏘는)/, '원거리 적'],
  ['armored', /(중갑|갑옷|단단|기사)/, '갑옷 입은 적'],
  ['shield', /(방패)/, '방패병'],
  ['fast', /(도적|빠른|날쌘)/, '빠른 적'],
  ['swarm', /(슬라임|잔챙이|떼|무리)/, '무리'],
];
const TYPE_WORDS = [
  ['goblin', /(보물\s?도깨비|황금\s?도깨비|도깨비를|도깨비\s?잡)/], ['assassin', /(암살자|도망)/], ['captain', /(대장)/], ['boss', /(보스|두목|우두머리|군주|가짜|왕\s|왕을|왕$)/], ['spear', /(창병)/],
];
const PICK_WORDS = [
  ['weakest', /(약한|체력이\s?적|다\s?죽어)/], ['strongest', /(강한|센\s?놈|제일\s?센|큰\s?놈|덩치)/], ['nearest', /(가까운|가장\s?가까|코앞|근처)/],
];
const TAG_NAME = { flying: '날아다니는 적', ranged: '원거리 적', armored: '갑옷 입은 적', shield: '방패병', fast: '빠른 적', swarm: '무리', elite: '대장급 적', boss: '보스' };

// 한 글자 이름이 다른 낱말의 일부로 쓰일 때 헷갈리지 않도록 막는 목록
const NAME_BLACKLIST = {
  사: ['이'], 해: ['도', '야', '서', '줘', '봐', '라', '요', ' 줘', ' 봐', ' 주'], 오: ['늘', '래'], 미: ['리', '안'],
  인: ['간', '가'], 신: ['경'], 유: ['지'], 자: ['리', '식'], 진: ['짜', '심'], 말: ['해', '고', '하'], 소: ['리'],
  양: ['쪽'], 개: ['의'], 용: ['서'], 서: ['쪽', '둘'],
};
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 같은 뜻의 여러 표현을 하나로 맞춤 (예: "왼쪽 상단" → "왼쪽 위", "첫 번째" → "1번")
const SYNONYMS = [
  [/좌상단|좌측\s?상단|왼쪽\s?상단|왼편\s?위/g, '왼쪽 위'], [/좌하단|좌측\s?하단|왼쪽\s?하단|왼편\s?아래/g, '왼쪽 아래'],
  [/우상단|우측\s?상단|오른쪽\s?상단|오른편\s?위/g, '오른쪽 위'], [/우하단|우측\s?하단|오른쪽\s?하단|오른편\s?아래/g, '오른쪽 아래'],
  [/상단|윗부분|위편/g, '위'], [/하단|아랫부분|아래편/g, '아래'], [/좌측/g, '왼쪽'], [/우측/g, '오른쪽'],
  [/윗쪽/g, '위쪽'], [/아랫쪽/g, '아래쪽'], [/윗층/g, '위층'], [/아랫층/g, '아래층'],
  [/첫\s?번째|첫째/g, '1번'], [/두\s?번째|둘째/g, '2번'], [/세\s?번째|셋째/g, '3번'], [/네\s?번째|넷째/g, '4번'], [/(\d)\s+번/g, '$1번'],
];
function normalizeText(t) { for (const [re, to] of SYNONYMS) t = t.replace(re, to); return t; }

/* ---------- 2. 이름 표시 ---------- */
// 흑수 이름 표시 (예: 흑수 - 진)
function heuksuName(id) {
  return `흑수 - ${HEUKSU[id].sign}`;
}

/* ---------- 3. 문장 해석 ---------- */
// 문장 속에서 흑수 이름 찾기
function findNames(text) {
  const found = [];
  const pre = '(^|[\\s,.!?~\\-(:]|흑수)';
  const post = '(?=$|[\\s,.!?~:)]|은|는|이|가|아|야|와|과|랑|하고|도|만|에게|한테|님|씨|여|의|을|를|부터)';
  for (const id of save.team) {
    const d = HEUKSU[id];
    const names = d.names.slice();
    for (const nm of names) {
      const m = new RegExp(pre + escapeRe(nm) + post).exec(text);
      if (!m) continue;
      const idx = m.index + m[1].length;
      const after = text.slice(idx + nm.length, idx + nm.length + 2);
      if (nm.length === 1 && NAME_BLACKLIST[nm] && NAME_BLACKLIST[nm].some(b => after.startsWith(b))) continue;
      found.push({ id, idx });
      break;
    }
  }
  return found.sort((a, b) => a.idx - b.idx).map(f => f.id);
}

// 동료가 아닌 흑수 이름이 들어 있는지 (안내용)
function findMissingNames(text) {
  const out = [];
  for (const id of ZODIAC) {
    if (save.team.includes(id)) continue;
    const d = HEUKSU[id];
    const re = new RegExp('(^|[\\s,]|흑수\\s?-?\\s?)' + escapeRe(d.sign) + '(?=$|[\\s,]|은|는|이|가|아|야|에게|한테)');
    if (re.test(text)) out.push(id);
  }
  return out;
}

// 이 맵에서만 쓰는 구역 이름 찾기 (긴 낱말부터 확인)
function findStageZone(text) {
  const zones = world.zones || [];
  let best = null, bestLen = 0;
  for (const z of zones) {
    for (const k of z.keys) {
      if (text.includes(k) && k.length > bestLen) { best = z; bestLen = k.length; }
    }
  }
  return best;
}

// 한 덩어리(절)를 해석해서 무엇을 원하는지 정리
// 문장에 흑수 능력 낱말이 있으면 그 흑수 (이름을 말했으면 그 흑수의 능력만 확인)
function findUtil(text, who) {
  const ids = who.length ? who : save.team;
  for (const id of ids) { const U = UTILS[id]; if (U && U.words && U.words.test(text)) return id; }
  return null;
}
function parseClause(text) {
  const c = { raw: text, who: findNames(text), all: WORDS.all.test(text), act: null, dir: null, zone: null, tag: null, type: null, pick: null, prio: WORDS.priority.test(text) };
  c.zone = findStageZone(text);
  if (!c.zone) for (const [d, re] of DIRS) if (re.test(text)) { c.dir = d; break; }
  if (['left', 'right', 'front', 'back'].includes(c.dir)) {          // "왼쪽 위", "오른쪽 아래"처럼 위아래가 함께 있으면
    if (/(위층|위쪽|위에|위로|위를|위의|위\s|위$|상층)/.test(text)) c.dirV = 'up';
    else if (/(아래|밑|하층|아랫)/.test(text)) c.dirV = 'down';
  }
  c.rest = WORDS.rest.test(text);
  for (const [t, re] of TAG_WORDS) if (re.test(text)) { c.tag = t; break; }
  for (const [t, re] of TYPE_WORDS) if (re.test(text)) { c.type = t; break; }
  // 미니보스와 싸우는 중이면 그 이름(또는 끝 낱말: 왕초 · 수문장 …)을 말해도 미니보스를 노림
  if (world && world.mb && !world.mb.dead) {
    const nm = world.mb.mb.def.name, last = nm.split(' ').pop();
    if (text.includes(nm) || text.includes(last)) c.type = 'boss';
  }
  for (const [p, re] of PICK_WORDS) if (re.test(text)) { c.pick = p; break; }
  // "하늘/공중"은 공격 명령과 함께면 '날아다니는 적', 아니면 위쪽 구역
  const atk = WORDS.attack.test(text);
  if (c.tag === 'flying' && !atk && !c.type && /(하늘|공중)/.test(text) && !/박쥐|날아|날짐승/.test(text)) { c.tag = null; if (!c.zone && !c.dir) c.dir = 'up'; }

  c.transform = WORDS.transform.test(text);
  const mb = world && world.mb && !world.mb.dead && world.mb.mb.state === 'tell' ? world.mb.mb.def : null;
  if (mb && (c.who.includes(mb.who) ? (mb.words.test(text) || atk) : (!c.who.length && mb.words.test(text)))) c.act = 'counter';   // 미니보스 파훼 ("진, 불 뿜어" 등)
  else if (world && world.ob && !world.ob.solved && world.ob.words.test(text)) c.act = 'task';   // 관문 ("축, 바위 부숴" 등)
  else if (world && world.ride && /(내려\s?줘|내릴|내려\s?줄래|그만\s?태워|하차)/.test(text)) c.act = 'dismount';   // "오, 내려 줘"
  else if (world && (c.util = findUtil(text, c.who))) c.act = 'util';               // 흑수 능력 ("오, 태워 줘", "축, 나를 던져 올려" ...)
  else if (WORDS.carry.test(text)) c.act = 'carry';                                    // "묘, 나를 벽 너머로 데려다 줘"
  else if (WORDS.fetch.test(text) && !atk) c.act = 'fetch';                          // "보물 주워 와", "상자 열어 와"
  else if (/호위/.test(text) || ((WORDS.hold.test(text) || atk) && (WORDS.guardMe.test(text) || text.includes(HERO)))) c.act = 'guard';   // "나를 호위하며 싸워", "호위해"   // "나를 지켜", "(이름) 지켜"
  else if (WORDS.wait.test(text)) c.act = 'wait';
  else if (WORDS.follow.test(text)) c.act = 'follow';
  else if (WORDS.free.test(text)) c.act = 'free';
  else if (atk) c.act = (c.dir || c.zone || c.tag || c.type || c.pick) ? 'hunt' : (c.all ? 'free' : 'hunt');
  else if (WORDS.hold.test(text)) c.act = (c.tag || c.type) ? 'hunt' : 'hold';
  else if (WORDS.praise.test(text)) c.act = 'praise';
  else if (c.zone || c.dir) c.act = 'hold';
  else if (c.tag || c.type || c.pick) c.act = 'hunt';
  if (c.transform && !c.act) c.act = 'transform';
  return c;
}

// 전체 문장을 절로 나누기. "진은 왼쪽, 축은 오른쪽을 맡아" → 두 개의 절
function parseCommand(text) {
  const parts = [];
  for (const sentence of text.split(/[.!?\n]|그리고/)) {
    let carry = '';
    for (const piece of sentence.split(',')) {
      const p = (carry + ' ' + piece).trim();
      if (!p) continue;
      const pc = parseClause(p);
      // 이름만 있는 조각("진,")은 다음 조각과 합침
      if (!pc.act && !pc.dir && !pc.zone && !pc.tag && !pc.type) { carry = p; continue; }
      parts.push(pc);
      carry = '';
    }
    if (carry) parts.push(parseClause(carry));
  }
  // 동작 낱말이 없는 절은 뒤에 나오는 절의 동작을 물려받음
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!parts[i].act || (parts[i].act === 'hold' && !WORDS.hold.test(parts[i].raw))) {
      const nxt = parts.slice(i + 1).find(p => p.act && p.act !== 'praise');
      if (nxt && (parts[i].dir || parts[i].zone || parts[i].tag || parts[i].type)) parts[i].act = nxt.act === 'guard' ? 'hold' : nxt.act;
    }
  }
  return parts;
}

/* ---------- 4. 구역과 목표 계산 ---------- */
// 해당 위치 근처에서 서 있을 수 있는 칸(아래가 막힌 빈칸) 찾기
function findStand(px, py, maxDown = 16) {
  const tx0 = Math.floor(px / T), ty0 = Math.max(1, Math.floor(py / T));
  for (let dx = 0; dx <= 8; dx++) {
    for (const s of dx === 0 ? [0] : [-dx, dx]) {
      const tx = tx0 + s;
      for (let ty = ty0; ty < ty0 + maxDown; ty++) {
        if (tileAt(tx, ty) === 0 && tileAt(tx, ty - 1) === 0 && tileAt(tx, ty + 1) !== 0) return { x: tx * T + T / 2, y: (ty + 1) * T };
      }
    }
  }
  return null;
}
// 주인공 위쪽의 발 디딜 곳 찾기
function findStandAbove(px, py) {
  const tx0 = Math.floor(px / T), ty0 = Math.floor(py / T);
  for (let up = 3; up < 16; up++) {
    for (let dx = 0; dx <= 14; dx++) {
      for (const s of dx === 0 ? [0] : [-dx, dx]) {
        const tx = tx0 + s, ty = ty0 - up;
        if (tileAt(tx, ty) === 0 && tileAt(tx, ty - 1) === 0 && tileAt(tx, ty + 1) !== 0) return { x: tx * T + T / 2, y: (ty + 1) * T };
      }
    }
  }
  return null;
}

// 방향(왼쪽, 위 등) 또는 맵 구역을 실제 사각형 영역과 서 있을 위치로 바꾸기
function resolveZone(dir, zone, dirV) {
  const K = katsu;
  const kx = K.x + K.w / 2, ky = K.y + K.h;
  if (zone) {
    const rect = { x: zone.rect[0] * T, y: zone.rect[1] * T, w: zone.rect[2] * T, h: zone.rect[3] * T };
    let anchor;
    if (zone.anchor) anchor = { x: zone.anchor[0] * T + T / 2, y: (zone.anchor[1] + 1) * T };
    else anchor = findStand(clamp(kx, rect.x + 8, rect.x + rect.w - 8), rect.y + 4, Math.ceil(rect.h / T) + 2) || { x: kx, y: ky };
    // 이름에 방향이 있는 구역(왼쪽 통로 · 오른쪽 통로 …)인데 주인공이 이미 그 구역 안(또는 그 너머)에 있으면:
    // 정해진 자리(구역 입구 = 맵 가운데 쪽)로 되돌아가지 않고, 주인공보다 그 방향으로 앞에 섬
    // (예: 오른쪽 끝에 있을 때 "오른쪽 통로를 맡아" → 주인공의 오른쪽에 섬. 예전에는 왼쪽 입구로 돌아가 왼쪽을 맡는 것처럼 보였음)
    const side = /오른|우측|동쪽/.test(zone.name) ? 1 : /왼|좌측|서쪽/.test(zone.name) ? -1 : 0;
    const inside = side > 0 ? kx >= rect.x : side < 0 ? kx <= rect.x + rect.w : false;
    if (side && inside) {
      const tx = clamp(kx + side * 56, rect.x + 8, rect.x + rect.w - 8);
      anchor = findStand(tx, ky - 20) || findStand(tx, rect.y + 4, Math.ceil(rect.h / T) + 2) || anchor;
    }
    return { name: zone.name, rect, anchor };
  }
  if (dir === 'front') dir = K.face > 0 ? 'right' : 'left';
  if (dir === 'back') dir = K.face > 0 ? 'left' : 'right';
  let rect, anchor;
  switch (dir) {
    case 'left':  rect = { x: kx - 230, y: ky - 90, w: 224, h: 140 }; anchor = findStand(kx - 56, ky - 20); break;
    case 'right': rect = { x: kx + 6, y: ky - 90, w: 224, h: 140 }; anchor = findStand(kx + 56, ky - 20); break;
    case 'up':    rect = { x: kx - 150, y: ky - 150, w: 300, h: 126 }; anchor = findStandAbove(kx, ky); break;
    case 'down':  rect = { x: kx - 150, y: ky + 4, w: 300, h: 150 }; anchor = findStand(kx, ky + 12, 20); break;
    default:      rect = { x: kx - 60, y: ky - 60, w: 120, h: 80 }; anchor = { x: kx, y: ky }; break;
  }
  // 왼쪽 위 / 오른쪽 아래처럼 위아래가 함께 오면 그쪽 절반만
  if (dirV && (dir === 'left' || dir === 'right')) {
    const sx = dir === 'left' ? -1 : 1;
    if (dirV === 'up') { rect.y = ky - 160; rect.h = 140; anchor = findStandAbove(kx + sx * 48, ky) || anchor; }
    else { rect.y = ky + 4; rect.h = 160; anchor = findStand(kx + sx * 56, ky + 12, 20) || anchor; }
    return { name: `${DIR_NAME[dir]} ${DIR_NAME[dirV].replace('쪽', '')}`, rect, anchor: anchor || { x: kx, y: ky } };
  }
  return { name: DIR_NAME[dir] || '그곳', rect, anchor: anchor || { x: kx, y: ky } };
}

// 사냥 목표 조건(필터)을 만들기
function makeFilter(c) {
  const K = katsu;
  const f = { pivot: { x: K.x + K.w / 2, y: K.y + K.h / 2 }, tag: c.tag, type: c.type, pick: c.pick || 'nearest', range: 300 };
  let dir = c.dir;
  if (dir === 'front') dir = K.face > 0 ? 'right' : 'left';
  if (dir === 'back') dir = K.face > 0 ? 'left' : 'right';
  if (['left', 'right', 'up', 'down'].includes(dir)) f.side = dir;
  if (c.dirV) f.side2 = c.dirV;
  if (c.zone) { const z = resolveZone(null, c.zone); f.rect = z.rect; f.zoneName = z.name; }
  if (f.rect || f.type) f.range = 99999;
  // 사람이 읽는 설명
  const bits = [];
  if (f.zoneName) bits.push(f.zoneName);
  if (f.side) bits.push(DIR_NAME[f.side] + (f.side2 ? ' ' + DIR_NAME[f.side2].replace('쪽', '') : ''));
  if (f.type === 'boss' && world.mb && !world.mb.dead) bits.push(`미니보스 「${world.mb.mb.def.name}」`);
  else if (f.type) bits.push(ENEMY[f.type].name);
  else if (f.tag) bits.push(TAG_NAME[f.tag]);
  else if (c.pick === 'weakest') bits.push('약한 적');
  else if (c.pick === 'strongest') bits.push('강한 적');
  else bits.push(bits.length ? '적' : '가까운 적');
  f.label = bits.join(' ');
  return f;
}

function enemyTags(e) { return e.tagsNow || ENEMY[e.type].tags; }

// 적이 조건에 맞는지 검사
function enemyMatches(e, f) {
  if (e.dead || e.spawnT > 0) return false;
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
  if (f.rect && !(cx >= f.rect.x - 12 && cx <= f.rect.x + f.rect.w + 12 && cy >= f.rect.y - 12 && cy <= f.rect.y + f.rect.h + 12)) return false;
  if (f.side === 'left' && cx > f.pivot.x - 4) return false;
  if (f.side === 'right' && cx < f.pivot.x + 4) return false;
  if (f.side === 'up' && cy > f.pivot.y - 18) return false;
  if (f.side === 'down' && cy < f.pivot.y + 10) return false;
  if (f.side2 === 'up' && cy > f.pivot.y - 18) return false;
  if (f.side2 === 'down' && cy < f.pivot.y + 10) return false;
  if (f.type === 'boss') { if (e.type !== 'boss' && !e.mb) return false; }      // '보스'는 최종 보스와 미니보스 모두
  else if (f.type && e.type !== f.type) return false;
  if (f.tag && !enemyTags(e).includes(f.tag)) return false;
  if (Math.hypot(cx - f.pivot.x, cy - f.pivot.y) > f.range) return false;
  return true;
}

/* ---------- 5. AI 판단: 어느 흑수를 보낼까 ---------- */
// 흑수 h가 적 e를 상대하기에 얼마나 좋은지 점수 (높을수록 좋음)
function matchScore(h, e) {
  const d = HEUKSU[h.id];
  const tags = enemyTags(e);
  let s = d.good.some(t => tags.includes(t)) ? 2 : 0;
  if (tags.includes('armored') && !d.good.includes('armored')) s -= 0.5;
  if (tags.includes('flying') && d.kind === 'melee' && h.id !== 'myo') s -= 0.7;
  if (h.id === 'mi') s -= 1.5;          // 미는 치유 담당이라 싸움에 잘 보내지 않음
  return s;
}
function pickBest(cands, targets, n) {
  const scored = cands.map(h => {
    let best = -99, why = 'near';
    for (const e of targets) {
      const s = matchScore(h, e) - Math.hypot(e.x - h.x, e.y - h.y) / 120;
      if (s > best) { best = s; why = matchScore(h, e) > 0 ? 'match' : 'near'; }
    }
    if (h.order.type === 'hold' || h.order.type === 'hunt') best -= 1;   // 이미 일하는 흑수는 덜 뽑음
    return { h, s: best, why };
  }).sort((a, b) => b.s - a.s);
  return scored.slice(0, n);
}

/* ---------- 6. 명령 실행 ---------- */
const ORDER_LABEL = { follow: '따라가기', guard: '{이름} 호위', wait: '대기', free: '자유 전투', fetch: '보물 찾아오기' };

/* ---------- 집중 명령: 한 명에게, 자세하게 시킬수록 그 명령을 하는 동안 강해짐 ----------
   점수 = 받는 흑수 수(1명 +2, 2명 +1, 3명 이상 -1, 이름 없이 AI에게 맡기면 0)
        + 자세한 정도(방향·장소 +1, 위/아래까지 +1, 적 종류 +1, 가까운/약한/강한 +1, 먼저 +1, 방법 +1)
   2점 = 1단계 「집중」, 3~4점 = 2단계 「전념」, 5점 이상 = 3단계 「혼신」. 30초 동안 또는 다른 명령을 받을 때까지 */
const MANNER_WORDS = /(빠르게|재빨리|신속|조용히|몰래|등\s?뒤|뒤로\s?돌아|뛰어올라|확실히|끝까지|반드시|절대|하나도\s?남김|한\s?놈도)/;
const FOCUS = [
  null,
  { name: '집중', dmg: 0.15, spd: 0.10, atk: 0.10, color: '#9ad8ff' },
  { name: '전념', dmg: 0.30, spd: 0.20, atk: 0.20, color: '#ffe066' },
  { name: '혼신', dmg: 0.50, spd: 0.30, atk: 0.30, color: '#ff9a4a' },
];
const FOCUS_TIME = 1800;                                   // 30초
const NO_FOCUS = { dmg: 0, spd: 0, atk: 0 };
// 이 흑수가 지금 받는 집중 보너스 (게임 본체에서 공격력 · 이동 속도 · 공격 속도에 곱함)
function focusOf(h) {
  const o = h.order;
  return o && o.focus && o.focusT > 0 && h.down <= 0 ? FOCUS[o.focus] : NO_FOCUS;
}
// 절 하나의 집중 단계 계산
function commandFocus(c, n, auto) {
  let pts = 0;
  if (!auto && !c.all && !c.rest) pts += n === 1 ? 2 : n === 2 ? 1 : -1;
  else if (n >= 3) pts -= 1;
  if (c.dir || c.zone) pts++;
  if (c.dirV) pts++;
  if (c.tag || c.type) pts++;
  if (c.pick) pts++;
  if (c.prio) pts++;
  if (MANNER_WORDS.test(c.raw)) pts++;
  return pts >= 5 ? 3 : pts >= 3 ? 2 : pts >= 2 ? 1 : 0;
}
let focusClause = null;                                    // 지금 처리 중인 절과, 그 절로 일을 받은 흑수들
// 절 처리가 끝나면: 받은 흑수 수와 자세한 정도로 집중 단계를 정해 명령에 붙임
function settleFocus() {
  const F = focusClause; focusClause = null;
  if (!F || !F.list.length || F.c.act === 'wait') return;
  const lv = commandFocus(F.c, F.list.length, F.auto);
  if (!lv) return;
  const D = FOCUS[lv];
  F.list.forEach(h => {
    if (!h.order || !h.order.cmd) return;
    h.order.focus = lv; h.order.focusT = FOCUS_TIME;
    popText(cxOf(h), h.y - 14, `${D.name}!`, D.color, 7 + lv);
    burst(cxOf(h), cyOf(h), D.color, 6 + lv * 3, 1.4);
  });
  const names = F.list.map(h => HEUKSU[h.id].sign).join('·');
  chatLog('집중 명령', `${names} ${D.name}(${lv}단계) — 30초 동안 공격력 +${D.dmg * 100}%, 이동 속도 +${D.spd * 100}%, 공격 속도 +${D.atk * 100}%`, D.color);
}

let assignedNow = null;
function giveOrder(h, order) {
  if (assignedNow) assignedNow.add(h);
  if (focusClause && !focusClause.list.includes(h)) focusClause.list.push(h);
  order.cmd = true;                       // 주인공이 직접 내린 명령 표시
  h.order = order;
  h.target = null;
  h.stuckT = 0;
  if (hasItem('bell')) h.hasteT = 300;     // 은방울: 명령받으면 잠깐 빨라짐
  // 미(양): 명령을 받으면 겁에 질려 그쪽으로 돌진
  if (h.id === 'mi' && h.down <= 0 && order.type !== 'wait') {
    let tx = cxOf(katsu) + katsu.face * 60;
    if (order.zone) tx = order.zone.anchor.x;
    else if (order.filter) { const t = world.enemies.find(e => enemyMatches(e, order.filter)); if (t) tx = cxOf(t); }
    h.face = Math.sign(tx - cxOf(h)) || h.face;
    h.chargeT = 40; h.hitSet = new Set();
    say(h, '히익, 앞으로...!');
  }
}

function reply(id, act) {
  const L = LINES[id] && LINES[id][act];
  if (L) chatLog(heuksuName(id), pick(L), HEUKSU[id].accent);
}

// 채팅창에 입력한 문장을 실행. 성공하면 true
function executeCommand(text) {
  text = text.trim();
  if (!text) return false;
  chatLog(HERO, text, '#ffe8a0');
  const clauses = parseCommand(normalizeText(text));
  const missing = findMissingNames(text);
  if (missing.length && !clauses.some(c => c.who.length)) {
    chatLog('안내', `${missing.map(id => '흑수 - ' + HEUKSU[id].sign).join(', ')}은(는) 아직 동료가 아니에요.`, '#a89cb8');
    return false;
  }
  const isOrder = c => c.act && c.act !== 'praise';
  const orders = clauses.filter(isOrder);
  // 칭찬 / 부르기 (명령 횟수에 세지 않음)
  for (const c of clauses) {
    if (c.act === 'praise') {
      const ids = c.who.length ? c.who : ['jin'];
      ids.forEach(id => { reply(id, 'praise'); if (id === 'jin') addAffinity(2, 'praise'); });
    } else if (!c.act && c.who.length) c.who.forEach(id => reply(id, 'call'));
  }
  if (!orders.length) {
    if (!clauses.some(c => c.act === 'praise' || c.who.length)) {
      chatLog('안내', '흑수들이 고개를 갸웃합니다. 예: "진, 왼쪽을 맡아라" / "궁수를 먼저 처치해" / "모두 따라와"', '#a89cb8');
    }
    return false;
  }

  const riding = world.ride && world.ride.h;          // 주인공이 타고 있는 오 (태우는 동안엔 다른 일을 못 함)
  const avail = () => world.heuksu.filter(h => h.down <= 0 && h !== riding);
  const assigned = new Set();                       // 이번 명령에서 이미 일을 받은 흑수
  assignedNow = assigned;
  let applied = false;
  for (const c of orders) {
    settleFocus();                                  // 앞 절의 집중 단계를 정리
    focusClause = { c, auto: false, list: [] };
    // 누구에게 시킬지 정하기
    let who = c.who.map(id => world.heuksu.find(h => h.id === id)).filter(Boolean);
    const downed = who.filter(h => h.down > 0);
    downed.forEach(h => chatLog('안내', `${heuksuName(h.id)}은(는) 쓰러져 있어 움직일 수 없어요.`, '#a89cb8'));
    who = who.filter(h => h.down <= 0);
    // 타고 있는 오에게 다른 일을 시키면: 먼저 내리라고 안내
    if (riding && who.includes(riding) && !['util', 'dismount', 'counter'].includes(c.act)) {
      chatLog('안내', `${jo(heuksuName('o'), '을', '를')} 타고 있어서 그 명령은 할 수 없어요. 먼저 "오, 내려 줘" 라고 한 뒤에 명령하세요.`, '#ffe066');
      who = who.filter(h => h !== riding);
      if (!who.length && !c.all && !c.rest) continue;
    }
    if (c.all) who = avail();
    // "나머지 / 싸우지 않는 흑수": 지금 싸우거나 다른 일을 하는 흑수와, 이 명령에서 이미 일을 받은 흑수는 뺌
    if (c.rest && !c.who.length) {
      const busy = h => assigned.has(h) || (h.order.cmd && ['hunt', 'hold', 'free', 'fetch'].includes(h.order.type));
      who = avail().filter(h => !busy(h));
      if (!who.length) { chatLog('안내', '지금 쉬고 있는 흑수가 없어요.', '#a89cb8'); continue; }
    }
    const auto = !c.who.length && !c.all && !c.rest;
    focusClause.auto = auto;

    // 흑수화: 비장의 수단. 10초 동안 크게 강해짐 (흑수마다 60초에 한 번)
    if (c.transform) {
      if (auto) who = avail();
      const ok = who.filter(h => h.transCd <= 0);
      who.filter(h => h.transCd > 0).forEach(h => chatLog('안내', `${heuksuName(h.id)}은(는) 아직 흑수화할 수 없어요 (${Math.ceil(h.transCd / 60)}초 남음).`, '#a89cb8'));
      ok.forEach(h => { h.transT = hasRelic('bell2') ? 900 : 600; h.transCd = 3600; smoke(cxOf(h), cyOf(h)); burst(cxOf(h), cyOf(h), HEUKSU[h.id].accent, 16, 2); });
      if (ok.length) { chatLog('안내', `${ok.map(h => HEUKSU[h.id].sign).join('·')} 흑수화! 10초 동안 공격력 ×1.5, 속도 ×1.3`, '#ffb04a'); sfx.transform(); applied = true; }
      if (c.act === 'transform') continue;
    }
    if (c.act === 'dismount') { if (world.ride) dismount(); continue; }        // 내리기는 명령 횟수에 세지 않음
    if (c.act === 'util') {
      const id = c.util, h = world.heuksu.find(x => x.id === id), U = UTILS[id];
      if (!h) { chatLog('안내', `${jo(heuksuName(id), '이', '가')} 아직 동료가 아니에요.`, '#a89cb8'); continue; }
      if (h.down > 0) { chatLog('안내', `${jo(heuksuName(id), '이', '가')} 쓰러져 있어 지금은 「${U.name}」을(를) 쓸 수 없어요.`, '#a89cb8'); continue; }
      if (id === 'o') {
        if (world.ride) { chatLog(heuksuName('o'), '이미 타고 있잖아. 내리려면 "오, 내려 줘".', HEUKSU.o.accent); continue; }
        startRide(h); applied = true; continue;
      }
      if (h.utilCd > 0) { chatLog('안내', `「${U.name}」은(는) ${Math.ceil(h.utilCd / 60)}초 뒤에 다시 쓸 수 있어요.`, '#a89cb8'); continue; }
      const err = useUtil(h);
      if (err) { chatLog('안내', err, '#a89cb8'); continue; }
      applied = true;
      continue;
    }
    if (c.act === 'counter') {
      // 미니보스 파훼: 정해진 흑수가 큰 공격 준비 중에 명령을 받아야 함
      const def = world.mb.mb.def, need = world.heuksu.find(h => h.id === def.who);
      if (!need) { chatLog('안내', `${jo(heuksuName(def.who), '이', '가')} 아직 동료가 아니에요.`, '#a89cb8'); continue; }
      if (need.down > 0) { if (!downed.includes(need)) chatLog('안내', `${jo(heuksuName(def.who), '이', '가')} 쓰러져 있어 파훼할 수 없어요!`, '#a89cb8'); continue; }
      if (need === riding) dismount();                            // 타고 있던 오에게 파훼를 시키면 자동으로 내림
      counterMiniboss(need);
      applied = true;
      continue;
    }
    if (c.act === 'task') {
      // 관문: 정해진 흑수만 해결할 수 있음
      const ob = world.ob, need = world.heuksu.find(h => h.id === ob.who);
      if (c.who.length && !c.who.includes(ob.who)) { chatLog('안내', `${jo(ob.name, '은', '는')} ${heuksuName(ob.who)}만 해결할 수 있어요. ${ob.why} → "${ob.cmd}"`, '#ffe066'); continue; }
      if (!need) { chatLog('안내', `${jo(ob.name, '을', '를')} 해결할 ${jo(heuksuName(ob.who), '이', '가')} 아직 동료가 아니에요.`, '#a89cb8'); continue; }
      if (need.down > 0) { chatLog('안내', `${jo(heuksuName(ob.who), '이', '가')} 쓰러져 있어요. 일어난 뒤에 다시 명령하세요.`, '#a89cb8'); continue; }
      if (need === riding) { chatLog('안내', `오를 탄 채로는 「${ob.act}」을(를) 할 수 없어요. 먼저 "오, 내려 줘" 라고 해서 내린 뒤 "${ob.cmd}" 라고 명령하세요.`, '#ffe066'); continue; }
      giveOrder(need, { type: 'task', label: ob.act });
      need.taskT = 0;
      chatLog(heuksuName(ob.who), pick(['맡겨라.', '내가 하지.', '금방 끝낸다.']), HEUKSU[ob.who].accent);
      applied = true;
      continue;
    }
    if (c.act === 'carry') {
      // 업어 넘기기: 묘만 할 수 있음
      const myo = world.heuksu.find(h => h.id === 'myo');
      const others = who.filter(h => h.id !== 'myo');
      if (others.length && !who.some(h => h.id === 'myo')) { chatLog('안내', `벽을 업고 뛰어넘는 일은 묘만 할 수 있어요. "묘, 나를 벽 너머로 데려다 줘"`, '#a89cb8'); continue; }
      if (!myo) { chatLog('안내', '벽을 업고 뛰어넘을 수 있는 묘(토끼)가 아직 동료가 아니에요.', '#a89cb8'); continue; }
      if (myo.down > 0) { chatLog('안내', '묘가 쓰러져 있어 지금은 업어 줄 수 없어요.', '#a89cb8'); continue; }
      if (world.carry) continue;
      let dir = c.dir;
      if (dir === 'front' || !dir || dir === 'here' || dir === 'center') dir = katsu.face > 0 ? 'right' : 'left';
      if (dir === 'back') dir = katsu.face > 0 ? 'left' : 'right';
      const tgt = carryTarget(dir === 'up' ? 'up' : dir === 'left' ? -1 : 1);
      if (!tgt) { chatLog(heuksuName('myo'), '...그쪽엔 내려설 데가 없어.', HEUKSU.myo.accent); continue; }
      if (tgt.blocked) { chatLog(heuksuName('myo'), `...저건 내가 넘을 수 없어. ${jo(heuksuName(world.ob.who), '이', '가')} 필요해.`, HEUKSU.myo.accent); chatLog('관문', `${world.ob.why} → "${world.ob.cmd}"`, '#ffe066'); continue; }
      giveOrder(myo, { type: 'follow', label: ORDER_LABEL.follow });
      myo.order.cmd = false;
      startCarry(myo, tgt);
      chatLog(heuksuName('myo'), pick(['꽉 잡아!', '폴짝, 넘어간다!', '업혀, 금방이야.']), HEUKSU.myo.accent);
      applied = true;
      continue;
    }
    if (c.act === 'fetch') {
      // 보물 찾아오기: 코가 좋은 술만 할 수 있음 (다른 흑수 이름을 부르면 안내만 함)
      const sul = world.heuksu.find(h => h.id === 'sul');
      if (c.who.length && !c.who.includes('sul')) { chatLog('안내', '보물을 찾아 가져오는 일은 술(개)만 할 수 있어요. "술, 보물 찾아와"', '#ffe066'); continue; }
      if (!sul) { chatLog('안내', '보물을 찾아 가져올 술(개)이 아직 동료가 아니에요.', '#a89cb8'); continue; }
      if (sul.down > 0) { chatLog('안내', '술이 쓰러져 있어요. 일어난 뒤에 다시 명령하세요.', '#a89cb8'); continue; }
      let dir = c.dir;
      if (dir === 'front') dir = katsu.face > 0 ? 'right' : 'left';
      if (dir === 'back') dir = katsu.face > 0 ? 'left' : 'right';
      const f = ['left', 'right', 'up', 'down'].includes(dir) ? { side: dir, pivot: { x: cxOf(katsu), y: cyOf(katsu) } } : null;
      const list = rewardsLeft(f);
      if (!list.length) { chatLog(heuksuName('sul'), `킁킁... ${f ? DIR_NAME[dir] + '에는 ' : '이 근처엔 '}보물 냄새가 안 나요.`, HEUKSU.sul.accent); continue; }
      giveOrder(sul, { type: 'fetch', filter: f, label: ORDER_LABEL.fetch });
      const chests = list.filter(r => r.kind === 'chest').length;
      const line = chests ? `킁킁, 보물 냄새! 상자 ${chests}개, 제가 찾아서 열어 올게요!` : '킁킁, 흑수환 냄새! 금방 주워 올게요!';
      say(sul, '킁킁!'); chatLog(heuksuName('sul'), line, HEUKSU.sul.accent);
      applied = true;
      continue;
    }
    if (['follow', 'wait', 'free', 'guard'].includes(c.act)) {
      if (auto) who = avail();
      who.forEach(h => {
        const o = { type: c.act, label: ORDER_LABEL[c.act] };
        if (c.act === 'wait') o.pos = { x: h.x + h.w / 2, y: h.y + h.h };
        giveOrder(h, o);
      });
      who.slice(0, 2).forEach(h => reply(h.id, c.act));
      if (who.length > 2) chatLog('안내', `흑수 ${who.length}명에게 "${ORDER_LABEL[c.act]}" 명령을 내렸어요.`, '#a89cb8');
      applied = applied || who.length > 0;
      continue;
    }

    if (c.act === 'hold') {
      // 양쪽: 두 무리로 나눔
      if (c.dir === 'both') {
        const zl = resolveZone('left'), zr = resolveZone('right');
        let pair = who;
        if (auto || pair.length < 2) {
          const left = world.enemies.filter(e => enemyMatches(e, { pivot: { x: katsu.x, y: katsu.y }, side: 'left', range: 260 }));
          const right = world.enemies.filter(e => enemyMatches(e, { pivot: { x: katsu.x, y: katsu.y }, side: 'right', range: 260 }));
          const a = pickBest(avail(), left.length ? left : [{ x: zl.anchor.x, y: zl.anchor.y, type: 'slime' }], 1)[0];
          const rest = avail().filter(h => !a || h !== a.h);
          const b = pickBest(rest, right.length ? right : [{ x: zr.anchor.x, y: zr.anchor.y, type: 'slime' }], 1)[0];
          pair = [a && a.h, b && b.h].filter(Boolean);
        }
        pair.forEach((h, i) => {
          const z = i % 2 === 0 ? zl : zr;
          giveOrder(h, { type: 'hold', zone: z, label: `${z.name} 사수` });
          reply(h.id, 'hold');
        });
        applied = applied || pair.length > 0;
        continue;
      }
      const z = resolveZone(c.dir || 'here', c.zone, c.dirV);
      if (auto) {
        const inZone = world.enemies.filter(e => enemyMatches(e, { pivot: { x: 0, y: 0 }, rect: z.rect, range: 99999 }));
        const n = inZone.length > 4 ? 2 : 1;
        const picks = pickBest(avail(), inZone.length ? inZone : [{ x: z.anchor.x, y: z.anchor.y, type: 'slime' }], n);
        who = picks.map(p => p.h);
        if (who.length) chatLog('AI 판단', `${z.name}에 ${inZone.length ? `적 ${inZone.length}명이 있어` : '적은 없지만'} ${who.map(h => HEUKSU[h.id].sign).join('·')}을(를) 보냈어요 (${picks[0].why === 'match' ? '상성 유리' : '가장 가까움'}).`, '#9ad8ff');
      }
      who.forEach(h => giveOrder(h, { type: 'hold', zone: z, label: `${z.name} 사수` }));
      who.slice(0, 2).forEach(h => reply(h.id, 'hold'));
      applied = applied || who.length > 0;
      continue;
    }

    if (c.act === 'hunt') {
      const f = makeFilter(c);
      const targets = world.enemies.filter(e => enemyMatches(e, f));
      if (!targets.length) {
        chatLog('안내', `${f.label}이(가) 보이지 않아요.`, '#a89cb8');
        continue;
      }
      if (auto) {
        const team = avail();
        let n = Math.max(1, Math.ceil(targets.length / 3));
        if (c.prio) n += 1;
        if (f.type === 'boss') n = Math.max(n, Math.ceil(team.length / 2));   // 보스에게는 팀의 절반 이상을 보냄
        n = Math.min(n, Math.max(1, team.length - (team.length >= 3 ? 1 : 0)));
        const picks = pickBest(team, targets, n);
        who = picks.map(p => p.h);
        if (who.length) {
          const reason = picks[0].why === 'match' ? `${f.label} 상대로 상성이 좋아서` : '가장 가까이 있어서';
          chatLog('AI 판단', `${reason} ${who.map(h => HEUKSU[h.id].sign).join('·')}을(를) 보냈어요.`, '#9ad8ff');
        }
      }
      who.forEach(h => giveOrder(h, { type: 'hunt', filter: f, label: `${f.label} 처치` }));
      who.slice(0, 2).forEach(h => reply(h.id, 'hunt'));
      applied = applied || who.length > 0;
    }
  }
  settleFocus();                                    // 마지막 절의 집중 단계

  if (applied) {
    // 명령 횟수만 셈 (전체 / 이번 라운드). 라운드를 깨면 이번 라운드 횟수를 보여 줌
    save.cmdCount = (save.cmdCount || 0) + 1;
    save.roundCmd = (save.roundCmd || 0) + 1;
    updateGagLabel();
    sfx.order();
  }
  return applied;
}
