'use strict';
/* =============================================================
   dev.js — 개발자 모드 (시연 도구)
   메뉴 → 「개발자 모드」에서 재화 지급, 라운드 이동, 무적, 적 처치 등을
   버튼 하나로 할 수 있게 해 줌. 발표·시연 때 원하는 장면을 바로 보여 주기 위한 도구
   ============================================================= */

const devEl = document.getElementById('menuDev');
const devMsgEl = document.getElementById('devMsg');
const devStatusEl = document.getElementById('devStatus');
const devStageEl = document.getElementById('devStage');

const inStage = () => state === 'play' && world && world.kind === 'stage';
// 결과 문장 표시 + 위쪽 상태 줄 새로 고침
function devSay(msg) { devMsgEl.textContent = msg; devRefresh(); }
function devRefresh() {
  const where = inStage() ? `ROUND ${world.idx + 1} · ${world.stage.name} (${world.area + 1}/${world.areaTotal})` : state === 'hub' ? '휴식처' : '게임 밖 (처음 화면 등)';
  devStatusEl.textContent = `${where} · 흑수환 ${save.hwan} · 골드 ${save.gold || 0} · 흑수 ${save.team.length}명`;
  devButtons.forEach(b => { if (b.toggle) b.el.classList.toggle('on', b.toggle()); if (b.label) b.el.textContent = b.label(); });
}
// 이름이 아직 없으면(처음 화면에서 바로 쓴 경우) 임시 이름을 붙임
function devEnsureName() { if (!save.name) { save.name = '시연'; setHero('시연'); } }
// 흑수 한 명의 기본 정보를 채움 (새로 합류시킬 때)
function devAddHeuksu(id) {
  if (save.team.includes(id)) return;
  save.team.push(id);
  save.lv[id] = save.lv[id] || { hp: 0, atk: 0, spd: 0 };
}
// 라운드 idx에 맞는 동료 · 칭호를 맞춰 줌 (라운드 1 = 진 1명, 라운드마다 1명씩 합류, 최대 12명)
function devFitTeam(idx) {
  RECRUIT_ORDER.slice(0, Math.min(RECRUIT_ORDER.length, idx + 1)).forEach(devAddHeuksu);
  save.rank = Math.max(save.rank || 0, [2, 5, 8].filter(r => r < idx).length);
}
// 라운드로 이동: area 0 = 첫 구역, 99 = 마지막 구역(미니보스 · 보스가 있는 곳)
function devGoRound(idx, area = 0) {
  devEnsureName();
  devFitTeam(idx);
  save.stage = idx; save.area = 0; save.pathMod = null;
  closeGameMenu();
  startStage(idx, area);
  writeSave();
}

// 버튼 목록: [이름, 할 일]. toggle이 있으면 켜짐/꺼짐 버튼
const devButtons = [
  { text: '흑수환 +100', act: () => { save.hwan += 100; writeSave(); devSay('흑수환 100개를 받았어요.'); } },
  { text: '골드 +100', act: () => { save.gold = (save.gold || 0) + 100; writeSave(); devSay('골드 100을 받았어요.'); } },
  { text: '골드 +1000', act: () => { save.gold = (save.gold || 0) + 1000; writeSave(); devSay('골드 1000을 받았어요.'); } },
  { text: '체력 모두 회복', act: () => {
    if (!inStage()) return devSay('라운드 안에서만 쓸 수 있어요.');
    katsu.hp = katsu.maxHp; world.heuksu.forEach(h => { h.down = 0; h.hp = h.maxHp; });
    devSay('주인공과 흑수의 체력을 모두 채웠어요.');
  } },
  { text: '무적', toggle: () => DEV.god, label: () => `무적: ${DEV.god ? '켜짐' : '꺼짐'}`, act: () => { DEV.god = !DEV.god; devSay(DEV.god ? '주인공과 흑수가 다치지 않아요.' : '무적을 껐어요.'); } },
  { text: '합 항상 발동', toggle: () => DEV.clash, label: () => `합 항상 발동: ${DEV.clash ? '켜짐' : '꺼짐'}`, act: () => { DEV.clash = !DEV.clash; devSay(DEV.clash ? '적의 돌진 · 투사체를 흑수가 매번 막아요 (원래 20%).' : '합 확률을 원래대로(20%) 돌렸어요.'); } },
  { text: '적 모두 처치', act: () => {
    if (!inStage()) return devSay('라운드 안에서만 쓸 수 있어요.');
    const list = world.enemies.filter(e => !e.dead && !e.mb && e.type !== 'boss');
    list.forEach(e => { e.spawnT = 0; killEnemy(e, world.heuksu[0]); });
    devSay(`적 ${list.length}명을 쓰러뜨렸어요. (보스 · 미니보스는 남겨 둠)`);
  } },
  { text: '보스 · 미니보스 처치', act: () => {
    if (!inStage()) return devSay('라운드 안에서만 쓸 수 있어요.');
    const b = world.enemies.find(e => !e.dead && (e.mb || e.type === 'boss'));
    if (!b) return devSay('지금 이 구역에 보스 · 미니보스가 없어요.');
    closeGameMenu(); b.spawnT = 0; hurtEnemy(b, 999999, 1, false, world.heuksu[0]);
  } },
  { text: '마지막 구역으로', act: () => {
    if (!inStage()) return devSay('라운드 안에서만 쓸 수 있어요.');
    devGoRound(world.idx, 99);
  } },
  { text: '미니보스 바로 부르기', act: () => {
    if (!inStage() || !world.final) return devSay('라운드의 마지막 구역에서만 쓸 수 있어요. 먼저 「마지막 구역으로」를 누르세요.');
    if (!MINIBOSS[world.idx]) return devSay('13라운드는 미니보스 대신 최종 보스가 있어요.');
    if (world.mb && !world.mb.dead) return devSay('미니보스가 이미 나와 있어요.');
    world.mbDone = false; spawnMiniboss(); closeGameMenu();
  } },
  { text: '라운드 바로 클리어', act: () => {
    if (!inStage()) return devSay('라운드 안에서만 쓸 수 있어요.');
    closeGameMenu(); world.mbDone = true; world.enemies.forEach(e => { if (e.mb) e.dead = true; }); winStage();
  } },
  { text: '축복 하나 고르기', act: () => {
    if (!inStage()) return devSay('라운드 안에서만 쓸 수 있어요.');
    closeGameMenu(); offerBoons('개발자 모드 — 축복을 하나 고르세요');
  } },
  { text: '흑수 12명 모두 합류', act: () => {
    RECRUIT_ORDER.forEach(devAddHeuksu); writeSave();
    devSay('흑수 12명이 모두 합류했어요. 지금 구역에는 다음 구역(또는 라운드)부터 나와요.');
  } },
  { text: '흑수 경험치 +30', act: () => {
    if (!save.xp) save.xp = {};
    save.team.forEach(id => { save.xp[id] = (save.xp[id] || 0) + 30; });
    if (inStage()) world.heuksu.forEach(h => { h.st = heuksuStats(h.id); h.maxHp = h.st.maxHp; h.hp = h.maxHp; });
    writeSave(); devSay('모든 흑수의 경험치가 30 올랐어요.');
  } },
  { text: '진 호감도 +20', act: () => { addAffinity(20, 'dev'); writeSave(); devSay(`진의 호감도가 올랐어요 (지금 ${save.jin.aff}).`); } },
  { text: '휴식처로 가기', act: () => { devEnsureName(); closeGameMenu(); buildHub(); writeSave(); } },
];
// 버튼 만들기
const devGrid = document.getElementById('devGrid');
devButtons.forEach(b => {
  const el = document.createElement('button');
  el.type = 'button'; el.textContent = b.text;
  el.addEventListener('click', () => { b.act(); if (!gameMenuOpen) return; devRefresh(); });
  devGrid.appendChild(el);
  b.el = el;
});
// 라운드 고르기 목록 (1~13)
STAGES.forEach((S, i) => { const o = document.createElement('option'); o.value = i; o.textContent = `${i + 1}. ${S.name}`; devStageEl.appendChild(o); });
document.getElementById('devGo').addEventListener('click', () => devGoRound(+devStageEl.value, 0));
// 메뉴에서 열고 닫기
document.getElementById('mDev').addEventListener('click', () => {
  menuMainEl.hidden = true; devEl.hidden = false;
  devStageEl.value = inStage() ? world.idx : Math.min(save.stage || 0, STAGES.length - 1);
  devMsgEl.textContent = '';
  devRefresh();
  setTimeout(() => devGrid.querySelector('button').focus(), 0);
});
document.getElementById('devBack').addEventListener('click', () => {
  devEl.hidden = true; menuMainEl.hidden = false;
  setTimeout(() => document.getElementById('mDev').focus(), 0);
});
