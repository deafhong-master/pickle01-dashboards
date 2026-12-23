// 🤟 한글 지문자 카메라 연습기 v1 — app.js
// MediaPipe HandLandmarker(CDN)로 손 21개 관절을 추적 → rules.mjs의 규칙 엔진으로 지문자 인식 → 타자 연습 UI
import {
  LETTERS, ALL_LETTERS, FINGERS, FINGER_KO, DIR_KO, PALM_KO,
  computeFeatures, classify, selfTest, decomposeText, SETS, coreOf,
  DEFAULT_CURL_T, DEFAULT_EXT_T, kindLabel, synthFeatures,
} from './rules.mjs';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (sec) => { sec = Math.max(0, Math.floor(sec)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };

const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// ---------------------------------------------------------------------------
// 저장소 (설정·캘리브레이션·익힌 글자)
// ---------------------------------------------------------------------------
const LS = { settings: 'ksl.v1.settings', calib: 'ksl.v1.calib', mastered: 'ksl.v1.mastered' };
function lsGet(k, fb) { try { const v = localStorage.getItem(k); return v == null ? fb : JSON.parse(v); } catch (e) { return fb; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

const settings = Object.assign({ holdMs: 600, confT: 0.80, mirror: true, vibrate: true }, lsGet(LS.settings, {}));
let calib = lsGet(LS.calib, null); // { open:{index,...}, fist:{index,...} } | null
let mastered = new Set(lsGet(LS.mastered, []));
let TH = thresholds(calib);

function thresholds(c) {
  const extT = { ...DEFAULT_EXT_T }, curlT = { ...DEFAULT_CURL_T };
  if (c && c.open && c.fist) {
    for (const k of ['index', 'middle', 'ring', 'pinky']) {
      const lo = Math.min(c.fist[k], c.open[k]), hi = Math.max(c.fist[k], c.open[k]);
      const span = Math.max(0.08, hi - lo);
      curlT[k] = Math.round((lo + span * 0.45) * 1000) / 1000;
      extT[k] = Math.round((lo + span * 0.78) * 1000) / 1000;
    }
  }
  return { extT, curlT };
}
function saveSettings() { lsSet(LS.settings, settings); }

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
const video = $('#video');
const overlay = $('#overlay');
const camOff = $('#camOff'), camBadge = $('#camBadge'), camToast = $('#camToast');
const holdBar = $('#holdBar'), holdFill = $('#holdFill'), videoWrap = $('#videoWrap');
const tabsEl = $('#tabs');
const panels = $$('.panel');

// 상태
const S = {
  tab: 'anthem', hold: null, lock: null,
  lastFeat: null, lastCls: null, lastLm: null, hasHand: false, lastHandAt: 0, handed: '',
  freeLetter: 'ㄱ', liveAt: 0, testAt: 0, toastTimer: 0,
};

// ===========================================================================
// 1) 힌트 카드 (SVG 손그림 + 설명)
// ===========================================================================
function levelOf(v) { return v >= 0.75 ? 1 : v >= 0.3 ? 0.5 : 0; }
function handSVG(def) {
  const t = def.tpl;
  const col = (lv) => (lv === 1 ? 'var(--accent)' : lv === 0.5 ? 'var(--amber)' : 'var(--chip)');
  const edge = 'rgba(0,0,0,.28)';
  const xs = { index: 37, middle: 51, ring: 65, pinky: 79 };
  let s = `<svg viewBox="0 0 140 140" class="hsvg" role="img" aria-label="손 모양 그림: ${escapeHtml(def.desc)}">`;
  // 손바닥
  s += `<rect x="33" y="62" width="60" height="54" rx="15" fill="${def.palm === 'back' ? 'var(--bg2)' : 'var(--accent-soft)'}" stroke="var(--line)" stroke-width="2" ${def.palm === 'back' ? 'stroke-dasharray="5 4"' : ''}/>`;
  // 손가락 4개
  for (const [k, x] of Object.entries(xs)) {
    const lv = levelOf(t[k] ?? 0);
    const h = lv === 1 ? 46 : lv === 0.5 ? 26 : 12;
    const y = 64 - h;
    s += `<rect x="${x}" y="${y}" width="11" height="${h + 8}" rx="5.5" fill="${col(lv)}" stroke="${edge}" stroke-width="1"/>`;
    if (lv === 0.5) s += `<line x1="${x + 1}" y1="${y + 11}" x2="${x + 10}" y2="${y + 11}" stroke="var(--card)" stroke-width="2.2"/>`;
  }
  // 엄지 (왼쪽)
  const tl = levelOf(t.thumb ?? 0);
  if (tl === 1) s += `<rect x="4" y="70" width="38" height="12" rx="6" fill="${col(1)}" stroke="${edge}" stroke-width="1" transform="rotate(-38 38 76)"/>`;
  else if (tl === 0.5) s += `<rect x="12" y="76" width="30" height="12" rx="6" fill="${col(0.5)}" stroke="${edge}" stroke-width="1" transform="rotate(-12 38 82)"/>`;
  else s += `<rect x="24" y="84" width="22" height="12" rx="6" fill="${col(0)}" stroke="${edge}" stroke-width="1"/>`;
  // ㅇ: 엄지·검지 끝을 맞댄 동그라미 표시
  if (def.special === 'ring') s += `<circle cx="32" cy="84" r="11" fill="none" stroke="var(--amber)" stroke-width="5" opacity=".9"/><text x="110" y="92" font-size="11" fill="var(--muted)">원</text>`;
  // 방향 화살표
  if (def.dir === 'U') s += `<text x="116" y="34" font-size="24" font-weight="800" fill="var(--accent)" text-anchor="middle">↑</text>`;
  else if (def.dir === 'D') s += `<text x="116" y="126" font-size="24" font-weight="800" fill="var(--accent)" text-anchor="middle">↓</text>`;
  else if (def.dir === 'S') s += `<text x="122" y="50" font-size="22" font-weight="800" fill="var(--accent)" text-anchor="middle">↔</text>`;
  else if (def.dir === 'F') s += `<text x="118" y="40" font-size="19" font-weight="800" fill="var(--accent)" text-anchor="middle">👁</text>`;
  s += '</svg>';
  return s;
}

function hintHTML(letter) {
  const def = LETTERS[letter];
  if (!def) return '';
  const lines = [];
  if (def.dir) lines.push(`<span class="hl"><b>손끝 방향</b> ${DIR_KO[def.dir]}</span>`);
  if (def.palm) lines.push(`<span class="hl"><b>손바닥</b> ${PALM_KO[def.palm]}</span>`);
  const al = new Set(def.alias || []);
  for (const k of ALL_LETTERS) { if (LETTERS[k].core === letter && k !== letter) al.add(k); }
  if (al.size) lines.push(`<span class="hl"><b>같은 모양</b> ${[...al].join(', ')} (문맥으로 구분)</span>`);
  const fchips = FINGERS.map((k) => {
    const v = def.tpl[k] ?? 0;
    const lv = levelOf(v);
    const lbl = lv === 1 ? '펴짐' : lv === 0.5 ? '반쯤' : '굽힘';
    return `<span class="fchip ${lv === 1 ? 'ext' : lv === 0.5 ? 'half' : ''}">${FINGER_KO[k]} <b>${lbl}</b></span>`;
  }).join('');
  return `<div class="hint-card">
    <div class="hint-svg">${handSVG(def)}</div>
    <div class="hint-body">
      <p class="hint-desc"><span class="hint-ch">${letter}</span> ${escapeHtml(def.desc)}</p>
      ${def.tip ? `<p class="hint-tip">💡 ${escapeHtml(def.tip)}</p>` : ''}
      <div class="hint-lines">${lines.join('')}</div>
      <div class="hint-fingers">${fchips}</div>
    </div>
  </div>`;
}

// ===========================================================================
// 2) 피드백: 색·배지·진동·토스트 (소리 없음)
// ===========================================================================
function vibrate(pattern) { if (settings.vibrate && navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) { } } }
function flash(kind) {
  videoWrap.classList.remove('f-good', 'f-bad');
  void videoWrap.offsetWidth;
  videoWrap.classList.add(kind === 'good' ? 'f-good' : 'f-bad');
  setTimeout(() => videoWrap.classList.remove('f-good', 'f-bad'), 700);
}
function toast(text, kind = '', ms = 1500) {
  camToast.textContent = text;
  camToast.className = `toast show ${kind}`;
  clearTimeout(S.toastTimer);
  S.toastTimer = setTimeout(() => { camToast.className = 'toast'; }, ms);
}
function setHoldUI(prog, kind) {
  holdFill.style.width = `${Math.round(clamp(prog) * 100)}%`;
  holdBar.className = 'hold-bar' + (kind === 'bad' ? ' bad' : '');
}

// ===========================================================================
// 3) 타자 연습 (애국가·기초 단어)
// ===========================================================================
const T = { mode: 'anthem', setIdx: 0, custom: null, text: '', chars: [], tokens: [], idx: 0, correct: 0, errors: 0, started: false, done: false, startTs: 0, endTs: 0, timer: 0, hintKey: '' };

function currentTypingTarget() {
  if (S.tab !== 'anthem' && S.tab !== 'words') return null;
  if (T.done) return null;
  return T.tokens[T.idx] ? T.tokens[T.idx].j : null;
}

function startTimer() { stopTimer(); T.timer = setInterval(updateTimerUI, 250); }
function stopTimer() { if (T.timer) { clearInterval(T.timer); T.timer = 0; } }

function updateTimerUI() {
  const el = T.started ? ((T.done ? T.endTs : performance.now()) - T.startTs) / 1000 : 0;
  $('#tTime').textContent = fmtTime(el);
  const jpm = el > 2 ? Math.round(T.correct / (el / 60)) : 0;
  $('#tJpm').textContent = jpm;
  const att = T.correct + T.errors;
  $('#tAcc').textContent = att ? `${Math.round((T.correct / att) * 100)}%` : '–';
}

function renderWordSets() {
  const ws = $('#wordSets');
  ws.innerHTML = SETS.words.map((w, i) => `<button type="button" class="${!T.custom && T.setIdx === i ? 'on' : ''}" data-i="${i}">${w.name}</button>`).join('');
}

function setTyping(mode, setIdx = 0, customText = null) {
  T.mode = mode === 'words' ? 'words' : 'anthem';
  T.setIdx = setIdx;
  T.custom = customText;
  T.text = customText != null ? customText : (T.mode === 'anthem' ? SETS.anthem.text : SETS.words[setIdx].text);
  const { chars, tokens } = decomposeText(T.text);
  T.chars = chars; T.tokens = tokens;
  T.idx = 0; T.correct = 0; T.errors = 0; T.started = false; T.done = false; T.startTs = 0; T.endTs = 0; T.hintKey = '';
  S.lock = null; S.hold = null;
  stopTimer();
  const wordsTab = T.mode === 'words';
  $('#wordSets').hidden = !wordsTab;
  $('#customBox').hidden = !wordsTab;
  if (wordsTab) renderWordSets();
  $('#tDone').hidden = true;
  renderTyping();
  updateTimerUI();
}

function renderTyping() {
  const tokens = T.tokens, n = tokens.length;
  const cur = T.done ? null : tokens[T.idx];
  const curCi = cur ? cur.charIdx : -1;

  $('#tText').innerHTML = T.chars.map((ch, ci) => {
    if (ch === '\n') return '<br>';
    const cls = ci < curCi ? 'ch done' : ci === curCi ? 'ch cur' : 'ch';
    return `<span class="${cls}">${ch === ' ' ? '&nbsp;' : escapeHtml(ch)}</span>`;
  }).join('');

  $('#tSeq').innerHTML = tokens.map((t, k) => {
    const cls = k < T.idx ? 'done' : k === T.idx ? 'cur' : '';
    const via = t.via ? `<sup>${escapeHtml(t.via)}</sup>` : '';
    return `<span class="tok ${cls}">${t.j}${via}</span>`;
  }).join('');
  const curEl = $('#tSeq .tok.cur');
  if (curEl && curEl.scrollIntoView) { try { curEl.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) { } }

  $('#tProg').textContent = `${T.done ? n : T.idx}/${n}`;

  $('#tDone').hidden = !T.done;
  $('#tCard').hidden = T.done;
  if (cur) {
    $('#tTarget').textContent = cur.j;
    $('#tTargetSub').textContent = cur.via ? `‘${cur.via}’의 일부 동작` : '';
    const key = cur.j + '|' + (cur.via || '');
    if (T.hintKey !== key) {
      T.hintKey = key;
      $('#tHint').innerHTML = hintHTML(cur.j) + (cur.via ? `<p class="tiny">‘${escapeHtml(cur.via)}’는 이어지는 두 동작으로 나눠 써요 (같은 동작 두 번 또는 두 모음 차례대로).</p>` : '');
    }
  }
}

function onCorrect(core) {
  if (T.done) return;
  if (!T.started) { T.started = true; T.startTs = performance.now(); startTimer(); }
  T.correct++;
  T.idx++;
  S.lock = core; S.hold = null;
  setHoldUI(0, null);
  flash('good'); vibrate(35); toast(`✓ ${core}`, 'good', 700);
  if (T.idx >= T.tokens.length) finishTyping();
  else { renderTyping(); updateTimerUI(); }
}

function onWrong(recCore) {
  if (T.done) return;
  T.errors++;
  S.lock = recCore; S.hold = null;
  setHoldUI(0, null);
  flash('bad'); vibrate([55, 30, 55]);
  const want = currentTypingTarget();
  toast(`✗ ‘${recCore}’ 인식 — 목표는 ‘${want ? coreOf(want) : '–'}’`, 'bad', 1500);
  updateTimerUI();
}

function finishTyping() {
  T.done = true; T.endTs = performance.now(); stopTimer();
  const el = (T.endTs - T.startTs) / 1000;
  const jpm = el > 0 ? Math.round(T.correct / (el / 60)) : 0;
  const att = T.correct + T.errors;
  const acc = att ? Math.round((T.correct / att) * 100) : 100;
  $('#tDone').innerHTML = `<div class="done-big">🎉 완성!</div>
    <div class="done-grid"><span>시간 <b>${fmtTime(el)}</b></span><span>자모 <b>${T.correct}</b>개</span><span>분당 <b>${jpm}</b>자모</span><span>정확도 <b>${acc}%</b></span></div>
    <div class="done-btns"><button type="button" class="btn primary" id="btnAgain">↺ 다시 하기</button><span class="tiny">다른 단어·문장은 위에서 골라요.</span></div>`;
  $('#btnAgain').onclick = () => setTyping(T.mode, T.setIdx, T.custom);
  renderTyping();
  updateTimerUI();
  flash('good'); vibrate([40, 60, 40]);
  toast('🎉 완성!', 'good', 1800);
}

function skipTyping() {
  if (T.done) return;
  if (T.idx < T.tokens.length - 1) { T.idx++; S.lock = null; S.hold = null; renderTyping(); }
}

// ===========================================================================
// 4) 자유 연습
// ===========================================================================
function renderFreeGrids() {
  const map = { c: '#freeC', v: '#freeV', x: '#freeX' };
  for (const [g, sel] of Object.entries(map)) {
    $(sel).innerHTML = ALL_LETTERS.filter((ch) => LETTERS[ch].group === g).map((ch) => {
      const mk = mastered.has(ch) ? '<i class="mk">✓</i>' : '';
      return `<button type="button" class="lbtn ${S.freeLetter === ch ? 'on' : ''}" data-letter="${ch}" aria-pressed="${S.freeLetter === ch}">${ch}${mk}</button>`;
    }).join('');
  }
}
function renderFreeAll() {
  renderFreeGrids();
  $('#freeDetail').innerHTML = hintHTML(S.freeLetter);
  $('#freeCount').textContent = `익힌 글자 ${mastered.size} / ${ALL_LETTERS.length} — 카메라로 같은 손 모양을 ${(settings.holdMs / 1000).toFixed(1)}초 유지하면 ✓ 로 저장돼요.`;
  updateFreeStatus();
}
function updateFreeStatus() {
  const el = $('#freeStatus');
  if (!el) return;
  let txt = `목표: ${S.freeLetter}`;
  if (camOn && S.hasHand && S.lastCls) {
    const c = S.lastCls;
    const match = c.ok && c.core === coreOf(S.freeLetter);
    txt = `지금 인식: ${c.core} ${c.ok ? `(신뢰도 ${Math.round(c.score * 100)}%)` : '(낮음)'} ${match ? '✓ 일치!' : `→ 목표 ${S.freeLetter}`}`;
  } else if (!camOn) {
    txt += ' — 카메라를 켜거나 아래 모의 인식 버튼을 눌러 보세요.';
  }
  el.textContent = txt;
}
function freeSuccess(letter) {
  const first = !mastered.has(letter);
  mastered.add(letter);
  lsSet(LS.mastered, [...mastered]);
  flash('good'); vibrate(35);
  toast(first ? `✓ ${letter} 익힘!` : `✓ ${letter} 일치!`, 'good', 900);
  renderFreeAll();
}

// ===========================================================================
// 5) 시뮬레이션 입력 (카메라 없이 테스트)
// ===========================================================================
function simulateInput(letter) {
  if (S.tab === 'free') {
    if (coreOf(letter) === coreOf(S.freeLetter)) freeSuccess(S.freeLetter);
    else toast(`모의: ‘${letter}’ — 선택한 글자는 ‘${S.freeLetter}’`, 'bad', 1200);
    return;
  }
  const target = currentTypingTarget();
  if (!target) return;
  if (coreOf(letter) === coreOf(target)) onCorrect(coreOf(target));
  else onWrong(coreOf(letter));
}
function buildSimGrid() {
  $('#tSimGrid').innerHTML = ALL_LETTERS.map((ch) => `<button type="button" class="lbtn" data-sim="${ch}" aria-label="모의 입력 ${ch}">${ch}</button>`).join('');
  $('#tSimGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sim]');
    if (b) simulateInput(b.dataset.sim);
  });
}

// ===========================================================================
// 6) 테스트 패널
// ===========================================================================
function stateLabel(s) { return s >= 0.7 ? '펴짐' : s >= 0.3 ? '반쯤' : '굽힘'; }
function stateBar(s) { return `<span class="sbar"><i style="width:${Math.round(clamp(s) * 100)}%"></i></span>${stateLabel(s)}`; }

function renderTestPanel(now) {
  if (now - S.testAt < 140) return;
  S.testAt = now;
  const f = S.lastFeat, cls = S.lastCls;
  const box = $('#testMetrics');
  if (!f) {
    box.innerHTML = `<p class="tiny">손이 화면에 보이지 않아요.${camOn ? ' 손을 카메라 앞에 보여 주세요.' : ' (카메라를 켜 주세요)'}</p>`;
    $('#testCands').innerHTML = '';
    return;
  }
  let html = '<table class="ttab"><thead><tr><th>손가락</th><th>펴짐 비율</th><th>관절 각도</th><th>상태</th></tr></thead><tbody>';
  for (const k of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
    const r = f.ratios[k], a = f.angles[k], s = f.state[k];
    const rTxt = k === 'thumb' ? `벌어짐 ${r.toFixed(2)}` : r.toFixed(2);
    html += `<tr><th>${FINGER_KO[k]}</th><td>${rTxt}</td><td>${a.toFixed(0)}°</td><td>${stateBar(s)}</td></tr>`;
  }
  html += '</tbody></table>';
  html += `<div class="tkv">
    <span>검지 방향 <b>${f.dirs.index ? DIR_KO[f.dirs.index] : '–'}</b> (길이 ${f.dirLen.index.toFixed(2)})</span>
    <span>중지 방향 <b>${f.dirs.middle ? DIR_KO[f.dirs.middle] : '–'}</b></span>
    <span>새끼 방향 <b>${f.dirs.pinky ? DIR_KO[f.dirs.pinky] : '–'}</b></span>
    <span>엄지 방향 <b>${f.dirs.thumb ? DIR_KO[f.dirs.thumb] : '–'}</b></span>
    <span>손바닥 <b>${f.palm === 'front' ? '카메라 쪽' : '손등 쪽'}</b> (${Math.round(f.palmStrength * 100)}%)</span>
    <span>엄지–검지 끝 거리 <b>${f.ringDist.toFixed(2)}</b></span>
    <span>손가락 벌어짐 <b>${f.gap.avg == null ? '–' : f.gap.avg.toFixed(2)}</b></span>
    <span>FPS <b>${Math.round(fps)}</b></span>
  </div>`;
  box.innerHTML = html;
  if (cls) {
    $('#testCands').innerHTML = cls.cands.slice(0, 5).map((c) => (
      `<div class="crow ${c.ch === cls.core ? 'top' : ''}"><span class="cch">${c.ch}</span><div class="cbar"><i style="width:${Math.round(c.score * 100)}%"></i></div><span class="csc">${Math.round(c.score * 100)}%</span></div>`
    )).join('') + `<div class="tiny">기준 ${Math.round(settings.confT * 100)}% 이상이면 인식 · 현재 ${cls.ok ? '✅ 인식됨' : '⏸ 낮음'} · 1·2위 차이 ${Math.round(cls.margin * 100)}%p</div>`;
  }
}

function renderSelfTest() {
  const r = selfTest(0.8);
  const fails = r.rows.filter((x) => !x.ok);
  const min = r.rows.reduce((a, b) => (b.score < a.score ? b : a), r.rows[0]);
  let html = `<span class="${fails.length ? 'ng' : 'ok'}">${r.pass}/${r.total} 통과</span> — 합성(이상적) 손가락 상태로 각 글자가 자기 자신으로 인식되는지 · 31자(ㅠ는 ㅅ과 같은 모양) · 최저 점수 ${Math.round(min.score * 100)}%(${min.ch})`;
  if (fails.length) html += '<br>' + fails.map((x) => `<span class="ng">✗ ${x.ch}</span> → ${x.got} (${Math.round(x.score * 100)}%)`).join(', ');
  $('#selfTestOut').innerHTML = html;
}

// ===========================================================================
// 7) 카메라 + MediaPipe HandLandmarker
// ===========================================================================
let landmarker = null, stream = null, camOn = false, rafId = 0, lastVideoTime = -1, fps = 0, fpsCount = 0, fpsT0 = 0;
let calibState = null;

function setStatus(t) { $('#camStatus').textContent = t; }
function stopStream() {
  if (stream) { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) { } }
  stream = null;
}

async function ensureLandmarker() {
  if (landmarker) return landmarker;
  let mod, fileset;
  try {
    mod = await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`);
    fileset = await mod.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
  } catch (e) {
    throw Object.assign(new Error('MediaPipe 라이브러리를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'), { name: 'ModelError' });
  }
  const mk = (delegate) => mod.HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MP_MODEL, delegate },
    runningMode: 'VIDEO', numHands: 1,
    minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4,
  });
  try { landmarker = await mk('GPU'); }
  catch (e) { try { landmarker = await mk('CPU'); } catch (e2) { throw Object.assign(new Error('MediaPipe 손 모델을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'), { name: 'ModelError' }); } }
  return landmarker;
}

function camErrorText(err) {
  const n = err && err.name;
  if (n === 'ModelError') return err.message;
  if (n === 'NotAllowedError' || n === 'PermissionDeniedError' || n === 'SecurityError') return '카메라 권한이 거부됐어요. 주소창의 자물쇠(사이트 설정)에서 카메라를 허용한 뒤 다시 눌러 주세요.';
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return '카메라가 연결되어 있지 않아요. 휴대폰·PC 카메라를 확인해 주세요.';
  if (n === 'NotReadableError' || n === 'TrackStartError') return '다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.';
  if (n === 'NoMedia' || n === 'TypeError') return '이 환경에서는 카메라를 쓸 수 없어요. 크롬·사파리에서 HTTPS 주소로 열어 주세요.';
  return '카메라를 시작하지 못했어요: ' + (err && err.message ? err.message : n || '알 수 없음');
}

function showCamError(err) {
  camOff.hidden = false;
  camOff.classList.add('err');
  $('#camOffMsg').textContent = camErrorText(err);
  setStatus('카메라를 켜지 못했어요');
}

async function startCamera() {
  setStatus('카메라 준비 중…');
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no media'), { name: 'NoMedia' });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = stream;
    await new Promise((res, rej) => {
      if (video.readyState >= 1) return res();
      video.onloadedmetadata = () => res();
      setTimeout(res, 2500);
    });
    try { await video.play(); } catch (e) { }
    camOn = true;
    camOff.hidden = true;
    camOff.classList.remove('err');
    camBadge.hidden = false;
    videoWrap.classList.add('on');
    $('#btnCam').textContent = '⏹ 카메라 끄기';
    $('#btnCamStart').textContent = '⏹ 카메라 끄기';
    setStatus('MediaPipe 모델 불러오는 중…');
    await ensureLandmarker();
    setStatus('카메라 켜짐 · 손을 화면에 보여 주세요');
    lastVideoTime = -1; fpsT0 = performance.now(); fpsCount = 0;
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  } catch (err) {
    camOn = false; stopStream(); video.srcObject = null;
    videoWrap.classList.remove('on');
    $('#btnCam').textContent = '📷 카메라 켜기';
    showCamError(err);
  }
}

function stopCamera() {
  camOn = false;
  cancelAnimationFrame(rafId);
  stopStream();
  video.srcObject = null;
  videoWrap.classList.remove('on');
  camOff.hidden = false;
  camOff.classList.remove('err');
  $('#camOffMsg').textContent = '카메라를 켜면 손가락 뼈대와 인식 결과가 여기에 보여요.';
  camBadge.hidden = true;
  $('#btnCam').textContent = '📷 카메라 켜기';
  $('#btnCamStart').textContent = '📷 카메라 켜기';
  setStatus('카메라 꺼짐');
  S.hasHand = false; S.lastFeat = null; S.lastCls = null; S.lastLm = null; S.hold = null; S.lock = null;
  calibState = null;
  setHoldUI(0, null);
  renderChips(null);
  renderBadge();
  if (S.tab === 'test') renderTestPanel(performance.now() + 1000);
}

function loop() {
  if (!camOn) return;
  const now = performance.now();
  if (video.readyState >= 2 && video.videoWidth > 0 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    let res = null;
    try { res = landmarker.detectForVideo(video, now); } catch (e) { res = null; }
    processResult(res, video.videoWidth, video.videoHeight, now);
    drawOverlay(res);
    fpsCount++;
    if (now - fpsT0 >= 1000) { fps = (fpsCount * 1000) / (now - fpsT0); fpsCount = 0; fpsT0 = now; }
  }
  if (S.hasHand && now - S.lastHandAt > 450) {
    S.hasHand = false; S.lastFeat = null; S.lastCls = null; S.lastLm = null;
  }
  if (calibState && !S.hasHand && now - calibState.lastSeen > 700) {
    calibState = null;
    setCalStatus('손이 사라져서 측정을 멈췄어요. 다시 눌러 주세요.');
  }
  updateHold(currentRec(), now);
  renderLive(now);
  rafId = requestAnimationFrame(loop);
}

function processResult(res, w, h, now) {
  const lm = res && res.landmarks && res.landmarks[0];
  if (!lm || lm.length < 21) return;
  S.hasHand = true; S.lastHandAt = now; S.lastLm = lm;
  S.handed = (res.handedness && res.handedness[0] && res.handedness[0][0] && res.handedness[0][0].categoryName) || '';
  const feat = computeFeatures(lm, { aspect: w / h, extT: TH.extT, curlT: TH.curlT });
  if (!feat) return;
  S.lastFeat = feat;
  S.lastCls = classify(feat, settings.confT);
  if (calibState) captureCalib(feat, now);
}

function currentRec() {
  if (!S.hasHand || !S.lastCls) return null;
  return { core: S.lastCls.core, score: S.lastCls.score, ok: S.lastCls.ok };
}

const HAND_CONN = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
function drawOverlay(res) {
  const w = video.videoWidth || 640, h = video.videoHeight || 480;
  if (overlay.width !== w) overlay.width = w;
  if (overlay.height !== h) overlay.height = h;
  const ctx = overlay.getContext('2d');
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  if (settings.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
  try { ctx.drawImage(video, 0, 0, w, h); } catch (e) { }
  const lm = res && res.landmarks && res.landmarks[0];
  if (lm) {
    ctx.lineWidth = Math.max(2, w / 230);
    ctx.strokeStyle = 'rgba(95, 220, 175, .95)';
    ctx.beginPath();
    for (const [a, b] of HAND_CONN) { ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h); }
    ctx.stroke();
    ctx.lineWidth = Math.max(1, w / 400);
    ctx.strokeStyle = 'rgba(8, 40, 32, .9)';
    ctx.fillStyle = '#ffffff';
    ctx.fillStyle = '#F6FFFA';
    for (let i = 0; i < lm.length; i++) {
      const r = Math.max(3, w / 150) * (i === 0 ? 1.25 : 1);
      ctx.beginPath(); ctx.arc(lm[i].x * w, lm[i].y * h, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();
}

// ===========================================================================
// 8) 실시간 UI (칩·배지·유지 막대·인식 줄)
// ===========================================================================
function renderChips(feat) {
  const el = $('#fingerChips');
  if (!feat) {
    el.innerHTML = FINGERS.map((k) => `<span class="chip off">${FINGER_KO[k]} <b>–</b></span>`).join('');
    return;
  }
  el.innerHTML = FINGERS.map((k) => {
    const v = feat.state[k];
    const cls = v >= 0.7 ? 'ext' : v >= 0.3 ? 'half' : 'curl';
    const lbl = cls === 'ext' ? '펴짐' : cls === 'half' ? '반쯤' : '굽힘';
    return `<span class="chip ${cls}">${FINGER_KO[k]} <b>${lbl}</b></span>`;
  }).join('');
}

function renderBadge() {
  const letterEl = $('#recLetter'), confEl = $('#recConf'), noteEl = $('#recNote');
  if (!camOn) {
    camBadge.hidden = true;
    letterEl.textContent = '—'; confEl.textContent = '신뢰도 –'; noteEl.textContent = '';
    return;
  }
  camBadge.hidden = false;
  if (!S.hasHand || !S.lastCls) {
    camBadge.className = 'cam-badge low';
    camBadge.innerHTML = '<span class="cb-letter">—</span><span class="cb-sub">손이 안 보여요 · 손바닥을 펴 보여 주세요</span>';
    letterEl.textContent = '—'; confEl.textContent = '신뢰도 –'; noteEl.textContent = '';
    return;
  }
  const c = S.lastCls;
  const alias = LETTERS[c.core] && LETTERS[c.core].alias;
  const alTxt = alias && alias.length ? ` · ${alias[0]} 동일` : '';
  camBadge.className = 'cam-badge ' + (c.ok ? 'ok' : 'low');
  camBadge.innerHTML = `<span class="cb-letter">${c.core}</span><span class="cb-sub">${c.ok ? `신뢰도 ${Math.round(c.score * 100)}%` : `낮음 ${Math.round(c.score * 100)}%`}${alTxt}</span>`;
  letterEl.textContent = c.core;
  confEl.textContent = `신뢰도 ${Math.round(c.score * 100)}%`;
  noteEl.textContent = c.ok ? (alTxt ? `${alias[0]}와 같은 모양` : '') : `기준 ${Math.round(settings.confT * 100)}% 미만`;
}

function renderLive(now) {
  if (now - S.liveAt < 90) return;
  S.liveAt = now;
  renderChips(camOn && S.hasHand ? S.lastFeat : null);
  renderBadge();
  if (S.tab === 'test' && camOn) renderTestPanel(now);
  if (S.tab === 'free' && camOn) updateFreeStatus();
}

// ===========================================================================
// 9) 홀드(유지) 로직 → 확정
// ===========================================================================
function updateHold(rec, now) {
  if (S.tab === 'test') { setHoldUI(0, null); return; }
  let target = null, isFree = false;
  if (S.tab === 'free') { target = S.freeLetter; isFree = true; }
  else target = currentTypingTarget();

  if (!target || !rec || !rec.ok) {
    if (S.lock && (!rec || rec.core !== S.lock)) S.lock = null;
    if (S.hold) S.hold = null;
    setHoldUI(0, null);
    return;
  }
  if (S.lock && rec.core === S.lock) { setHoldUI(0, null); return; }
  S.lock = null;
  const good = rec.core === coreOf(target);
  if (isFree && !good) { S.hold = null; setHoldUI(0, null); return; }
  if (!S.hold || S.hold.good !== good || S.hold.core !== rec.core) S.hold = { good, core: rec.core, startT: now };
  const prog = Math.min(1, (now - S.hold.startT) / settings.holdMs);
  setHoldUI(prog, good ? 'good' : 'bad');
  if (prog >= 1) {
    const core = rec.core;
    S.hold = null; setHoldUI(0, null);
    if (isFree) { freeSuccess(target); S.lock = core; }
    else if (good) onCorrect(core);
    else onWrong(core);
  }
}

// ===========================================================================
// 10) 캘리브레이션
// ===========================================================================
function setCalStatus(t) { $('#calStatus').textContent = t; }
function calibSummary() {
  if (calib && calib.open && calib.fist) {
    const t = TH;
    return `캘리브레이션 적용 중 — 검지 임계값 ${t.curlT.index}~${t.extT.index} · 손 펴짐 ${calib.open.index} / 주먹 ${calib.fist.index}`;
  }
  if (calib && (calib.open || calib.fist)) return `${calib.open ? '✋ 손 펴기' : ''}${calib.open && calib.fist ? '·' : ''}${calib.fist ? '✊ 주먹' : ''} 저장됨 — 나머지 하나도 측정해 주세요.`;
  return `기본 임계값 사용 중 (굽힘 ${DEFAULT_CURL_T.index} · 펴짐 ${DEFAULT_EXT_T.index})`;
}
function startCalib(kind) {
  if (!camOn || !S.hasHand) { setCalStatus('카메라를 켜고 손을 화면에 보여 준 뒤 눌러 주세요.'); return; }
  calibState = { kind, t0: performance.now(), lastSeen: performance.now(), samples: { index: [], middle: [], ring: [], pinky: [] } };
  setCalStatus(kind === 'open' ? '✋ 손을 활짝 펴고 2초 유지…' : '✊ 주먹을 쥐고 2초 유지…');
}
function captureCalib(feat, now) {
  const cs = calibState;
  cs.lastSeen = now;
  for (const k of ['index', 'middle', 'ring', 'pinky']) cs.samples[k].push(feat.ratios[k]);
  const el = (now - cs.t0) / 1000;
  setCalStatus(`${cs.kind === 'open' ? '✋ 손 펴는 중' : '✊ 주먹 쥐는 중'} ${Math.max(0, 2 - el).toFixed(1)}초…`);
  if (el >= 2) {
    const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    const vals = {};
    for (const k of ['index', 'middle', 'ring', 'pinky']) vals[k] = Math.round(mean(cs.samples[k]) * 1000) / 1000;
    calib = calib || { open: null, fist: null };
    calib[cs.kind === 'open' ? 'open' : 'fist'] = vals;
    lsSet(LS.calib, calib);
    TH = thresholds(calib);
    calibState = null;
    setCalStatus(calibSummary());
    toast(cs.kind === 'open' ? '✋ 손 펴기 기준 저장' : '✊ 주먹 기준 저장', 'good', 1100);
  }
}

// ===========================================================================
// 11) 탭·이벤트·초기화
// ===========================================================================
function setTab(tab) {
  S.tab = tab;
  for (const b of $$('#tabs button')) {
    const on = b.dataset.tab === tab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  const panelName = (tab === 'anthem' || tab === 'words') ? 'typing' : tab;
  for (const p of panels) p.hidden = p.dataset.panel !== panelName;
  if (tab === 'anthem') { if (T.mode !== 'anthem' || T.custom) setTyping('anthem', 0, null); else renderTyping(); }
  if (tab === 'words') { if (T.mode !== 'words' || T.custom) setTyping('words', 0, null); else renderTyping(); }
  if (tab === 'free') renderFreeAll();
  if (tab === 'test') renderTestPanel(performance.now() + 1000);
  S.hold = null; S.lock = null; setHoldUI(0, null);
}

function bindEvents() {
  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b) setTab(b.dataset.tab);
  });
  $('#btnCam').addEventListener('click', () => { if (camOn) stopCamera(); else startCamera(); });
  $('#btnCamStart').addEventListener('click', () => { if (camOn) stopCamera(); else startCamera(); });
  $('#btnMirror').addEventListener('click', () => {
    settings.mirror = !settings.mirror; saveSettings();
    const b = $('#btnMirror');
    b.setAttribute('aria-pressed', settings.mirror ? 'true' : 'false');
    b.textContent = settings.mirror ? '🔁 거울 모드 켜짐' : '🔁 거울 모드 꺼짐';
  });
  $('#wordSets').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) { $('#customText').value = ''; setTyping('words', Number(b.dataset.i), null); }
  });
  $('#btnCustom').addEventListener('click', () => {
    const v = $('#customText').value.trim();
    if (!v || !/[가-힣]/.test(v)) { toast('한글이 들어간 문장을 입력해 주세요', 'bad', 1400); return; }
    setTyping('words', T.setIdx, v);
    renderWordSets();
    setTab('words');
  });
  $('#tRestart').addEventListener('click', () => setTyping(T.mode, T.setIdx, T.custom));
  $('#tSkip').addEventListener('click', skipTyping);
  $('#freeC').addEventListener('click', (e) => pickFree(e));
  $('#freeV').addEventListener('click', (e) => pickFree(e));
  $('#freeX').addEventListener('click', (e) => pickFree(e));
  $('#freeSimOk').addEventListener('click', () => freeSuccess(S.freeLetter));

  $('#calOpen').addEventListener('click', () => startCalib('open'));
  $('#calFist').addEventListener('click', () => startCalib('fist'));
  $('#calReset').addEventListener('click', () => {
    calib = null; lsSet(LS.calib, null); TH = thresholds(null); calibState = null;
    setCalStatus(calibSummary());
  });
  const rngHold = $('#rngHold'), rngConf = $('#rngConf');
  rngHold.value = String(settings.holdMs); rngConf.value = String(Math.round(settings.confT * 100));
  $('#valHold').textContent = `${(settings.holdMs / 1000).toFixed(1)}초`;
  $('#valConf').textContent = `${Math.round(settings.confT * 100)}%`;
  rngHold.addEventListener('input', () => {
    settings.holdMs = Number(rngHold.value); saveSettings();
    $('#valHold').textContent = `${(settings.holdMs / 1000).toFixed(1)}초`;
  });
  rngConf.addEventListener('input', () => {
    settings.confT = Number(rngConf.value) / 100; saveSettings();
    $('#valConf').textContent = `${Math.round(settings.confT * 100)}%`;
  });
  $('#btnSelfTest').addEventListener('click', renderSelfTest);

  const bm = $('#btnMirror');
  bm.setAttribute('aria-pressed', settings.mirror ? 'true' : 'false');
  bm.textContent = settings.mirror ? '🔁 거울 모드 켜짐' : '🔁 거울 모드 꺼짐';
}
function pickFree(e) {
  const b = e.target.closest('[data-letter]');
  if (!b) return;
  S.freeLetter = b.dataset.letter;
  S.hold = null; S.lock = null; setHoldUI(0, null);
  renderFreeAll();
}

function init() {
  bindEvents();
  buildSimGrid();
  setTyping('anthem', 0, null);
  renderFreeGrids();
  renderChips(null);
  renderBadge();
  setCalStatus(calibSummary());
  renderSelfTest();
  // 테스트용 디버그 핸들
  window.KSL = {
    LETTERS, ALL_LETTERS, synthFeatures, selfTest, decomposeText, SETS, settings,
    classify: (f, t) => classify(f, t == null ? settings.confT : t),
    get state() { return { tab: S.tab, hasHand: S.hasHand, lastCls: S.lastCls, lastFeat: S.lastFeat, camOn, hold: S.hold, lock: S.lock }; },
    get typing() { return { idx: T.idx, correct: T.correct, errors: T.errors, started: T.started, done: T.done, tokens: T.tokens }; },
    simulate: (l) => simulateInput(l),
    setTab, setTyping, setFree: (l) => { S.freeLetter = l; renderFreeAll(); },
    injectLandmarks: (lm, w, h) => { processResult({ landmarks: [lm], handedness: [[{ categoryName: 'Right' }]] }, w, h, performance.now()); updateHold(currentRec(), performance.now()); renderLive(performance.now() + 1000); renderBadge(); },
    debugFeed: (core, t) => { S.hasHand = true; S.lastHandAt = performance.now(); S.lastCls = { core, score: 1, ok: true, margin: 0.1, cands: [{ ch: core, score: 1 }], ambig: [core] }; updateHold(currentRec(), t); },
    debugClear: () => { S.hasHand = false; S.lastCls = null; },
    thresholds: () => TH,
  };
}

init();
