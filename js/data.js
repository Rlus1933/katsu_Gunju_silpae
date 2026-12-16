'use strict';
/* =============================================================
   data.js — 게임에 쓰이는 데이터 모음
   (흑수 12명, 적 종류, 맵 테마, 13개 라운드의 맵 구조)
   ============================================================= */

/* ---------- 기본 값 ---------- */
const W = 320;          // 게임 화면 가로 픽셀
const H = 180;          // 게임 화면 세로 픽셀
const T = 8;            // 타일(맵 한 칸) 크기
let SCALE = 3;          // 실제 캔버스 배율 (화면 크기에 맞춰 game.js의 fitCanvas가 바꿈)
const GRAVITY = 0.28;   // 중력
const FONT = "'Do Hyeon', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";

/* ---------- 주인공 이름 ----------
   새로 시작할 때 1~6글자로 입력받음. 글 안의 {이름}, {이름는}, {이름가} 같은 자리에
   입력한 이름과 받침에 맞는 조사가 들어감 (예: 서준은 / 하루는) */
let HERO = '주인공';
function hasBatchim(word) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xAC00 || c > 0xD7A3) return false;          // 한글이 아니면 받침 없음으로 처리
  return (c - 0xAC00) % 28 !== 0;
}
// 단어 뒤에 받침에 맞는 조사 붙이기. 예: jo('진', '이', '가') → '진이'
const jo = (word, a, b) => word + (hasBatchim(word) ? a : b);
const JOSA = { 은: ['은', '는'], 는: ['은', '는'], 이: ['이', '가'], 가: ['이', '가'], 을: ['을', '를'], 를: ['을', '를'], 과: ['과', '와'], 와: ['과', '와'], 아: ['아', '야'], 야: ['아', '야'], 의: ['의', '의'] };
function fmt(str) {
  if (typeof str !== 'string' || str.indexOf('{이름') < 0) return str;
  return str.replace(/\{이름(은|는|이|가|을|를|과|와|아|야|의)?\}/g, (m, j) => {
    if (!j) return HERO;
    const [a, b] = JOSA[j];
    return HERO + (hasBatchim(HERO) ? a : b);
  });
}

/* ---------- 주인공의 차림(칭호) ---------- */
// 3라운드마다 한 단계씩 올라가고, 마지막 라운드를 깨면 군주가 됨
const RANKS = [
  { title: '허름한 떠돌이', body: '#b08a5a', dark: '#7a5c38' },
  { title: '흑수의 주인',   body: '#9aa3ad', dark: '#666e78', band: '#c8402e' },
  { title: '떠돌이 기사',   body: '#4f78d6', dark: '#334f99', cape: '#2a3f7a' },
  { title: '변방의 영주',   body: '#8a55d0', dark: '#5c3590', cape: '#b02a3a', circlet: true },
  { title: '군주',          body: '#8a55d0', dark: '#5c3590', cape: '#b02a3a', crown: true },
];

/* ---------- 흑수 12명 ----------
   모두 검은 옷의 자객 차림 + 삿갓. 동물 특징은 귀·뿔·꼬리 같은 작은 부분에만 보임
   good: 상성이 좋은 적의 특징(태그). 이 특징을 가진 적에게 피해 2배
   range: 공격이 닿는 거리 (사·신은 팔과 봉이 늘어나서 김)
   armor: 받는 피해 배율 (낮을수록 단단함)
   skill: 고유 기술 이름과 설명 / trait: 타고난 특성(장점·부작용)
   names: 채팅에서 이 흑수를 부를 때 알아듣는 이름들
*/
const HEUKSU = {
  ja:   { sign: '자', animal: '쥐', names: ['자', '쥐'], accent: '#9c98a6', w: 8, h: 8, hp: 9, speed: 2.1, dmg: 1.5, range: 6, cd: 24, armor: 1.1,
          good: ['swarm', 'ranged'], role: '인해전술', weapon: '단검',
          skill: '쥐떼 분신술: 그림자 분신 4마리를 풀어 적을 물어뜯게 해요', trait: '혼자서는 약하지만 분신으로 숫자를 채워요' },
  chuk: { sign: '축', animal: '소', names: ['축', '소', '우공'], accent: '#b3a17c', w: 13, h: 13, hp: 28, speed: 1.0, dmg: 5, range: 9, cd: 52, armor: 0.8,
          good: ['armored', 'shield'], role: '정면 대결', weapon: '가시 몽둥이',
          skill: '정면 강타: 가시 몽둥이로 적을 멀리 날려 버려요. 서 있는 길을 적이 못 지나가요', trait: '허기: 싸움이 길어질수록 배가 고파 힘이 떨어져요 (최대 40%)' },
  in:   { sign: '인', animal: '호랑이', names: ['인', '호랑이', '범'], accent: '#bf8350', w: 11, h: 11, hp: 18, speed: 1.8, dmg: 4, range: 8, cd: 40, armor: 1.0,
          good: ['elite', 'boss'], role: '일기토', weapon: '쌍도',
          skill: '덮치기: 멀리서 뛰어올라 한 적을 강하게 덮쳐요', trait: '강자 사냥꾼: 대장·보스에게 강하지만, 적에게 둘러싸이면 힘이 빠져요' },
  myo:  { sign: '묘', animal: '토끼', names: ['묘', '토끼'], accent: '#c4a64e', w: 10, h: 10, hp: 12, speed: 2.2, dmg: 2.5, range: 8, cd: 30, armor: 1.1,
          good: ['ranged', 'flying'], role: '기습 · 기동', weapon: '대직검',
          skill: '점멸 일격: 눈 깜짝할 새 적 옆에 나타나 베고 빠져요 (잔상 분신)', trait: '높이 뛰고 벽을 빠르게 타서 복잡한 지형에서 강해요' },
  jin:  { sign: '진', animal: '용', names: ['진', '용'], accent: '#7fb4d2', w: 11, h: 11, hp: 22, speed: 1.6, dmg: 3, range: 8, cd: 36, armor: 0.9,
          good: ['swarm', 'armored'], role: '균형 · 화염', weapon: '여의주와 발톱',
          skill: '용의 숨결: 앞의 적을 불길로 한꺼번에 태워요', trait: '여의주의 가호: 가끔 {이름}에게 보호막을 씌워 공격 한 번을 막아 줘요' },
  sa:   { sign: '사', animal: '뱀', names: ['사', '뱀'], accent: '#8c6aa6', w: 9, h: 9, hp: 11, speed: 1.6, dmg: 2, range: 34, cd: 34, armor: 1.35,
          good: ['armored', 'elite'], role: '암살 · 독', weapon: '뱀 창날 사모',
          skill: '뱀 팔 채찍: 늘어나는 팔로 멀리 있는 적 셋까지 휘감아 독을 넣어요 (독은 갑옷 무시)', trait: '몸이 가늘어 적이 잘 노리지 않지만, 맞으면 아파요' },
  o:    { sign: '오', animal: '말', names: ['오', '말', '준마'], accent: '#8a8a94', w: 12, h: 12, hp: 24, speed: 1.9, dmg: 3, range: 9, cd: 40, armor: 0.6,
          good: ['shield', 'ranged'], role: '돌파', weapon: '월도',
          skill: '돌격: 넓은 곳에서 길게 내달려 앞을 막는 적을 모두 들이받아요', trait: '단단한 마갑. 대신 벽을 못 타고 점프가 낮아요' },
  mi:   { sign: '미', animal: '양', names: ['미', '양'], accent: '#c9bc78', w: 11, h: 11, hp: 20, speed: 1.7, dmg: 4, range: 8, cd: 42, armor: 0.9,
          good: ['armored', 'shield'], role: '공성', weapon: '톤파',
          skill: '공포 돌진: 명령을 받으면 겁에 질려 앞으로 내달리며 부딪히는 모든 것을 부숴요', trait: '추위를 많이 타서 추운 곳(숲, 수로, 성벽)에서는 느려져요' },
  sin:  { sign: '신', animal: '원숭이', names: ['신', '원숭이'], accent: '#a57d55', w: 10, h: 10, hp: 15, speed: 1.8, dmg: 2.5, range: 30, cd: 38, armor: 1.0,
          good: ['flying', 'ranged'], role: '봉술', weapon: '늘어나는 긴 봉',
          skill: '여의 찌르기: 봉을 길게 늘여 한 줄에 있는 적을 모두 찔러요', trait: '벽을 가장 빨리 타요' },
  yu:   { sign: '유', animal: '닭', names: ['유', '닭', '투계'], accent: '#a8473f', w: 10, h: 10, hp: 14, speed: 1.9, dmg: 2.5, range: 8, cd: 26, armor: 1.25,
          good: ['swarm'], role: '난전', weapon: '혈염도',
          skill: '연속 베기: 칼날에 불이 붙으며 순식간에 네 번 베어요 (잔상 분신)', trait: '호전적: 적이 많을수록 강해지고 보이는 적에게 먼저 달려들지만, 잘 다쳐요' },
  sul:  { sign: '술', animal: '개', names: ['술', '개'], accent: '#8c9a6c', w: 10, h: 10, hp: 20, speed: 1.9, dmg: 2, range: 7, cd: 26, armor: 0.85,
          good: ['fast', 'elite'], role: '호위 · 추적', weapon: '쇠사슬 낫',
          skill: '대신 맞기: {이름} 곁에 있으면 {이름를} 노린 공격을 대신 맞아요', trait: '충견: 기본으로 {이름} 곁을 지키고, 도망치는 적의 냄새를 잘 쫓아요' },
  hae:  { sign: '해', animal: '돼지', names: ['해', '돼지'], accent: '#bf8a92', w: 12, h: 12, hp: 32, speed: 1.15, dmg: 3, range: 9, cd: 46, armor: 0.75,
          good: ['swarm'], role: '광역 · 버팀', weapon: '쇠갈퀴',
          skill: '땅 내려찍기: 주변의 적을 한꺼번에 내려찍어요', trait: '두둑한 살집: 싸우는 동안 체력이 조금씩 회복돼요' },
};
// 십이지 순서 (명단 표시용)
const ZODIAC = ['ja', 'chuk', 'in', 'myo', 'jin', 'sa', 'o', 'mi', 'sin', 'yu', 'sul', 'hae'];
// 합류 순서: 처음엔 진, 이후 라운드를 깰 때마다 한 명씩 (각 라운드 전술에 필요한 흑수가 미리 오도록)
const RECRUIT_ORDER = ['jin', 'sul', 'chuk', 'myo', 'ja', 'o', 'yu', 'mi', 'sa', 'hae', 'in', 'sin'];
// 추운 곳 (미가 느려짐)
const COLD_THEMES = ['forest', 'moat', 'rampart'];

// 흑수가 명령에 대답하는 말. 진은 과묵하지만 주인공을 진심으로 위하는 오랜 벗
const LINES = {
  jin:  { hold: ['맡겨라.', '...여긴 내가 막는다.', '한 놈도 못 지나가.'], hunt: ['간다.', '금방 끝내지.', '...태운다.'], follow: ['네 등 뒤는 내가 본다.', '...그래, 같이 가.'], wait: ['...알았다.'], free: ['내 방식대로 하지.'], guard: ['너한테 손끝 하나 못 대게 하마.'], praise: ['새삼스럽긴.', '...흥, 당연하지.', '너랑 나 사이에 그런 말은 필요 없어.'], call: ['왜.', '...듣고 있다.'] },
  sul:  { hold: ['컹! 지킨다!'], hunt: ['냄새 맡았어요!'], follow: ['주인 곁이 제일 좋아요.'], wait: ['앉아서 기다릴게요.'], free: ['물어뜯을게요!'], guard: ['주인 곁은 제가 지켜요!'], praise: ['꼬리가 멈추질 않아요!'], call: ['네, 주인!'] },
  chuk: { hold: ['...안 비킨다.'], hunt: ['...부순다.'], follow: ['...따라간다.'], wait: ['...서 있겠다.'], free: ['...밀어붙인다.'], guard: ['...내 뒤에 있어라.'], praise: ['...밥 먹고 싶다.'], call: ['...배고프다.'] },
  myo:  { hold: ['이 골목은 내 구역!'], hunt: ['보이지도 않을걸?'], follow: ['총총.'], wait: ['귀 세우고 있을게.'], free: ['치고 빠지기~'], guard: ['위에서 오는 건 내가 막아.'], praise: ['헤헤, 빨랐지?'], call: ['응?'] },
  ja:   { hold: ['우리 쪽수 무시하지 마.'], hunt: ['우르르 간다~'], follow: ['찍찍.'], wait: ['숨어 있을게.'], free: ['다 같이 덮쳐!'], guard: ['주인 발밑은 우리가 지켜.'], praise: ['칭찬은 치즈보다 좋아!'], call: ['찍?'] },
  o:    { hold: ['말로 받아 내지.'], hunt: ['길을 연다!'], follow: ['발맞춰 간다.'], wait: ['대기.'], free: ['돌격한다!'], guard: ['내 몸이 방패다.'], praise: ['흥, 이 정도야.'], call: ['응?'] },
  yu:   { hold: ['여기서 다 덤벼라!'], hunt: ['싸움이다! 싸움이야!'], follow: ['쳇, 싸울 데는 어디야?'], wait: ['...근질근질하네.'], free: ['드디어!'], guard: ['오는 놈은 다 베어 주지.'], praise: ['더 싸우게 해 줘!'], call: ['뭐! 싸움이야?'] },
  mi:   { hold: ['무, 무서워... 그래도 버틸게요.'], hunt: ['앞으로... 앞으로 가야 해...!'], follow: ['따, 따라갈게요...'], wait: ['추워요...'], free: ['뒤에서 뭔가 와요... 달려야 해!'], guard: ['제 뒤로 오세요...!'], praise: ['따, 따뜻해졌어요.'], call: ['히익, 네!'] },
  sa:   { hold: ['스으... 여긴 독의 땅.'], hunt: ['스으... 물어 주지.'], follow: ['스르르...'], wait: ['그림자에 숨지.'], free: ['독이 퍼진다...'], guard: ['다가오면 문다.'], praise: ['스으... 나쁘지 않군.'], call: ['스으?'] },
  hae:  { hold: ['여기 다 깔아뭉갤게!'], hunt: ['꿀꿀, 박살 낸다!'], follow: ['같이 가요, 꿀.'], wait: ['쉬는 거 좋아요.'], free: ['전부 납작하게!'], guard: ['제 뒤에 숨어요!'], praise: ['꿀꿀! 배고파졌다!'], call: ['꿀?'] },
  in:   { hold: ['영역은 내가 정한다.'], hunt: ['강한 놈은 어디 있지?'], follow: ['천천히 따라가지.'], wait: ['숨을 죽인다.'], free: ['사냥 시간이다.'], guard: ['네 목숨은 내가 쥔다.'], praise: ['흥, 강자를 데려와.'], call: ['뭐냐.'] },
  sin:  { hold: ['끼끼, 이 자리는 내 거!'], hunt: ['늘어나라, 봉!'], follow: ['끼익, 따라간다!'], wait: ['매달려 있을게.'], free: ['재밌겠다!'], guard: ['위에서 다 보고 있어.'], praise: ['끼끼끼!'], call: ['끼?'] },
};

/* ---------- 적 종류 ----------
   tags: 적의 특징 (흑수 상성 판단에 사용)
   keys: 채팅에서 이 적을 가리킬 때 알아듣는 말
*/
const ENEMY = {
  slime:    { name: '슬라임',   w: 12, h: 10, hp: 8,   dmg: 1, speed: 0.7, color: '#5fbf5a', dark: '#3d8a3a', tags: ['swarm'],   keys: ['슬라임', '잔챙이'] },
  thief:    { name: '도적',     w: 9,  h: 10, hp: 8,   dmg: 1, speed: 1.6, color: '#8a7a9a', dark: '#5a4c6a', tags: ['fast'],    keys: ['도적', '빠른'] },
  bat:      { name: '박쥐',     w: 10, h: 7,  hp: 6,   dmg: 1, speed: 1.0, color: '#8a5ab0', dark: '#5a3a7a', tags: ['flying'],  keys: ['박쥐', '날아', '날짐승', '나는 놈', '하늘', '공중'], fly: true },
  spear:    { name: '창병',     w: 11, h: 13, hp: 12,  dmg: 1, speed: 0.8, color: '#c0504a', dark: '#8a3330', tags: [],          keys: ['창병', '창'] },
  shield:   { name: '방패병',   w: 12, h: 13, hp: 15,  dmg: 1, speed: 0.6, color: '#b08a40', dark: '#7a5a28', tags: ['shield'],  keys: ['방패'] },
  archer:   { name: '궁수',     w: 10, h: 12, hp: 8,   dmg: 1, speed: 0.6, color: '#7a8a3a', dark: '#566228', tags: ['ranged'],  keys: ['궁수', '활', '원거리', '멀리서', '쏘는'] },
  knight:   { name: '중갑병',   w: 15, h: 16, hp: 30,  dmg: 2, speed: 0.5, color: '#7a8296', dark: '#4e5466', tags: ['armored'], keys: ['중갑', '갑옷', '기사', '단단한'] },
  assassin: { name: '암살자',   w: 10, h: 11, hp: 40,  dmg: 1, speed: 2.1, color: '#4a4a6a', dark: '#2a2a40', tags: ['fast', 'elite'], keys: ['암살자', '도망'] },
  captain:  { name: '경비대장', w: 16, h: 17, hp: 45,  dmg: 2, speed: 0.6, color: '#c09030', dark: '#7a5a1a', tags: ['armored', 'elite'], keys: ['대장', '경비대장'] },
  goblin:   { name: '보물 도깨비', w: 9, h: 11, hp: 16, dmg: 0, speed: 1.8, color: '#e8c04a', dark: '#a07a2a', tags: ['fast'], keys: ['보물 도깨비', '황금 도깨비'] },
  boss:     { name: '가짜 군주', w: 26, h: 26, hp: 320, dmg: 2, speed: 0.8, color: '#3a3046', dark: '#241d2c', tags: ['boss', 'elite', 'armored'], keys: ['보스', '군주', '가짜', '왕'] },
};

/* ---------- 맵 테마 (색과 배경) ---------- */
const THEMES = {
  slum:    { sky: ['#2b2238', '#3d2f45', '#5a4152'], far: '#241b2c', near: '#33263a', solid: '#4e3c30', top: '#7a5f45', plat: '#8a6a48', deco: 'house', stars: true, moon: true },
  market:  { sky: ['#3a2430', '#5a3438', '#7a4a3a'], far: '#2a1a24', near: '#3a2430', solid: '#5a4232', top: '#9a7448', plat: '#a07a4a', deco: 'stall' },
  sewer:   { inside: '#141e1c', brick: '#1c2a26', solid: '#34443e', top: '#56706a', plat: '#6a7a60', water: true },
  forest:  { sky: ['#142a2a', '#1e3b36', '#2d5246'], far: '#10221f', near: '#173129', solid: '#3a3424', top: '#5f7a3a', plat: '#6a5030', deco: 'tree', stars: true, trunk: true },
  cave:    { inside: '#120e16', brick: '#1c1622', solid: '#3a3040', top: '#5a4a62', plat: '#5a4a50' },
  bridge:  { sky: ['#2a3a5a', '#4a5a7a', '#7a7a8a'], far: '#2a3048', near: '#384060', solid: '#4a4040', top: '#6a5a50', plat: '#8a6a40', deco: 'mount' },
  moat:    { inside: '#101822', brick: '#18222e', solid: '#38424e', top: '#5a6a7a', plat: '#5a6a70', water: true },
  rampart: { sky: ['#1c2340', '#2a3358', '#3e4a72'], far: '#161b31', near: '#232a47', solid: '#4a4a58', top: '#6c6c7e', plat: '#7a6a50', deco: 'castle', stars: true },
  prison:  { inside: '#16121a', brick: '#221c26', solid: '#3e3640', top: '#5e5462', plat: '#6a5a4a', bars: true },
  plaza:   { sky: ['#2a1630', '#45203f', '#6a2f4a'], far: '#1f1026', near: '#2e1733', solid: '#5a3a3a', top: '#8a5a4a', plat: '#9a6a4a', deco: 'palace' },
  rooftop: { sky: ['#141428', '#24244a', '#3a3a66'], far: '#10101e', near: '#1a1a30', solid: '#3a2e3a', top: '#7a4a4a', plat: '#6a5040', deco: 'house', stars: true, moon: true },
  garden:  { sky: ['#1a2a1a', '#2a4028', '#4a5a30'], far: '#142014', near: '#1e3020', solid: '#2e4a2a', top: '#6a9a4a', plat: '#8a7a4a', deco: 'tree' },
  throne:  { inside: '#2a2010', brick: '#3a2c14', solid: '#6a5a3a', top: '#c9a54a', plat: '#b08a3a', carpet: true },
};

/* ---------- 맵 만들기 도구 ---------- */
// 0 = 빈칸, 1 = 벽/땅(통과 불가), 2 = 발판(아래에서 위로 통과 가능)
function makeMap(w, h) {
  const g = new Uint8Array(w * h);
  const M = {
    w, h, g,
    set(x, y, v) { if (x >= 0 && y >= 0 && x < w && y < h) g[y * w + x] = v; },
    fill(x, y, ww, hh, v = 1) { for (let j = y; j < y + hh; j++) for (let i = x; i < x + ww; i++) M.set(i, j, v); },
    clear(x, y, ww, hh) { M.fill(x, y, ww, hh, 0); },
    plat(x, y, ww) { M.fill(x, y, ww, 1, 2); },
    border() { M.fill(0, 0, w, 1); M.fill(0, h - 1, w, 1); M.fill(0, 0, 1, h); M.fill(w - 1, 0, 1, h); },
  };
  return M;
}

/* ---------- 13개 라운드 ----------
   각 라운드는 build(M)로 맵을 만들고, 아래 정보를 돌려줌 (좌표는 모두 타일 단위)
   start: 주인공 시작 위치 / exit: 출구 위치
   groups: 맵 곳곳에 숨어 있는 적 무리 (가까이 가면 덤벼듦)
   waves: 시간에 따라 몰려오는 적 (t: 시작 후 몇 프레임 뒤, p: 등장 위치)
   zones: 이 맵에서만 쓰는 구역 이름 (채팅에서 "1번 굴" 처럼 부를 수 있음)
   chests: 보물 상자 위치
   req: 클리어 조건 (all: 적 전멸 / waves: 몰려오는 적 전멸 / none: 출구 도착 / survive: 버티기 / target: 특정 적 처치)
*/
const STAGES = [
  // 1. 빈민가 뒷골목 — 기본 조작 익히기
  {
    name: '빈민가 뒷골목', theme: 'slum', req: 'all',
    tactic: '흑수에게 말로 명령하는 법을 익혀요.',
    hint: '엔터를 누르고 "진, 앞의 적을 처치해" 라고 입력해 보세요.',
    build(M) {
      M.border();
      M.fill(0, 26, 110, 4);
      M.fill(20, 24, 2, 2);                         // 나무 상자
      M.plat(30, 23, 4); M.fill(34, 20, 12, 6);     // 차양과 낮은 집
      M.plat(53, 23, 4); M.plat(53, 20, 4); M.fill(57, 17, 13, 9);  // 높은 집으로 가는 발판
      M.fill(84, 24, 3, 2);
      M.plat(74, 21, 6);
      return {
        start: [5, 25], exit: [106, 25],
        groups: [
          { at: [28, 25], list: ['slime', 'slime'] },
          { at: [40, 19], list: ['slime'] },
          { at: [80, 25], list: ['thief', 'slime'] },
          { at: [96, 25], list: ['slime', 'slime', 'thief'] },
        ],
        chests: [[64, 16]],
      };
    },
  },
  // 2. 무너진 시장 — 위층과 아래층 나눠 맡기
  {
    name: '무너진 시장', theme: 'market', req: 'all',
    tactic: '위층과 아래층의 적이 동시에 덤벼요. 흑수를 층마다 나눠 보내세요.',
    hint: '"진, 위층을 맡아" "술, 아래층을 지켜" 처럼 층을 나눠 보세요.',
    build(M) {
      M.border();
      M.fill(0, 32, 140, 4);
      M.plat(4, 29, 5); M.plat(10, 26, 40); M.plat(52, 29, 4); M.plat(56, 26, 36); M.plat(94, 29, 4); M.plat(98, 26, 32);
      M.plat(14, 23, 4); M.plat(18, 20, 20); M.plat(56, 23, 4); M.plat(60, 20, 24); M.plat(100, 23, 4); M.plat(104, 20, 20);
      M.fill(76, 29, 6, 3);                          // 무너진 가판대
      M.fill(44, 30, 2, 2); M.fill(120, 30, 3, 2);
      return {
        start: [4, 31], exit: [136, 31],
        groups: [
          { at: [40, 31], list: ['thief', 'slime', 'slime'] },
          { at: [70, 25], list: ['slime', 'slime', 'thief'] },
          { at: [26, 19], list: ['spear'] },
          { at: [72, 19], list: ['spear', 'slime'] },
          { at: [110, 31], list: ['spear', 'thief'] },
          { at: [114, 19], list: ['slime', 'slime', 'thief'] },
        ],
        chests: [[120, 19], [79, 28]],
      };
    },
  },
  // 3. 하수도 통로 — 긴 통로 가운데서 양쪽 막기
  {
    name: '하수도 통로', theme: 'sewer', req: 'waves',
    tactic: '긴 통로 한가운데에서 양쪽으로 몰려오는 적을 막아야 해요.',
    hint: '"진, 왼쪽을 맡아라" "축, 오른쪽을 막아" 처럼 양쪽에 흑수를 세우고 {이름는} 가운데에 있으세요.',
    build(M) {
      M.fill(0, 0, 160, 22);
      M.clear(1, 8, 158, 10);
      M.plat(74, 14, 12);                            // 가운데 발판
      M.fill(30, 16, 2, 2); M.fill(128, 16, 2, 2);
      return {
        start: [79, 17], exit: [156, 17],
        zones: [
          { name: '왼쪽 통로', keys: ['왼쪽', '좌측', '왼편', '서쪽'], rect: [1, 8, 72, 10], anchor: [66, 17] },
          { name: '오른쪽 통로', keys: ['오른쪽', '우측', '오른편', '동쪽'], rect: [86, 8, 73, 10], anchor: [93, 17] },
          { name: '가운데', keys: ['가운데', '중앙', '중간'], rect: [73, 8, 14, 10], anchor: [80, 17] },
        ],
        spawns: { L: [3, 17], R: [145, 17] },          // 오른쪽 적은 바위 앞에서 나타남
        waves: [
          { t: 200, p: 'L', list: ['slime', 'slime', 'thief'] },
          { t: 480, p: 'R', list: ['slime', 'thief', 'thief'] },
          { t: 800, p: 'L', list: ['spear', 'slime'] }, { t: 800, p: 'R', list: ['spear', 'slime'] },
          { t: 1200, p: 'L', list: ['thief', 'thief', 'slime'] }, { t: 1260, p: 'R', list: ['spear', 'thief', 'slime'] },
          { t: 1700, p: 'L', list: ['spear', 'spear', 'slime'] }, { t: 1700, p: 'R', list: ['spear', 'spear', 'thief'] },
        ],
        chests: [],
      };
    },
  },
  // 4. 안개 숲의 거목 — 위로 올라가며 날짐승 상대하기
  {
    name: '안개 숲의 거목', theme: 'forest', req: 'none',
    tactic: '거대한 나무를 타고 꼭대기까지 올라가요. 박쥐가 많아요.',
    hint: '날아다니는 적에는 높이 뛰는 묘(토끼)가 강해요. "묘, 박쥐를 먼저 처치해"',
    build(M) {
      M.border();
      M.fill(0, 86, 64, 4);
      for (let i = 0; i < 25; i++) {
        const y = 83 - i * 3;
        if (i % 2 === 0) M.plat(14, y, 17); else M.plat(29, y, 17);
      }
      M.plat(2, 68, 10); M.plat(52, 44, 10); M.plat(2, 26, 10); M.plat(52, 62, 8);
      M.plat(2, 9, 60);                               // 나무 꼭대기
      return {
        start: [20, 85], exit: [32, 8],
        groups: [
          { at: [8, 66], list: ['bat', 'bat'] },
          { at: [50, 60], list: ['slime', 'slime'] },
          { at: [40, 54], list: ['bat', 'bat', 'bat'] },
          { at: [56, 43], list: ['slime', 'thief'] },
          { at: [20, 36], list: ['bat', 'bat', 'bat'] },
          { at: [30, 18], list: ['bat', 'bat', 'slime', 'slime'] },
        ],
        chests: [[4, 67], [4, 25]],
      };
    },
  },
  // 5. 도깨비 굴 — 작은 굴 4개를 하나씩 맡기
  {
    name: '도깨비 굴', theme: 'cave', req: 'waves',
    tactic: '좁은 굴 네 개에서 적이 쏟아져요. 굴마다 흑수를 한 명씩 세우세요.',
    hint: '굴마다 번호가 있어요. "진, 1번 굴을 맡아" "축, 4번 굴을 막아"',
    build(M) {
      M.fill(0, 0, 100, 40);
      M.clear(38, 12, 24, 18);                        // 가운데 큰 방
      M.clear(2, 14, 36, 2); M.plat(38, 16, 6);       // 1번 굴 (왼쪽 위)
      M.clear(2, 26, 36, 2);                          // 2번 굴 (왼쪽 아래)
      M.clear(62, 14, 36, 2); M.plat(56, 16, 6);      // 3번 굴 (오른쪽 위)
      M.clear(62, 26, 36, 2);                         // 4번 굴 (오른쪽 아래)
      M.plat(41, 27, 5); M.plat(54, 27, 5); M.plat(45, 24, 10); M.plat(47, 21, 6); M.plat(48, 18, 4); M.plat(48, 15, 4);
      M.clear(48, 3, 4, 9); M.plat(48, 12, 4); M.plat(48, 9, 4); M.plat(48, 6, 4);   // 위로 나가는 구멍
      return {
        start: [50, 29], exit: [49, 5],
        zones: [
          { name: '1번 굴', keys: ['1번', '첫번째', '첫 번째', '왼쪽 위', '왼쪽위', '좌상'], rect: [2, 13, 42, 4], anchor: [40, 15] },
          { name: '2번 굴', keys: ['2번', '두번째', '두 번째', '왼쪽 아래', '왼쪽아래', '좌하'], rect: [2, 25, 38, 5], anchor: [36, 27] },
          { name: '3번 굴', keys: ['3번', '세번째', '세 번째', '오른쪽 위', '오른쪽위', '우상'], rect: [56, 13, 42, 4], anchor: [59, 15] },
          { name: '4번 굴', keys: ['4번', '네번째', '네 번째', '오른쪽 아래', '오른쪽아래', '우하'], rect: [60, 25, 38, 5], anchor: [63, 27] },
        ],
        labels: [['1', 34, 13], ['2', 34, 25], ['3', 64, 13], ['4', 64, 25]],
        spawns: { P1: [3, 15], P2: [3, 27], P3: [96, 15], P4: [96, 27] },
        waves: [
          { t: 150, p: 'P1', list: ['slime', 'slime'] },
          { t: 360, p: 'P4', list: ['thief', 'thief'] },
          { t: 560, p: 'P2', list: ['slime', 'thief'] }, { t: 560, p: 'P3', list: ['slime', 'thief'] },
          { t: 900, p: 'P1', list: ['spear', 'thief'] }, { t: 900, p: 'P4', list: ['spear', 'slime'] },
          { t: 1250, p: 'P1', list: ['thief', 'slime'] }, { t: 1250, p: 'P2', list: ['thief', 'slime'] }, { t: 1250, p: 'P3', list: ['thief', 'slime'] }, { t: 1250, p: 'P4', list: ['thief', 'slime'] },
          { t: 1700, p: 'P2', list: ['spear', 'spear'] }, { t: 1700, p: 'P3', list: ['spear', 'spear'] },
          { t: 2100, p: 'P1', list: ['slime', 'thief', 'thief'] }, { t: 2100, p: 'P4', list: ['slime', 'thief', 'thief'] },
        ],
        chests: [],
      };
    },
  },
  // 6. 낡은 출렁다리 — 원거리 적 먼저 덮치기
  {
    name: '낡은 출렁다리', theme: 'bridge', req: 'none',
    tactic: '긴 다리 건너편 망루에서 궁수들이 쏴요. 방패병이 다리를 막고 있어요.',
    hint: '빠른 흑수로 궁수를 먼저! "오, 궁수를 먼저 처치해". {이름는} 상자 뒤에 숨을 수 있어요.',
    build(M) {
      M.border();
      M.fill(0, 31, 190, 3);                          // 골짜기 바닥
      M.fill(0, 16, 12, 18); M.fill(178, 16, 12, 18); // 양쪽 절벽
      M.plat(12, 16, 166);                            // 다리 (아래로 내려갈 수 있음)
      M.fill(60, 17, 3, 14); M.fill(120, 17, 3, 14);  // 다리 기둥
      for (const y of [28, 25, 22, 19]) { M.plat(56, y, 4); M.plat(63, y, 4); M.plat(116, y, 4); M.plat(123, y, 4); }   // 골짜기 어디에 떨어져도 다리로 올라오는 계단 (3칸 간격)
      M.fill(40, 14, 1, 2); M.fill(84, 14, 1, 2); M.fill(104, 14, 1, 2); M.fill(144, 14, 1, 2);  // 엄폐용 상자
      M.fill(68, 8, 6, 8); M.plat(64, 12, 4);         // 1번 망루
      M.fill(130, 8, 6, 8); M.plat(126, 12, 4);       // 2번 망루
      M.fill(182, 10, 6, 6);                          // 건너편 망루
      return {
        start: [4, 15], exit: [179, 15],
        groups: [
          { at: [50, 15], list: ['shield', 'spear'] },
          { at: [70, 7], list: ['archer', 'archer'] },
          { at: [96, 15], list: ['shield', 'shield', 'thief'] },
          { at: [132, 7], list: ['archer', 'archer'] },
          { at: [152, 15], list: ['spear', 'shield'] },
          { at: [184, 9], list: ['archer', 'archer', 'archer'] },
          { at: [90, 30], list: ['slime', 'slime', 'bat'] },
        ],
        chests: [[95, 30], [71, 7]],
      };
    },
  },
  // 7. 해자 아래 수로 — 내려가며 위에서 오는 기습 막기
  {
    name: '해자 아래 수로', theme: 'moat', req: 'none',
    tactic: '아래로 내려갈수록 지나온 위층에서 적이 뛰어내려 덮쳐요.',
    hint: '"묘, 위쪽을 맡아" 처럼 등 뒤(위)를 지킬 흑수를 정하세요. 미는 추위를 타서 이곳에서 느려요.',
    build(M) {
      M.border();
      M.fill(0, 97, 60, 3);
      for (let i = 0; i < 8; i++) {
        const y = 10 + i * 11;
        M.fill(1, y, 58, 1);
        if (i % 2 === 0) M.clear(46, y, 7, 1); else M.clear(7, y, 7, 1);   // 아래로 떨어지는 구멍 (번갈아 위치)
        M.fill(i % 2 === 0 ? 20 : 34, y - 2, 2, 2);                       // 장애물
      }
      M.plat(1, 6, 58);
      return {
        start: [10, 5], exit: [30, 96],
        groups: [
          { at: [30, 20], list: ['slime', 'slime'] },
          { at: [20, 31], list: ['thief', 'spear'] },
          { at: [40, 42], list: ['bat', 'bat', 'slime'] },
          { at: [16, 53], list: ['shield', 'thief'] },
          { at: [38, 64], list: ['spear', 'spear'] },
          { at: [24, 75], list: ['bat', 'bat', 'thief'] },
          { at: [40, 86], list: ['shield', 'spear', 'slime'] },
        ],
        // 주인공이 지나가면 위층에서 적이 떨어지는 함정
        traps: [
          { y: 32, p: [30, 20], list: ['thief', 'slime'] },
          { y: 54, p: [40, 42], list: ['thief', 'thief', 'spear'] },
          { y: 76, p: [38, 64], list: ['bat', 'bat', 'thief'] },
          { y: 92, p: [24, 75], list: ['spear', 'thief', 'thief'] },
        ],
        chests: [[16, 20], [56, 64]],
      };
    },
  },
  // 8. 성벽 위 봉화대 — 한 지점에서 버티기
  {
    name: '성벽 위 봉화대', theme: 'rampart', req: 'survive', surviveTime: 3600,
    tactic: '{이름가} 봉화대 위에서 60초 동안 봉화를 피워야 해요. 사방에서 적이 몰려와요.',
    hint: '양쪽 성벽, 아래 계단, 하늘을 나눠 맡기세요. "미, 오른쪽 성벽을 맡아" 처럼 명령하면 미가 그쪽으로 돌진해 길을 뚫어요.',
    build(M) {
      M.border();
      M.fill(0, 28, 150, 4);                          // 성 안뜰
      M.fill(10, 18, 130, 2);                         // 성벽 위 길
      for (let x = 12; x < 140; x += 8) M.fill(x, 16, 2, 2);   // 성가퀴
      M.clear(30, 18, 4, 2); M.plat(30, 25, 4); M.plat(30, 22, 4);    // 왼쪽 계단 구멍
      M.clear(116, 18, 4, 2); M.plat(116, 25, 4); M.plat(116, 22, 4); // 오른쪽 계단 구멍
      M.clear(70, 16, 10, 2); M.fill(70, 15, 10, 3);  // 봉화대
      M.fill(0, 10, 10, 18); M.fill(140, 10, 10, 18); // 양쪽 망루
      return {
        start: [40, 17], beacon: [69, 8, 12, 7],       // 봉화대 앞 성문을 미가 부숴야 함
        zones: [
          { name: '왼쪽 성벽', keys: ['왼쪽', '좌측', '왼편'], rect: [10, 8, 59, 10], anchor: [55, 17] },
          { name: '오른쪽 성벽', keys: ['오른쪽', '우측', '오른편'], rect: [81, 8, 59, 10], anchor: [95, 17] },
          { name: '아래 계단', keys: ['아래', '계단', '밑', '안뜰'], rect: [0, 20, 150, 8], anchor: [75, 27] },
          { name: '하늘', keys: ['하늘', '공중'], rect: [0, 0, 150, 8], anchor: [75, 14] },
        ],
        spawns: { L: [11, 9], R: [140, 9], DL: [3, 27], DR: [146, 27], SL: [40, 3], SR: [110, 3] },
        endless: [   // 버티는 동안 계속 몰려오는 적 (등장 위치와 종류)
          ['L', ['spear', 'thief']], ['R', ['spear', 'thief']], ['DL', ['thief', 'thief']], ['DR', ['shield', 'thief']],
          ['SL', ['bat', 'bat']], ['SR', ['bat', 'bat']], ['L', ['shield', 'archer']], ['R', ['archer', 'spear']],
        ],
        chests: [],
      };
    },
  },
  // 9. 감옥 탑 — 단단한 적을 층마다 돌파
  {
    name: '감옥 탑', theme: 'prison', req: 'none',
    tactic: '층마다 갑옷 입은 중갑병이 지키는 탑을 꼭대기까지 올라가요.',
    hint: '중갑병에게는 보통 공격이 반만 들어가요. "사, 중갑병을 노려". 점프로 못 넘는 감방 벽은 "묘, 나를 벽 너머로 데려다 줘" 라고 하면 묘가 업고 뛰어넘어요.',
    build(M) {
      M.border();
      M.fill(0, 100, 48, 4);
      const floors = [88, 76, 64, 52, 40, 28, 16];
      floors.forEach((y, i) => {
        M.fill(1, y, 46, 1);
        const hx = i % 2 === 0 ? 40 : 3;              // 위층으로 가는 구멍 위치 (번갈아)
        M.clear(hx, y, 5, 1);
        M.plat(hx, y + 3, 5); M.plat(hx, y + 6, 5); M.plat(hx, y + 9, 5);
        M.fill(i % 2 === 0 ? 14 : 30, y - 6, 1, 6);   // 감방 쇠창살 벽
      });
      return {
        start: [10, 99], exit: [24, 15],
        // 꼭 묘에게 부탁해야 넘을 수 있는 감방 벽 위에 '!' 표시 [x, y, 흑수, 명령]
        marks: floors.slice(0, 6).map((y, i) => [i % 2 === 0 ? 14 : 30, y - 7, 'myo', '묘, 나를 벽 너머로 데려다 줘']),
        groups: [
          { at: [24, 99], list: ['spear', 'shield'] },
          { at: [20, 87], list: ['knight'] },
          { at: [26, 75], list: ['shield', 'spear', 'spear'] },
          { at: [22, 63], list: ['knight', 'shield'] },
          { at: [26, 51], list: ['archer', 'archer', 'shield'] },
          { at: [20, 39], list: ['knight', 'knight'] },
          { at: [24, 27], list: ['knight', 'shield', 'archer'] },
        ],
        chests: [[6, 87], [44, 63], [6, 39]],
      };
    },
  },
  // 10. 왕도 대광장 — 넓은 곳에서 대규모 무리 상대
  {
    name: '왕도 대광장', theme: 'plaza', req: 'waves',
    tactic: '넓은 광장에 엄청난 수의 적이 사방에서 몰려와요.',
    hint: '무리 지어 오는 적에는 해(돼지)·유(닭)·진이 좋아요. "해, 슬라임 떼를 쓸어버려"',
    build(M) {
      M.border();
      M.fill(0, 30, 140, 4);
      M.fill(64, 26, 12, 4); M.plat(66, 23, 8);       // 분수대
      M.plat(10, 24, 14); M.plat(116, 24, 14); M.plat(30, 19, 12); M.plat(98, 19, 12);   // 건물 발코니
      M.plat(44, 26, 6); M.plat(90, 26, 6);
      M.plat(6, 27, 4); M.plat(112, 27, 4); M.plat(40, 22, 4); M.plat(94, 23, 4);   // 발코니로 오르는 디딤 발판
      return {
        start: [69, 22], exit: [136, 29],
        spawns: { L: [3, 29], R: [124, 29], SL: [20, 4], SR: [120, 4], TL: [16, 23], TR: [122, 23] },   // 오른쪽 적은 잔해 앞에서
        waves: [
          { t: 150, p: 'L', list: ['slime', 'slime', 'slime', 'slime'] }, { t: 150, p: 'R', list: ['slime', 'slime', 'slime', 'slime'] },
          { t: 500, p: 'SL', list: ['bat', 'bat', 'bat'] }, { t: 500, p: 'R', list: ['thief', 'thief', 'slime', 'slime'] },
          { t: 850, p: 'L', list: ['spear', 'spear', 'slime', 'slime', 'slime'] }, { t: 850, p: 'TR', list: ['archer', 'archer'] },
          { t: 1250, p: 'R', list: ['knight', 'slime', 'slime', 'slime'] }, { t: 1250, p: 'SR', list: ['bat', 'bat', 'bat', 'bat'] },
          { t: 1700, p: 'L', list: ['slime', 'slime', 'slime', 'slime', 'slime', 'slime'] }, { t: 1700, p: 'R', list: ['slime', 'slime', 'slime', 'slime', 'slime', 'slime'] },
          { t: 2100, p: 'TL', list: ['archer', 'archer'] }, { t: 2100, p: 'L', list: ['knight', 'shield', 'thief', 'thief'] }, { t: 2100, p: 'R', list: ['shield', 'spear', 'thief', 'thief'] },
        ],
        chests: [[16, 23], [102, 18]],
      };
    },
  },
  // 11. 왕도의 지붕들 — 도망치는 암살자 추격
  {
    name: '왕도의 지붕들', theme: 'rooftop', req: 'target', target: 'assassin',
    tactic: '지붕 위를 뛰어다니며 도망치는 암살자를 잡아야 해요. 암살자는 {이름}에게 단검을 던져요.',
    hint: '대장급 적은 인(호랑이), 도망치는 적은 술(개)이 잘 쫓아요. "인, 암살자를 쫓아라"',
    build(M) {
      M.border();
      M.fill(0, 40, 220, 4);                          // 아래 골목길
      // 지붕들: [시작 x, 폭, 지붕 높이(행)]
      const roofs = [[1, 16, 24], [20, 12, 22], [35, 14, 20], [53, 10, 23], [66, 16, 21], [86, 12, 19], [101, 14, 22], [119, 10, 20], [132, 16, 23], [152, 12, 21], [168, 14, 19], [186, 10, 22], [199, 20, 20]];
      roofs.forEach(([x, w, top]) => { M.fill(x, top, w, 40 - top); M.fill(x - 1, top, 1, 1); M.fill(x + w, top, 1, 1); });
      // 지붕 사이 골목마다 3칸 간격 사다리 발판 (골목에 떨어져도 지붕으로 돌아갈 수 있게)
      for (let i = 0; i + 1 < roofs.length; i++) {
        const [ax, aw, at] = roofs[i], [bx, , bt] = roofs[i + 1];
        const g0 = ax + aw + 1, g1 = bx - 2;               // 처마를 뺀 골목 칸
        if (g1 < g0) continue;
        const lowTop = Math.min(at, bt);
        for (let y = 37; y > lowTop; y -= 3) M.plat(g0, y, g1 - g0 + 1);
      }
      return {
        start: [4, 23], exit: [214, 19],
        groups: [
          { at: [40, 19], list: ['assassin'] },
          { at: [72, 20], list: ['archer', 'spear'] },
          { at: [58, 22], list: ['spear', 'spear', 'thief'] },
          { at: [125, 19], list: ['archer', 'archer'] },
          { at: [140, 22], list: ['shield', 'thief', 'thief'] },
          { at: [172, 18], list: ['spear', 'archer'] },
        ],
        chests: [[99, 39], [149, 39]],
      };
    },
  },
  // 12. 대관원 정원 미로 — 세 갈래 길의 대장 동시 공략
  {
    name: '대관원 정원', theme: 'garden', req: 'target', target: 'captain',
    tactic: '세 갈래 정원 길 끝마다 경비대장이 있어요. 셋 다 쓰러뜨려야 문이 열려요.',
    hint: '흑수를 나눠 보내세요. "인은 위 대장을, 사는 가운데 대장을 잡아"',
    build(M) {
      M.border();
      M.fill(0, 42, 150, 4);
      M.fill(1, 32, 148, 2); M.clear(143, 32, 5, 2); M.plat(140, 38, 4); M.plat(144, 35, 4);   // 아래 길 → 가운데 길 (오른쪽 끝)
      M.fill(1, 20, 148, 2); M.clear(2, 20, 5, 2); M.plat(6, 28, 4); M.plat(2, 25, 4);         // 가운데 길 → 위 길 (왼쪽 끝)
      for (let x = 20; x < 140; x += 24) { M.fill(x, 40, 1, 2); M.fill(x + 12, 30, 1, 2); M.fill(x + 6, 18, 1, 2); }   // 생울타리
      M.plat(40, 37, 8); M.plat(90, 37, 8); M.plat(60, 26, 10); M.plat(110, 26, 8); M.plat(30, 15, 10); M.plat(90, 14, 10);
      M.plat(2, 22, 4); M.plat(106, 29, 4); M.plat(56, 29, 4); M.plat(26, 18, 3); M.plat(86, 17, 4);   // 위 길 입구와 높은 발판으로 오르는 디딤 발판
      return {
        start: [5, 41], exit: [75, 19],
        zones: [
          { name: '아래 길', keys: ['아래 길', '아랫길', '아래', '1층'], rect: [1, 34, 148, 8] },
          { name: '가운데 길', keys: ['가운데', '중간', '2층'], rect: [1, 22, 148, 10] },
          { name: '위 길', keys: ['위 길', '윗길', '위', '3층'], rect: [1, 8, 148, 12] },
        ],
        groups: [
          { at: [138, 41], list: ['captain', 'spear'] },
          { at: [60, 41], list: ['shield', 'thief'] },
          { at: [10, 31], list: ['captain', 'archer'] },
          { at: [80, 31], list: ['knight', 'spear'] },
          { at: [140, 19], list: ['captain', 'shield'] },
          { at: [50, 19], list: ['archer', 'archer', 'bat'] },
        ],
        chests: [[100, 41], [112, 25], [34, 14]],
      };
    },
  },
  // 13. 대관원 왕좌 — 최종 보스
  {
    name: '대관원 왕좌', theme: 'throne', req: 'target', target: 'boss',
    tactic: '왕관을 훔친 가짜 군주와의 마지막 싸움이에요. 싸울수록 모습이 바뀌어요.',
    hint: '처음엔 갑옷을 입고 있어요(갑옷에 강한 흑수). 갑옷이 깨지면 부하를 불러요(무리·날짐승에 강한 흑수).',
    build(M) {
      M.border();
      M.fill(0, 30, 80, 4);
      M.plat(8, 24, 12); M.plat(60, 24, 12); M.plat(32, 18, 16);
      return {
        start: [8, 29],
        groups: [{ at: [60, 29], list: ['boss'] }],
        chests: [],
      };
    },
  },
];

/* ---------- 라운드마다 꼭 특정 흑수의 도움이 필요한 관문 ----------
   who: 해결할 수 있는 흑수 / blocks: 길을 막는 칸들 [x, y, 폭, 높이] (해결하면 사라짐)
   spot: 흑수가 가서 일을 하는 자리 / sign: 도움말 표지판 위치 / words: 채팅에서 이 관문을 가리키는 말
   cmd: 명령 예시 / why: 왜 그 흑수만 할 수 있는지 / done: 해결했을 때 문구
   prop: 관문과 이어진 장치의 위치 (레버, 틈, 종, 열쇠가 묻힌 잔해 등) */
const OBSTACLES = {
  0:  { who: 'jin',  kind: 'vines',     name: '덩굴로 막힌 골목',   act: '덩굴 태우기',   blocks: [[100, 1, 2, 25]], spot: [97, 25],  sign: [94, 25],
        words: /(덩굴|넝쿨)/, cmd: '진, 덩굴 태워', why: '질긴 덩굴은 진의 불길로만 태울 수 있어요.', done: '진의 불길에 덩굴이 타 버렸다!' },
  1:  { who: 'sul',  kind: 'lockgate',  name: '잠긴 문',            act: '열쇠 찾기',     blocks: [[130, 1, 2, 31]],  spot: [88, 31],  sign: [126, 31], prop: [88, 31],
        words: /(열쇠|냄새|잠긴)/, cmd: '술, 열쇠 냄새 찾아', why: '잔해 속에 묻힌 열쇠는 코가 좋은 술만 찾을 수 있어요.', done: '술이 잔해 속에서 열쇠를 찾아 문을 열었다!' },
  2:  { who: 'chuk', kind: 'rock',      name: '통로를 막은 큰 바위', act: '바위 부수기',   blocks: [[148, 8, 2, 10]],  spot: [145, 17], sign: [142, 17],
        words: /(바위|돌덩이|큰\s?돌)/, cmd: '축, 바위 부숴', why: '커다란 바위는 힘센 축의 몽둥이로만 부술 수 있어요.', done: '축이 바위를 산산조각 냈다!' },
  3:  { who: 'myo',  kind: 'branches',  name: '꼭대기를 덮은 가지', act: '레버 내리기',   blocks: [[1, 10, 62, 1]],   spot: [56, 43],  sign: [33, 13], prop: [57, 33],
        words: /(레버|지렛대)/, cmd: '묘, 레버 내려', why: '오른쪽 곁가지 위 높은 곳의 레버는 높이 뛰는 묘만 닿아요.', done: '묘가 레버를 당기자 가지 덮개가 열렸다!' },
  4:  { who: 'ja',   kind: 'grate',     name: '출구의 쇠창살',      act: '틈으로 들어가 창살 열기', blocks: [[48, 11, 4, 1]], spot: [39, 29], sign: [44, 29], prop: [37, 27],
        words: /(틈|창살|쇠살|구멍)/, cmd: '자, 틈으로 들어가서 창살 열어', why: '왼쪽 벽의 좁은 틈은 몸집이 작은 자만 지나갈 수 있어요.', done: '자가 틈 안쪽의 장치를 돌려 창살을 올렸다!' },
  5:  { who: 'o',    kind: 'barricade', name: '두꺼운 방벽',        act: '방벽 들이받기', blocks: [[170, 1, 2, 15]],  spot: [166, 15], sign: [162, 15],
        words: /(방벽|바리케이드|목책)/, cmd: '오, 방벽 들이받아', why: '두꺼운 방벽은 오의 돌격으로만 무너뜨릴 수 있어요.', done: '오가 돌격해 방벽을 무너뜨렸다!' },
  6:  { who: 'yu',   kind: 'wooddoor',  name: '나무 문',            act: '나무 문 태우기', blocks: [[20, 88, 2, 9]],  spot: [17, 96],  sign: [14, 96],
        words: /(나무\s?문|문)/, cmd: '유, 나무 문 태워', why: '젖은 나무 문은 유의 혈염도 불길로만 태울 수 있어요.', done: '유의 혈염도가 타오르며 나무 문을 태웠다!' },
  7:  { who: 'mi',   kind: 'irongate',  name: '봉화대 앞 성문',     act: '성문 부수기',   blocks: [[60, 1, 2, 17], [60, 20, 2, 8]], spot: [57, 17], sign: [54, 17],
        words: /(성문|철문|쇠문)/, cmd: '미, 성문 부숴', why: '단단한 성문은 공성에 특화된 미만 부술 수 있어요.', done: '미가 돌진해 성문을 부쉈다!' },
  8:  { who: 'sa',   kind: 'hatch',     name: '꼭대기로 가는 쇠문', act: '감방 속 열쇠 가져오기', blocks: [[40, 16, 5, 1]], spot: [33, 27], sign: [37, 27], prop: [31, 26],
        words: /(열쇠|쇠창살|창살|감방)/, cmd: '사, 쇠창살 사이로 들어가서 열쇠 가져와', why: '감방 쇠창살 틈은 비쩍 마른 사만 드나들 수 있어요.', done: '사가 감방 속 열쇠를 가져와 쇠문을 열었다!' },
  9:  { who: 'hae',  kind: 'rubble',    name: '출구를 막은 잔해',   act: '잔해 치우기',   blocks: [[128, 1, 4, 29]], spot: [125, 29], sign: [121, 29],
        words: /(잔해|수레|무더기)/, cmd: '해, 잔해 치워', why: '무거운 잔해는 해의 내려찍기로만 치울 수 있어요.', done: '해가 잔해를 내려찍어 치웠다!' },
  10: { who: 'in',   kind: 'bargate',   name: '빗장 걸린 지붕 문',  act: '건너가서 빗장 열기', blocks: [[196, 1, 2, 21]], spot: [193, 21], sign: [190, 21],
        words: /(빗장|건너|지붕\s?문)/, cmd: '인, 건너가서 빗장 열어', why: '문 너머로 크게 뛰어넘는 건 인만 할 수 있어요.', done: '인이 문을 뛰어넘어 빗장을 풀었다!' },
  11: { who: 'sin',  kind: 'hedge',     name: '위 길의 생울타리 문', act: '종 치기',      blocks: [[2, 20, 5, 2]],    spot: [40, 31], sign: [11, 31], prop: [40, 25],
        words: /(종|방울)/, cmd: '신, 봉으로 종 쳐', why: '가운데 길 위에 높이 매달린 종은 봉이 늘어나는 신만 칠 수 있어요.', done: '신이 종을 치자 생울타리 문이 열렸다!' },
  12: { who: 'jin',  kind: 'barrier',   name: '가짜 군주의 결계',   act: '결계 깨기',     blocks: [[24, 1, 2, 29]],   spot: [21, 29], sign: [18, 29],
        words: /(결계|봉인|여의주)/, cmd: '진, 결계 깨', why: '가짜 군주의 결계는 진의 여의주로만 깰 수 있어요.', done: '진의 여의주가 빛나며 결계가 깨졌다!' },
};

/* ---------- 미니보스: 1~12라운드 마지막에 나타나는 강한 적 ----------
   라운드의 클리어 조건을 채우면(출구 도착·적 전멸·버티기 등) 그 자리에 등장하고, 쓰러뜨려야 라운드를 깸.
   몇 초마다 큰 공격을 준비하며 '!'를 띄움 → 그동안 정해진 흑수(who)에게 명령(words)하면 파훼 성공
   (보스가 휘청이며 큰 피해, 5초 동안 기절해 받는 피해 1.5배). 제때 못 하면 실패 효과(fail)가 터짐.
   base: 모습과 움직임을 빌려 올 적 종류 / k: 크기 배율 / adds: 'summon' 실패 때 부르는 부하
   fail: slam(주변 강타) · heal(체력 회복) · summon(부하 소환) · volley(화살 세례) */
const MINIBOSS = [
  { name: '골목 왕초',        base: 'thief',   k: 1.6, who: 'jin',  cmd: '진, 불 뿜어',          words: /(불|숨결|뿜|태워)/,
    tell: '몽둥이를 크게 치켜들었다!',       fail: 'slam',   failText: '몽둥이로 땅을 내리쳤다!',   ok: '...태워 주마.' },
  { name: '장터 소매치기 두목', base: 'thief', k: 1.6, who: 'sul',  cmd: '술, 냄새로 찾아 물어',  words: /(냄새|찾아|물어|쫓아)/,
    tell: '연막 속에 숨어 상처를 핥는다!',   fail: 'heal',   failText: '연막 속에서 체력을 되찾았다!', ok: '킁킁, 거기 있죠? 왈!' },
  { name: '하수도 왕슬라임',  base: 'slime',   k: 1.6, who: 'chuk', cmd: '축, 내려쳐',            words: /(내려쳐|내리쳐|때려|부숴|터뜨|쳐)/,
    tell: '몸을 잔뜩 부풀렸다!',             fail: 'summon', failText: '몸이 갈라져 새끼 슬라임이 쏟아졌다!', adds: ['slime', 'slime', 'slime'], ok: '...터뜨린다.' },
  { name: '안개 숲 큰박쥐',   base: 'bat',     k: 1.6, who: 'myo',  cmd: '묘, 뛰어올라 베어',     words: /(뛰어|베어|점멸|올라|베)/,
    tell: '높이 날아올라 초음파를 모은다!',  fail: 'slam',   failText: '귀를 찢는 초음파가 퍼졌다!', ok: '위로 도망쳐도 소용없어!' },
  { name: '도깨비 대장',      base: 'spear',   k: 1.5, who: 'ja',   cmd: '자, 쥐떼 풀어',         words: /(쥐떼|분신|풀어|덮쳐|물어)/,
    tell: '방망이를 휘둘러 도깨비들을 부른다!', fail: 'summon', failText: '도깨비들이 굴에서 뛰쳐나왔다!', adds: ['thief', 'thief', 'bat'], ok: '우리 쪽수가 더 많지롱~' },
  { name: '다리 지기 방패장', base: 'shield',  k: 1.5, who: 'o',    cmd: '오, 들이받아',          words: /(들이받|돌격|받아|부딪|돌진)/,
    tell: '거대한 방패를 세우고 몸을 웅크렸다!', fail: 'slam', failText: '방패로 모두를 밀쳐 냈다!', ok: '방패째로 날려 주지!' },
  { name: '수로의 명사수',    base: 'archer',  k: 1.6, who: 'yu',   cmd: '유, 달려들어 베어',     words: /(베어|베라|달려들|연속|싸워)/,
    tell: '활시위를 끝까지 당겨 화살 비를 겨눈다!', fail: 'volley', failText: '화살이 비처럼 쏟아졌다!', ok: '활 따위 내 칼이 더 빨라!' },
  { name: '성벽 파수장',      base: 'knight',  k: 1.35, who: 'mi',  cmd: '미, 돌진해서 부숴',     words: /(돌진|부숴|들이받|밀어|부수)/,
    tell: '갑옷을 단단히 조이고 숨을 고른다!', fail: 'heal',  failText: '숨을 고르며 상처를 회복했다!', ok: '으아아, 비켜 주세요오!' },
  { name: '감옥 간수장',      base: 'knight',  k: 1.35, who: 'sa',  cmd: '사, 독 물려',           words: /(독|물려|물어|휘감|채찍)/,
    tell: '쇠사슬을 머리 위로 크게 돌린다!', fail: 'slam',   failText: '쇠사슬이 사방을 휩쓸었다!', ok: '스으... 갑옷 틈으로 독이 스민다.' },
  { name: '광장 깃발대장',    base: 'captain', k: 1.3, who: 'hae',  cmd: '해, 내려찍어',          words: /(내려찍|찍어|깔아|짓눌|내리찍)/,
    tell: '깃발을 높이 흔들어 병사를 부른다!', fail: 'summon', failText: '광장 너머에서 병사들이 몰려왔다!', adds: ['spear', 'shield', 'archer'], ok: '꿀꿀, 깃발째 납작하게!' },
  { name: '지붕 위 그림자 검객', base: 'thief', k: 1.7, who: 'in',  cmd: '인, 덮쳐',              words: /(덮쳐|덮치|사냥|물어|뛰어들)/,
    tell: '그림자 속에서 기습을 노린다!',    fail: 'slam',   failText: '그림자에서 튀어나와 모두를 베었다!', ok: '숨어도 냄새는 못 숨기지.' },
  { name: '정원 수문장',      base: 'captain', k: 1.3, who: 'sin',  cmd: '신, 봉으로 찔러',       words: /(봉|찔러|찌르|늘려|늘어)/,
    tell: '담장 위로 뛰어올라 창을 겨눈다!', fail: 'volley', failText: '창이 비처럼 쏟아졌다!', ok: '끼끼, 봉이 더 길다!' },
];

/* ---------- 유물: 보물 상자에서 얻는 고유 능력 (하나씩만 얻음) ---------- */
const RELICS = [
  { id: 'scale',     name: '용비늘 부적',   desc: '흑수가 받는 피해 -15%',                         color: '#7fb4d2' },
  { id: 'cord2',     name: '붉은 실팔찌',   desc: '흑수의 공격 간격 -12%',                         color: '#c8504a' },
  { id: 'drum',      name: '오래된 전고',   desc: '싸우라는 명령을 받은 흑수 공격력 +15%',         color: '#b08a5a' },
  { id: 'pouchH',    name: '흑수환 주머니', desc: '적이 흑수환을 더 자주 떨어뜨림',                color: '#8a5ab0' },
  { id: 'silvergag', name: '은 피리',       desc: '흑수 이동·보조 능력의 대기시간 25% 감소',      color: '#c8ccd4' },
  { id: 'feather',   name: '군주의 깃털',   desc: '쓰러진 흑수가 두 배 빨리 일어남',               color: '#e8d08a' },
  { id: 'incense',   name: '푸른 향낭',     desc: '흑수가 적을 처치하면 10% 확률로 주인공 체력 1 회복', color: '#6aa8a0' },
  { id: 'mapfrag',   name: '지도 조각',     desc: '보물 상자에서 흑수환 +3, 보물을 찾으러 가는 술이 30% 빨라짐', color: '#d8c9a8' },
  { id: 'jade',      name: '옥 노리개',     desc: '주인공 최대 체력 +3',                           color: '#7ac89a' },
  { id: 'bell2',     name: '청동 방울',     desc: '흑수화가 5초 더 오래 감',                       color: '#c9a54a' },
];
// 흑수 레벨: 처치 경험치가 이 값에 닿을 때마다 1씩 오름 (최대 8)
const XP_LEVELS = [4, 10, 18, 28, 40, 55, 72, 92];

/* ---------- 흑수의 이동·보조 능력 (명령하면 바로 사용, 대기시간 cd초) ---------- */
const UTILS = {
  jin:  { name: '여의주의 가호', cmd: '진, 보호막 씌워 줘',   desc: '주인공에게 공격을 한 번 막는 보호막',            cd: 30, words: /(보호막|가호)/ },
  sul:  { name: '보물 찾아오기', cmd: '술, 보물 찾아와',     desc: '술이 직접 보물 상자와 흑수환을 찾아가 열고 챙겨 옴 (보물 찾기는 술만 할 수 있음, "술, 왼쪽 보물 찾아와"처럼 방향 지정 가능)', cd: 0, words: null },
  chuk: { name: '던져 올리기',   cmd: '축, 나를 던져 올려',   desc: '주인공을 아주 높이 던져 올림',                   cd: 6,  words: /(던져|들어\s?올려|띄워)/ },
  myo:  { name: '업어 넘기기',   cmd: '묘, 업어 줘',          desc: '벽 너머나 위층으로 업고 뛰어넘음',               cd: 0,  words: null },
  ja:   { name: '정찰',          cmd: '자, 정찰해',           desc: '20초 동안 미니맵에 모든 적을 보여 주고, 자가 남은 적을 찾아다니며 처치함', cd: 40, words: /(정찰|살펴|염탐)/ },
  o:    { name: '태우기',        cmd: '오, 태워 줘',          desc: '말이 된 오를 타고 2.3배 빠르게 달림, 부딪힌 적에게 작은 피해 ("오, 내려 줘"로 내림)', cd: 0, words: /(태워|올라타|타자|등에\s?태)/ },
  yu:   { name: '함성',          cmd: '유, 함성 질러',        desc: '10초 동안 모든 흑수 공격력 +20%',               cd: 45, words: /(함성|기합|사기)/ },
  mi:   { name: '양털 온기',     cmd: '미, 따뜻하게 해 줘',   desc: '주인공 체력 4 회복',                             cd: 40, words: /(따뜻|양털|녹여|치료|회복)/ },
  sa:   { name: '그림자 숨기',   cmd: '사, 나를 숨겨 줘',     desc: '8초 동안 적이 주인공을 찾지 못함',              cd: 35, words: /(숨겨|은신|몰래)/ },
  hae:  { name: '잔치',          cmd: '해, 먹을 것 나눠 줘',  desc: '모든 흑수 체력 40% 회복, 쓰러진 흑수도 일어남', cd: 60, words: /(먹을\s?것|밥|도시락|잔치|배불)/ },
  in:   { name: '포효',          cmd: '인, 위협해',           desc: '주변 적을 2.5초 동안 얼어붙게 함',              cd: 30, words: /(위협|포효|겁\s?줘|으르렁)/ },
  sin:  { name: '장대 뛰기',     cmd: '신, 장대로 날려 줘',   desc: '봉을 짚고 앞으로 멀리 뛰게 해 줌',              cd: 5,  words: /(장대|봉으로\s?(날|나를)|멀리\s?뛰게)/ },
};
