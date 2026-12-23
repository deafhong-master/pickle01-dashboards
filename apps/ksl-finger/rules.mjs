// rules.mjs — 🤟 한글 지문자 카메라 연습기 v1 · 규칙 기반 인식 엔진 (DOM 없음, 순수 함수)
//
// 손 모양 기준: 2016 국립국어원 한국수어 수형 사전·한국수화사전(2005) 계열 설명과
// 한국 수어 지문자 사진 자료(위키백과 KSL_n.jpg 등)를 대조해 정리한 "기본 규칙"입니다.
// 1차 버전이므로 실제 손 모양·각도·조명에 따라 오인식할 수 있습니다.
//
// 손가락 번호(국립국어원 표기): 1지=검지, 2지=중지, 3지=약지, 4지=새끼, 5지=엄지.

export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
export const FINGER_KO = { thumb: '엄지', index: '검지', middle: '중지', ring: '약지', pinky: '새끼' };
export const LANDMARK = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};

// 기본 임계값 (손가락 펴짐 비율 = MCP→TIP 직선거리 / 세 마디 길이 합)
export const DEFAULT_CURL_T = { index: 0.66, middle: 0.66, ring: 0.66, pinky: 0.66 };
export const DEFAULT_EXT_T = { index: 0.86, middle: 0.86, ring: 0.86, pinky: 0.86 };

export const DIR_KO = { U: '↑ 위', D: '↓ 아래', S: '↔ 옆', F: '⤴ 앞(카메라 쪽)' };
export const PALM_KO = { front: '손바닥이 카메라 쪽', back: '손등이 카메라 쪽(손바닥은 내 쪽)' };

// ---------------------------------------------------------------------------
// 지문자 정의 (기본 24자 + 확장 복합모음 7자)
//   tpl: 손가락 목표 상태 (1 = 펴짐, 0.5 = 반쯤 굽힘, 0 = 굽힘/접힘)
//   dir: 손끝이 향하는 방향 (U 위 / D 아래 / S 옆 / F 앞(카메라))
//   palm: 'front' | 'back' | null(무관)
//   special: ring(엄지·검지 원) | tightAll(네 손가락 붙임) | tightMR(중지·약지 붙임) | spread(벌림)
// ---------------------------------------------------------------------------
export const LETTERS = {
  'ㄱ': { group: 'c', tpl: { thumb: 1, index: 1, middle: 0, ring: 0, pinky: 0 }, dir: 'D', dirFinger: 'index', palm: null, special: null,
    desc: "엄지와 검지만 편 'ㄱ' 모양을 아래로 내려요.", tip: '검지 끝은 아래, 엄지는 옆으로.' },
  'ㄴ': { group: 'c', tpl: { thumb: 1, index: 1, middle: 0, ring: 0, pinky: 0 }, dir: 'S', dirFinger: 'index', palm: null, special: null,
    desc: "엄지와 검지만 편 'ㄱ' 모양을 옆으로 눕혀요.", tip: '검지가 옆(좌우)을 가리켜요.' },
  'ㄷ': { group: 'c', tpl: { thumb: 0, index: 1, middle: 1, ring: 0, pinky: 0 }, dir: 'S', dirFinger: 'index', palm: null, special: null,
    desc: '검지와 중지를 나란히 펴서 옆으로 향해요.', tip: '두 손가락 끝이 옆을 가리켜요.' },
  'ㄹ': { group: 'c', tpl: { thumb: 0, index: 1, middle: 1, ring: 1, pinky: 0 }, dir: null, dirFinger: 'index', palm: null, special: 'spread',
    desc: '검지·중지·약지를 펴서 살짝 벌려요.', tip: 'ㅌ과 헷갈리지 않게 손가락을 벌려요.' },
  'ㅁ': { group: 'c', tpl: { thumb: 0, index: 0.5, middle: 0.5, ring: 0, pinky: 0 }, dir: null, dirFinger: 'index', palm: null, special: null,
    desc: '검지와 중지를 갈고리처럼 반쯤 구부리고 나머지는 쥐어요.', tip: "'ㅁ' 상자 모양." },
  'ㅂ': { group: 'c', tpl: { thumb: 0, index: 1, middle: 1, ring: 1, pinky: 1 }, dir: 'U', dirFinger: 'index', palm: null, special: null,
    desc: '네 손가락을 붙여 곧게 올리고 엄지는 손바닥 쪽으로 접어요.', tip: '네 손가락을 나란히 붙여 위로 세워요 (살짝 벌어져도 괜찮아요).' },
  'ㅅ': { group: 'c', tpl: { thumb: 0, index: 1, middle: 1, ring: 0, pinky: 0 }, dir: 'D', dirFinger: 'index', palm: null, special: null, alias: ['ㅠ'],
    desc: '검지와 중지를 펴서 아래로 향해요. (ㅠ와 같은 모양이에요)', tip: '두 손가락 끝이 아래.' },
  'ㅇ': { group: 'c', tpl: { thumb: 0.5, index: 0.5, middle: 1, ring: 1, pinky: 1 }, dir: null, dirFinger: 'index', palm: null, special: 'ring',
    desc: '엄지와 검지 끝을 맞대어 동그란 원을 만들고 중지·약지·새끼는 위로 펴요.', tip: "'OK' 모양 원 + 세 손가락은 펴짐." },
  'ㅈ': { group: 'c', tpl: { thumb: 1, index: 1, middle: 1, ring: 0, pinky: 0 }, dir: 'D', dirFinger: 'index', palm: null, special: null,
    desc: '엄지·검지·중지를 펴서 아래로 향해요.', tip: '약지·새끼는 접어요.' },
  'ㅊ': { group: 'c', tpl: { thumb: 1, index: 1, middle: 1, ring: 1, pinky: 0 }, dir: 'D', dirFinger: 'index', palm: null, special: null,
    desc: '엄지·검지·중지·약지를 펴서 아래로 향해요.', tip: '새끼만 접어요.' },
  'ㅋ': { group: 'c', tpl: { thumb: 1, index: 0.5, middle: 1, ring: 0, pinky: 0 }, dir: 'D', dirFinger: 'middle', palm: null, special: null,
    desc: '엄지와 중지를 펴고 검지는 반쯤 구부려요.', tip: '중지 끝은 아래로.' },
  'ㅌ': { group: 'c', tpl: { thumb: 0, index: 1, middle: 1, ring: 1, pinky: 0 }, dir: null, dirFinger: 'index', palm: null, special: 'tightMR',
    desc: '검지·중지·약지를 펴고 중지와 약지를 꼭 붙여요.', tip: '중지·약지가 떨어지면 ㄹ처럼 보여요.' },
  'ㅍ': { group: 'c', tpl: { thumb: 0, index: 0.5, middle: 0.5, ring: 0.5, pinky: 0.5 }, dir: null, dirFinger: 'index', palm: null, special: 'spread4',
    desc: '네 손가락을 벌린 채 관절을 구부려 발톱(갈퀴) 모양을 만들어요.', tip: '손가락 사이를 벌려요.' },
  'ㅎ': { group: 'c', tpl: { thumb: 1, index: 0, middle: 0, ring: 0, pinky: 0 }, dir: 'U', dirFinger: 'thumb', palm: null, special: null,
    desc: '주먹을 쥐고 엄지만 위로 세워요.', tip: '엄지 끝이 위.' },

  'ㅏ': { group: 'v', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 0 }, dir: 'U', dirFinger: 'index', palm: 'front', special: null,
    desc: '검지를 위로 세우고 손바닥을 카메라(앞) 쪽으로 보여요.', tip: '손바닥이 보이면 ㅏ, 손등이 보이면 ㅗ.' },
  'ㅑ': { group: 'v', tpl: { thumb: 0, index: 1, middle: 1, ring: 0, pinky: 0 }, dir: 'U', dirFinger: 'index', palm: 'front', special: null,
    desc: '검지와 중지를 위로 세우고 손바닥은 카메라 쪽으로.', tip: 'ㅏ 모양에서 손가락 하나 더.' },
  'ㅓ': { group: 'v', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 0 }, dir: 'F', dirFinger: 'index', palm: null, special: null,
    desc: '검지를 카메라(앞) 쪽으로 뻗어요.', tip: '화면에서 검지가 짧아 보여요. 손끝을 카메라로.' },
  'ㅕ': { group: 'v', tpl: { thumb: 0, index: 1, middle: 1, ring: 0, pinky: 0 }, dir: 'F', dirFinger: 'index', palm: null, special: null,
    desc: '검지와 중지를 카메라(앞) 쪽으로 뻗어요.', tip: '두 손가락이 카메라를 향해 짧게 보여요.' },
  'ㅗ': { group: 'v', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 0 }, dir: 'U', dirFinger: 'index', palm: 'back', special: null,
    desc: '검지를 위로 세우고 손등을 카메라 쪽으로 보여요.', tip: '손등이 보이면 ㅗ, 손바닥이 보이면 ㅏ.' },
  'ㅛ': { group: 'v', tpl: { thumb: 0, index: 1, middle: 1, ring: 0, pinky: 0 }, dir: 'U', dirFinger: 'index', palm: 'back', special: null,
    desc: '검지와 중지를 위로 세우고 손등을 카메라 쪽으로.', tip: 'ㅗ 모양에서 손가락 하나 더.' },
  'ㅜ': { group: 'v', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 0 }, dir: 'D', dirFinger: 'index', palm: null, special: null,
    desc: '검지를 아래로 내려요.', tip: '검지 끝이 아래.' },
  'ㅠ': { group: 'v', core: 'ㅅ', tpl: { thumb: 0, index: 1, middle: 1, ring: 0, pinky: 0 }, dir: 'D', dirFinger: 'index', palm: null, special: null,
    desc: '검지와 중지를 아래로 내려요. (ㅅ과 같은 손 모양 — 문맥으로 구분해요)', tip: '두 손가락 끝이 아래.' },
  'ㅡ': { group: 'v', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 0 }, dir: 'S', dirFinger: 'index', palm: null, special: null,
    desc: '검지를 옆으로(좌우로) 눕혀요.', tip: '검지가 옆을 가리켜요.' },
  'ㅣ': { group: 'v', tpl: { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 1 }, dir: 'U', dirFinger: 'pinky', palm: 'front', special: null,
    desc: '새끼손가락만 위로 세우고 손바닥은 카메라 쪽으로 보여요.', tip: '새끼만 펴요.' },

  // 확장(복합 모음) — 기본형 + ㅣ 를 동시에
  'ㅐ': { group: 'x', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 1 }, dir: 'U', dirFinger: 'index', palm: 'front', special: null,
    desc: 'ㅏ + ㅣ — 검지와 새끼를 위로 세우고 손바닥은 카메라 쪽으로.', tip: '검지·새끼 두 개만 펴요.' },
  'ㅒ': { group: 'x', tpl: { thumb: 0, index: 1, middle: 1, ring: 0, pinky: 1 }, dir: 'U', dirFinger: 'index', palm: 'front', special: null,
    desc: 'ㅑ + ㅣ — 검지·중지·새끼를 위로, 손바닥은 카메라 쪽으로.', tip: '세 손가락을 펴요.' },
  'ㅔ': { group: 'x', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 1 }, dir: 'F', dirFinger: 'index', palm: null, special: null,
    desc: 'ㅓ + ㅣ — 검지와 새끼를 펴고 손끝을 카메라 앞쪽으로.', tip: '화면에서 손가락이 짧게 보여요.' },
  'ㅖ': { group: 'x', tpl: { thumb: 0, index: 1, middle: 1, ring: 0, pinky: 1 }, dir: 'F', dirFinger: 'index', palm: null, special: null,
    desc: 'ㅕ + ㅣ — 검지·중지·새끼를 펴고 손끝을 카메라 앞쪽으로.', tip: '세 손가락을 카메라로.' },
  'ㅚ': { group: 'x', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 1 }, dir: 'U', dirFinger: 'index', palm: 'back', special: null,
    desc: 'ㅗ + ㅣ — 검지와 새끼를 위로 세우고 손등을 카메라 쪽으로.', tip: '손등이 보여야 해요.' },
  'ㅟ': { group: 'x', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 1 }, dir: 'D', dirFinger: 'index', palm: null, special: null,
    desc: 'ㅜ + ㅣ — 검지와 새끼를 아래로 내려요.', tip: '두 손가락 끝이 아래.' },
  'ㅢ': { group: 'x', tpl: { thumb: 0, index: 1, middle: 0, ring: 0, pinky: 1 }, dir: 'S', dirFinger: 'index', palm: null, special: null,
    desc: 'ㅡ + ㅣ — 검지와 새끼를 옆으로 눕혀요.', tip: '두 손가락이 옆을 가리켜요.' },
};

export const ALL_LETTERS = Object.keys(LETTERS);            // 31자 (기본 24 + 확장 7)
export const CORE_LETTERS = ALL_LETTERS.filter((k) => !LETTERS[k].core); // ㅠ는 ㅅ과 같은 모양 → 30개 모양

export function coreOf(letter) {
  const def = LETTERS[letter];
  return (def && def.core) || letter;
}

// ---------------------------------------------------------------------------
// 좌표 유틸
// ---------------------------------------------------------------------------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const r3 = (x) => Math.round(x * 1000) / 1000;
const vsub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const vlen = (v) => Math.hypot(v.x, v.y, v.z);
const vdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const vcross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

// 점 b에서 잰 각도(도)
export function angleAt(a, b, c) {
  const v1 = vsub(a, b), v2 = vsub(c, b);
  const d = vlen(v1) * vlen(v2) || 1e-9;
  return Math.acos(clamp(vdot(v1, v2) / d, -1, 1)) * 180 / Math.PI;
}

function dirOf(mcp, tip, state, palmLen) {
  if (state < 0.4) return null;
  const v = vsub(tip, mcp);
  const L2 = Math.hypot(v.x, v.y);
  if (L2 / palmLen < 0.72) return 'F';          // 손끝이 카메라를 향해 짧게 보임
  if (L2 < 1e-6) return null;
  const ux = v.x / L2, uy = v.y / L2;           // 화면 기준: y는 아래로 증가
  if (uy < -0.55) return 'U';
  if (uy > 0.55) return 'D';
  if (Math.abs(ux) > 0.5) return 'S';
  return Math.abs(uy) >= Math.abs(ux) ? (uy < 0 ? 'U' : 'D') : 'S';
}

// ---------------------------------------------------------------------------
// 21개 관절 → 특징(features)
//   opts.aspect: 영상 가로/세로 (x·z는 aspect를 곱해 y와 같은 단위로)
//   opts.curlT/extT: 손가락별 굽힘/펴짐 임계값 (캘리브레이션)
// ---------------------------------------------------------------------------
export function computeFeatures(lm, opts = {}) {
  if (!lm || lm.length < 21) return null;
  const aspect = opts.aspect || 1;
  const P = lm.map((p) => ({ x: p.x * aspect, y: p.y, z: (p.z || 0) * aspect }));
  const palmLen = vlen(vsub(P[9], P[0])) || 1e-6;
  const extT = { ...DEFAULT_EXT_T, ...(opts.extT || {}) };
  const curlT = { ...DEFAULT_CURL_T, ...(opts.curlT || {}) };

  const ratios = {}, angles = {}, state = {}, dirs = {}, dirLen = {};
  for (const f of ['index', 'middle', 'ring', 'pinky']) {
    const [mcp, pip, dip, tip] = LANDMARK[f];
    const seg = vlen(vsub(P[pip], P[mcp])) + vlen(vsub(P[dip], P[pip])) + vlen(vsub(P[tip], P[dip])) || 1e-6;
    const r = vlen(vsub(P[tip], P[mcp])) / seg;
    ratios[f] = r;
    angles[f] = angleAt(P[mcp], P[pip], P[tip]);
    state[f] = clamp((r - curlT[f]) / (extT[f] - curlT[f]));
    dirs[f] = dirOf(P[mcp], P[tip], state[f], palmLen);
    const v = vsub(P[tip], P[mcp]);
    dirLen[f] = Math.hypot(v.x, v.y) / palmLen;
  }
  // 엄지: 벌어짐(검지 MCP에서 엄지 끝까지) × 곧음
  const tStraight = vlen(vsub(P[4], P[2])) / ((vlen(vsub(P[3], P[2])) + vlen(vsub(P[4], P[3]))) || 1e-6);
  const tSpread = vlen(vsub(P[4], P[5])) / palmLen;
  state.thumb = clamp(clamp((tSpread - 0.55) / 0.45) * clamp((tStraight - 0.55) / 0.33));
  angles.thumb = angleAt(P[2], P[3], P[4]);
  ratios.thumb = tSpread;
  dirs.thumb = dirOf(P[2], P[4], state.thumb, palmLen);
  dirLen.thumb = Math.hypot(P[4].x - P[2].x, P[4].y - P[2].y) / palmLen;

  // 손바닥 방향: (검지 MCP − 손목) × (새끼 MCP − 손목) 법선을 엄지 CMC 쪽(손바닥 쪽)으로 맞춤
  const n = vcross(vsub(P[5], P[0]), vsub(P[17], P[0]));
  const side = vdot(n, vsub(P[1], P[0])) >= 0 ? 1 : -1;
  const pz = n.z * side;                         // 음수 = 카메라 쪽
  const palm = pz < 0 ? 'front' : 'back';
  const palmStrength = Math.abs(n.z) / (vlen(n) || 1);

  // 손가락 사이 벌어짐: 끝 사이 거리 / 손가락 뿌리(MCP) 사이 거리 (1 = 붙음, >1.3 = 벌림)
  const pair = (a, b) => vlen(vsub(P[LANDMARK[a][3]], P[LANDMARK[b][3]])) / (vlen(vsub(P[LANDMARK[a][0]], P[LANDMARK[b][0]])) || 1e-6);
  const active = (f) => state[f] > 0.3;
  const gap = {
    im: active('index') && active('middle') ? pair('index', 'middle') : null,
    mr: active('middle') && active('ring') ? pair('middle', 'ring') : null,
    rp: active('ring') && active('pinky') ? pair('ring', 'pinky') : null,
  };
  const gv = [gap.im, gap.mr, gap.rp].filter((v) => v != null);
  gap.avg = gv.length ? gv.reduce((a, b) => a + b, 0) / gv.length : null;

  const ringDist = vlen(vsub(P[4], P[8])) / palmLen;

  return { state, dirs, dirLen, palm, palmStrength, pz, ratios, angles, ringDist, gap, thumb: { spread: tSpread, straight: tStraight }, palmLen };
}

// ---------------------------------------------------------------------------
// 채점: 지문자 정의(템플릿)와 특징 비교 → 0~1 점수
// ---------------------------------------------------------------------------
export function specialScore(name, f) {
  const g = f.gap || {};
  if (name === 'ring') return f.ringDist == null ? 0 : clamp((0.55 - f.ringDist) / 0.30);
  if (name === 'tightAll') return g.avg == null ? 0 : clamp((1.30 - g.avg) / 0.35);
  if (name === 'tightMR') return g.mr == null ? 0 : clamp((1.30 - g.mr) / 0.35);
  if (name === 'spread' || name === 'spread4') return g.avg == null ? 0 : clamp((g.avg - 1.15) / 0.30);
  return 0;
}

export function scoreLetter(ch, f) {
  const def = LETTERS[ch];
  if (!def || !f) return 0;
  let total = 0, got = 0;
  for (const k of FINGERS) {
    const tgt = def.tpl[k] ?? 0;
    const obs = f.state[k] ?? 0;
    const w = k === 'thumb' ? 0.9 : 1.0;
    total += w;
    const d = Math.abs(obs - tgt);
    got += w * Math.max(0, 1 - Math.max(0, d - 0.2) / 0.55);
  }
  if (def.dir) {
    total += 1.6;
    if (f.dirs && f.dirs[def.dirFinger || 'index'] === def.dir) got += 1.6;
  }
  if (def.palm) {
    total += 1.0;
    if (f.palm === def.palm) got += 1.0;
  }
  if (def.special) {
    total += 1.5;
    got += 1.5 * specialScore(def.special, f);
  }
  return total ? got / total : 0;
}

export function classify(f, confT = 0.8) {
  if (!f) return null;
  const cands = CORE_LETTERS.map((ch) => ({ ch, score: r3(scoreLetter(ch, f)) })).sort((a, b) => b.score - a.score);
  const top = cands[0];
  const second = cands[1];
  const ok = !!top && top.score >= confT;
  return {
    core: top ? top.ch : null,
    score: top ? top.score : 0,
    ok,
    margin: top ? r3(top.score - (second ? second.score : 0)) : 0,
    cands,
    ambig: top ? [top.ch, ...(LETTERS[top.ch].alias || [])] : [],
  };
}

// 합성 특징(카메라 없이 규칙 자가검증·시뮬레이션용)
export function synthFeatures(ch) {
  const def = LETTERS[ch];
  if (!def) return null;
  const st = { thumb: def.tpl.thumb ?? 0, index: def.tpl.index ?? 0, middle: def.tpl.middle ?? 0, ring: def.tpl.ring ?? 0, pinky: def.tpl.pinky ?? 0 };
  const dirs = { thumb: null, index: null, middle: null, ring: null, pinky: null };
  if (def.dir) {
    const k = def.dirFinger || 'index';
    dirs[k] = def.dir;
    if (def.dir === 'U' && k === 'index' && st.middle === 1) dirs.middle = 'U';
    if (def.dir === 'D' && k === 'index' && st.middle === 1) dirs.middle = 'D';
    if (def.dir === 'F') { if (st.middle === 1) dirs.middle = 'F'; }
  }
  const gap = { im: null, mr: null, rp: null, avg: null };
  const sp = def.special;
  if (sp === 'tightAll' || sp === 'tightMR') { gap.im = 0.9; gap.mr = 0.9; gap.rp = 0.9; gap.avg = 0.9; }
  else if (sp === 'spread' || sp === 'spread4') { gap.im = 1.6; gap.mr = 1.6; gap.rp = 1.6; gap.avg = 1.6; }
  else if (st.middle > 0.3) { gap.im = 1.0; gap.avg = 1.0; if (st.ring > 0.3) { gap.mr = 1.0; } if (st.pinky > 0.3) { gap.rp = 1.0; } }
  return {
    state: st, dirs, palm: def.palm || 'front', ringDist: sp === 'ring' ? 0.12 : 0.9, gap, synth: true,
    ratios: { thumb: st.thumb, index: st.index, middle: st.middle, ring: st.ring, pinky: st.pinky },
    angles: {}, thumb: { spread: 0, straight: 1 }, palmStrength: 1, pz: -1,
  };
}

// 31자 합성 자가검증: 모든 글자의 규칙이 자기 자신을 최고점으로 찾는지
export function selfTest(confT = 0.8) {
  const rows = [];
  let pass = 0;
  for (const ch of ALL_LETTERS) {
    const f = synthFeatures(ch);
    const c = classify(f, confT);
    const want = coreOf(ch);
    const ok = !!c && c.core === want && c.score >= confT;
    if (ok) pass++;
    rows.push({ ch, want, got: c ? c.core : null, score: c ? c.score : 0, margin: c ? c.margin : 0, ok });
  }
  return { pass, total: ALL_LETTERS.length, rows };
}

// ---------------------------------------------------------------------------
// 한글 문장 → 지문자 토큰 열
//   쌍자음은 두 번(ㄱㄱ), 겹받침은 풀어서, ㅘ·ㅙ·ㅝ·ㅞ는 두 모음으로 나눠요.
//   ㅐ·ㅔ·ㅚ·ㅟ·ㅢ·ㅒ·ㅖ 는 한 손 모양(확장 모음)으로 처리해요.
// ---------------------------------------------------------------------------
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const COMPLEX_J = { 'ㄳ': ['ㄱ', 'ㅅ'], 'ㄵ': ['ㄴ', 'ㅈ'], 'ㄶ': ['ㄴ', 'ㅎ'], 'ㄺ': ['ㄹ', 'ㄱ'], 'ㄻ': ['ㄹ', 'ㅁ'], 'ㄼ': ['ㄹ', 'ㅂ'], 'ㄽ': ['ㄹ', 'ㅅ'], 'ㄾ': ['ㄹ', 'ㅌ'], 'ㄿ': ['ㄹ', 'ㅍ'], 'ㅀ': ['ㄹ', 'ㅎ'], 'ㅄ': ['ㅂ', 'ㅅ'] };
const DOUBLE_C = { 'ㄲ': 'ㄱ', 'ㄸ': 'ㄷ', 'ㅃ': 'ㅂ', 'ㅆ': 'ㅅ', 'ㅉ': 'ㅈ' };
const SPLIT_V = { 'ㅘ': ['ㅗ', 'ㅏ'], 'ㅙ': ['ㅗ', 'ㅐ'], 'ㅝ': ['ㅜ', 'ㅓ'], 'ㅞ': ['ㅜ', 'ㅔ'] };

export function decomposeText(text) {
  const chars = [...text];
  const tokens = [];
  chars.forEach((ch, ci) => {
    if (ch === ' ' || ch === '\n' || ch === '\t') return;
    const code = ch.codePointAt(0) - 0xAC00;
    if (code < 0 || code > 11171) return; // 한글 음절이 아닌 글자는 건너뜀
    const cho = CHO[Math.floor(code / 588)];
    const jung = JUNG[Math.floor((code % 588) / 28)];
    const jong = JONG[code % 28];
    const push = (j) => {
      if (DOUBLE_C[j]) { tokens.push({ j: DOUBLE_C[j], charIdx: ci, via: j }); tokens.push({ j: DOUBLE_C[j], charIdx: ci, via: j }); return; }
      if (SPLIT_V[j]) { const [a, b] = SPLIT_V[j]; tokens.push({ j: a, charIdx: ci, via: j }); tokens.push({ j: b, charIdx: ci, via: j }); return; }
      tokens.push({ j, charIdx: ci, via: null });
    };
    push(cho);
    push(jung);
    if (jong) {
      if (COMPLEX_J[jong]) COMPLEX_J[jong].forEach((x) => tokens.push({ j: x, charIdx: ci, via: jong }));
      else tokens.push({ j: jong, charIdx: ci, via: null });
    }
  });
  return { chars, tokens };
}

export const SETS = {
  anthem: {
    title: '애국가 1절',
    text: '동해물과 백두산이 마르고 닳도록\n하느님이 보우하사 우리나라 만세\n무궁화 삼천리 화려강산\n대한사람 대한으로 길이 보전하세',
  },
  words: [
    { name: '안녕하세요', text: '안녕하세요' },
    { name: '사랑', text: '사랑' },
    { name: '정호', text: '정호' },
    { name: '감사', text: '감사' },
    { name: '가족', text: '가족' },
    { name: '친구', text: '친구' },
    { name: '축구', text: '축구' },
    { name: '대한민국', text: '대한민국' },
  ],
};

export function kindLabel(def) {
  if (!def) return '';
  return def.group === 'c' ? '자음' : def.group === 'x' ? '확장 모음' : '모음';
}
