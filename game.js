/* =========================================================================
   컷 체이스 (CUT CHASE) — 만화 편집 액션 퍼즐
   - 편집: 중간 칸 두 개를 골라 자리를 바꾼다
   - 재생: 큐가 자동으로 달리고, SPACE / 터치로 점프
   소품 그래픽: KayKit Prototype Bits (CC0, Kay Lousberg) → props.js 로 2D 변환
   ========================================================================= */
'use strict';
(function () {

// ---------------------------------------------------------------- constants
const VW = 1280, VH = 720;            // logical screen
const PW = 640, PH = 360;             // one comic panel (world units)
const DT = 1 / 120;                   // fixed physics step
const RUN = 230, GRAV = 1900, JUMPV = 590;
const HW = 11, BODY = 46, STEP = 6, SNAP = 10;
const COYOTE = 0.09, JBUF = 0.13;
const CATCH = 22, ALARM_PEN = 130, FALL_Y = PH + 80;
const S = 1.8, TOP = 36, GUT = 4;     // play view zoom, top margin, panel gutter
const BLUE = '#1e9bff', RED = '#ff2638';
const PAPER = '#f2efe6', INK = '#151515', WHITE = '#fbfaf6';
const FONT = '"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
const L = 310, M = 200, U = 90;       // floor heights: low / middle / upper

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function font(w, px) { return w + ' ' + px + 'px ' + FONT; }

// ---------------------------------------------------------------- panels
function panel(o) {
  return Object.assign({ rects: [], ramps: [], alarms: [], film: null, drones: [], projector: null, props: [], neon: [], sub: '' }, o);
}
// rects: [x, y(top), w, h, kind]  kinds: ground | block | slab | beam | crate | barrel
// ramps: [x0, x1, y0, y1, kind]  surface from (x0,y0) to (x1,y1), solid below
// alarms: {k:'plate', x, w, y} | {k:'wire', x, y}
const PANELS = {
  // ===== STAGE 1 : 폐극장 =====
  s1_start: panel({
    id: 's1_start', name: '극장 로비', theme: 'theater',
    rects: [[0, L, 640, 50, 'ground'], [330, L - 34, 40, 34, 'crate']],
    props: [{ m: 'Pillar_A', x: 118, b: L, h: 250, bg: 1 }, { m: 'Pillar_A', x: 520, b: L, h: 250, bg: 1 },
            { m: 'table_medium', x: 200, b: L, h: 46, bg: 1 }, { m: 'Can_A', x: 188, b: L - 44, h: 16, bg: 1 }]
  }),
  s1_store: panel({
    id: 's1_store', name: '필름 창고', theme: 'storage',
    rects: [[0, L, 640, 50, 'ground'], [60, 140, 360, 20, 'slab']],
    film: { x: 270, y: 140 - 24 },
    props: [{ m: 'Wall_Window_Open', x: 330, b: 140, h: 112, bg: 1 }, { m: 'Box_B', x: 110, b: 140, h: 24, bg: 1 },
            { m: 'Pallet_Small_Decorated_A', x: 520, b: L, h: 74, bg: 1 }, { m: 'Barrel_A', x: 605, b: L, h: 44, bg: 1 },
            { m: 'Box_C', x: 150, b: L, h: 30, bg: 1 }]
  }),
  s1_ramp: panel({
    id: 's1_ramp', name: '하역장 경사로', theme: 'dock',
    rects: [[0, L, 200, 50, 'ground'], [480, 205, 160, 155, 'block']],
    ramps: [[200, 480, L, 205, 'ramp']],
    props: [{ m: 'Barrel_A', x: 50, b: L, h: 46, bg: 1 }, { m: 'Box_C', x: 112, b: L, h: 30, bg: 1 },
            { m: 'Pallet_Small', x: 560, b: 205, h: 16, bg: 1 }]
  }),
  s1_proj: panel({
    id: 's1_proj', name: '영사실', theme: 'booth',
    rects: [[0, L, 640, 50, 'ground'], [230, L - 36, 44, 36, 'crate']],
    projector: { x: 540, trigger: 495 },
    props: [{ m: 'table_medium', x: 110, b: L, h: 50, bg: 1 }, { m: 'Can_A', x: 92, b: L - 48, h: 18, bg: 1 },
            { m: 'Can_B', x: 124, b: L - 48, h: 18, bg: 1 }]
  }),

  // ===== STAGE 2 : 네온 골목 =====
  s2_start: panel({
    id: 's2_start', name: '골목 입구', theme: 'alley', neon: ['만화방', '24시'],
    rects: [[0, L, 640, 50, 'ground'], [330, L - 40, 34, 40, 'barrel']],
    props: [{ m: 'Barrel_B', x: 90, b: L, h: 44, bg: 1 }, { m: 'Box_C', x: 150, b: L, h: 30, bg: 1 }]
  }),
  s2_stairs: panel({
    id: 's2_stairs', name: '비상계단', theme: 'alley', sub: 'stairs', neon: ['여관', 'BAR'],
    rects: [[0, L, 220, 50, 'ground'], [420, M, 220, 160, 'block'], [540, M - 30, 36, 30, 'crate']],
    ramps: [[220, 420, L, M, 'stairs']],
    props: [{ m: 'Box_A', x: 90, b: L, h: 26, bg: 1 }, { m: 'Door_A', x: 470, b: M, h: 84, bg: 1 }]
  }),
  s2_alarm: panel({
    id: 's2_alarm', name: '경보 골목', theme: 'alley', sub: 'alarm', neon: ['당구장', 'PC'],
    rects: [[0, L, 640, 50, 'ground'], [0, M, 250, 14, 'beam'], [350, M, 290, 14, 'beam']],
    alarms: [{ k: 'plate', x: 60, w: 240, y: L }, { k: 'plate', x: 380, w: 230, y: L }],
    props: []
  }),
  s2_bridge: panel({
    id: 's2_bridge', name: '네온 간판 다리', theme: 'alley', sub: 'bridge', neon: ['심야극장'],
    rects: [[0, M, 420, 14, 'beam'], [505, L, 135, 50, 'ground']],
    ramps: [[420, 505, M, L, 'ramp']],
    alarms: [{ k: 'wire', x: 190, y: M }],
    film: { x: 335, y: M - 26 }
  }),
  s2_exit: panel({
    id: 's2_exit', name: '극장 뒷문', theme: 'alley', sub: 'exit', neon: ['극장'],
    rects: [[0, L, 640, 50, 'ground']],
    projector: { x: 520, trigger: 475 },
    props: [{ m: 'Door_A', x: 610, b: L, h: 110, bg: 1 }, { m: 'Box_B', x: 80, b: L, h: 26, bg: 1 }]
  }),

  // ===== STAGE 3 : 방송탑 =====
  s3_start: panel({
    id: 's3_start', name: '방송탑 기슭', theme: 'tower', sub: 'base',
    rects: [[0, L, 640, 50, 'ground'], [360, L - 32, 40, 32, 'crate']],
    props: [{ m: 'Pallet_Small', x: 120, b: L, h: 16, bg: 1 }, { m: 'Barrel_A', x: 190, b: L, h: 44, bg: 1 },
            { m: 'Box_C', x: 560, b: L, h: 30, bg: 1 }]
  }),
  s3_lift: panel({
    id: 's3_lift', name: '화물 리프트', theme: 'tower', sub: 'lift',
    rects: [[0, L, 180, 50, 'ground'], [400, M, 240, 160, 'block']],
    ramps: [[180, 400, L, M, 'ramp']],
    alarms: [{ k: 'wire', x: 530, y: M }],
    props: [{ m: 'Box_B', x: 80, b: L, h: 26, bg: 1 }, { m: 'Cube_Prototype_Small', x: 600, b: M, h: 40, bg: 1 }]
  }),
  s3_scaf: panel({
    id: 's3_scaf', name: '철골 비계', theme: 'tower', sub: 'high',
    rects: [[0, M, 200, 14, 'beam'], [300, M, 340, 14, 'beam'], [410, 128, 130, 12, 'beam']],
    film: { x: 478, y: 128 - 24 },
    drones: [{ x0: 430, x1: 620, y: 182, r: 15, period: 3.2, phase: 0 }]
  }),
  s3_relay: panel({
    id: 's3_relay', name: '중계실', theme: 'relay',
    rects: [[0, M, 430, 160, 'block'], [600, U, 40, 270, 'block']],
    ramps: [[430, 600, M, U, 'stairs']],
    drones: [{ x0: 170, x1: 390, y: 182, r: 15, period: 2.6, phase: 0.25 }],
    props: [{ m: 'table_medium', x: 80, b: M, h: 40, bg: 1 }]
  }),
  s3_cable: panel({
    id: 's3_cable', name: '케이블 브릿지', theme: 'tower', sub: 'cable',
    rects: [[0, U, 260, 12, 'beam'], [470, L, 170, 50, 'ground']],
    ramps: [[260, 470, U, L, 'ramp']],
    alarms: [{ k: 'wire', x: 545, y: L }]
  }),
  s3_exit: panel({
    id: 's3_exit', name: '송출실', theme: 'transmit',
    rects: [[0, L, 640, 50, 'ground']],
    projector: { x: 520, trigger: 475 },
    props: [{ m: 'Door_B', x: 50, b: L, h: 100, bg: 1 }, { m: 'Pallet_Small', x: 180, b: L, h: 16, bg: 1 }]
  })
};

const STAGES = [
  {
    name: '끊어진 시사회', place: '폐극장', d0: 220,
    order: ['s1_start', 's1_store', 's1_ramp', 's1_proj'], fixed: [0, 3],
    brief: '범인이 증거를 지우는 순간이 이 필름에 찍혔어! 필름은 창고 위층에 있어. 경사로 끝에서 뛰면 닿을지도… 칸 두 개를 눌러 순서를 바꿔 보자.',
    hint: '힌트: 2번 「필름 창고」와 3번 「하역장 경사로」를 바꾸고, 경사로 끝에서 점프!'
  },
  {
    name: '네온 추격', place: '네온 골목', d0: 240,
    order: ['s2_start', 's2_alarm', 's2_bridge', 's2_stairs', 's2_exit'], fixed: [0, 4],
    brief: '골목 아래층엔 경보 발판이 깔려 있어. 밟으면 블랙아웃이 바짝 따라붙지. 위쪽 통로로 지나가도록 칸을 이어 보자.',
    hint: '힌트: 비상계단 → 경보 골목(위층 통로) → 네온 간판 다리 순서로 이어 봐.'
  },
  {
    name: '마지막 송출', place: '방송탑', d0: 230,
    order: ['s3_start', 's3_cable', 's3_lift', 's3_relay', 's3_scaf', 's3_exit'], fixed: [0, 3, 5],
    brief: '중계실 칸은 고정이야. 중계실 입구 높이에 맞춰 앞 칸을 잇고, 드론을 피해서 새벽 상영 전에 필름을 송출하자!',
    hint: '힌트: 화물 리프트 → 철골 비계 → (중계실) → 케이블 브릿지 순서야.'
  }
];

const FAIL_MSG = {
  fall: '틈으로 떨어졌어! 길이 끊겼다면 칸을 바꾸고, 점프만 놓쳤다면 그대로 다시 재생하자.',
  caught: '블랙아웃에게 잡혔어! 벽에 막히거나 경보를 밟으면 거리가 확 줄어들어.',
  hit: '드론에 부딪혔어. 드론이 지나가는 순간을 노려서 뛰어넘자.',
  nofilm: '필름 없이 영사기에 도착했어… 필름이 있는 곳으로 가는 길을 이어야 해.'
};
const FAIL_TITLE = { fall: '추락!', caught: '블랙아웃!', hit: '충돌!', nofilm: '필름 없음!' };

// ---------------------------------------------------------------- world & physics (deterministic)
function buildWorld(order) {
  const W = { rects: [], ramps: [], alarms: [], films: [], drones: [], proj: null, width: order.length * PW, panels: [] };
  order.forEach((pid, i) => {
    const d = PANELS[pid], ox = i * PW;
    W.panels.push({ def: d, ox: ox });
    d.rects.forEach(r => W.rects.push({ x: r[0] + ox, y: r[1], w: r[2], h: r[3], kind: r[4] || 'ground' }));
    d.ramps.forEach(r => W.ramps.push({ x0: r[0] + ox, x1: r[1] + ox, y0: r[2], y1: r[3], kind: r[4] || 'ramp' }));
    d.alarms.forEach(a => {
      const id = W.alarms.length;
      if (a.k === 'plate') W.alarms.push({ id: id, k: a.k, x0: a.x + ox, x1: a.x + a.w + ox, y0: a.y - 6, y1: a.y, cx: a.x + a.w / 2 + ox, y: a.y });
      else W.alarms.push({ id: id, k: a.k, x0: a.x - 3 + ox, x1: a.x + 3 + ox, y0: a.y - 18, y1: a.y, cx: a.x + ox, y: a.y });
    });
    if (d.film) W.films.push({ x: d.film.x + ox, y: d.film.y });
    d.drones.forEach(dr => W.drones.push({ x0: dr.x0 + ox, x1: dr.x1 + ox, y: dr.y, r: dr.r, period: dr.period, phase: dr.phase }));
    if (d.projector) W.proj = { x: d.projector.x + ox, trigger: d.projector.trigger + ox };
  });
  return W;
}
function rampY(q, x) {
  const t = clamp((x - q.x0) / (q.x1 - q.x0), 0, 1);
  return q.y0 + (q.y1 - q.y0) * t;
}
function surfaceIn(W, x, a, b) {
  let best = null;
  const l = x - HW + 0.5, r = x + HW - 0.5;
  for (const q of W.rects) {
    if (q.x < r && q.x + q.w > l && q.y >= a && q.y <= b && (best === null || q.y < best)) best = q.y;
  }
  for (const q of W.ramps) {
    if (x >= q.x0 && x <= q.x1) {
      const y = rampY(q, x);
      if (y >= a && y <= b && (best === null || y < best)) best = y;
    }
  }
  return best;
}
function ceilingIn(W, x, a, b) {
  let best = null;
  const l = x - HW + 0.5, r = x + HW - 0.5;
  for (const q of W.rects) {
    const bot = q.y + q.h;
    if (q.x < r && q.x + q.w > l && bot >= a && bot <= b && (best === null || bot > best)) best = bot;
  }
  return best;
}
function blockX(W, x, nx, feet) {
  const head = feet - BODY;
  let lim = nx;
  for (const q of W.rects) {
    if (q.y < feet - STEP && q.y + q.h > head + 0.5 && x + HW <= q.x + 0.001 && nx + HW > q.x) lim = Math.min(lim, q.x - HW);
  }
  for (const q of W.ramps) {
    if (x + HW <= q.x0 + 0.001 && nx + HW > q.x0 && feet > q.y0 + STEP) lim = Math.min(lim, q.x0 - HW);
  }
  return Math.max(x, lim);
}
function dronePos(dr, t) {
  const ph = (t / dr.period + dr.phase) * Math.PI * 2;
  return { x: dr.x0 + (dr.x1 - dr.x0) * (0.5 - 0.5 * Math.cos(ph)), y: dr.y + Math.sin(ph * 2) * 5 };
}
function boxHit(s, x0, y0, x1, y1) {
  return s.x - HW < x1 && s.x + HW > x0 && s.feet - BODY < y1 && s.feet > y0;
}
function circleBox(s, cx, cy, r) {
  const nx = clamp(cx, s.x - HW, s.x + HW), ny = clamp(cy, s.feet - BODY, s.feet);
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}
function createRun(W, d0) {
  return { x: 70, feet: L, vy: 0, vx: RUN, grounded: true, coyote: 0, jbuf: 0, film: false, alarms: 0, d: d0, t: 0, f: 0, status: 'run', events: [] };
}
function cloneRun(s) {
  return { x: s.x, feet: s.feet, vy: s.vy, vx: s.vx, grounded: s.grounded, coyote: s.coyote, jbuf: s.jbuf, film: s.film, alarms: s.alarms, d: s.d, t: s.t, f: s.f, status: s.status, events: [] };
}
function stepRun(W, s, press) {
  s.events.length = 0;
  if (s.status !== 'run') return;
  if (press) s.jbuf = JBUF;
  if (s.jbuf > 0) {
    if (s.grounded || s.coyote > 0) {
      s.vy = -JUMPV; s.grounded = false; s.coyote = 0; s.jbuf = 0; s.events.push('jump');
    } else s.jbuf -= DT;
  }
  if (s.coyote > 0) s.coyote -= DT;

  const nx = blockX(W, s.x, s.x + RUN * DT, s.feet);
  s.vx = (nx - s.x) / DT; s.x = nx;

  if (s.grounded) {
    const sf = surfaceIn(W, s.x, s.feet - STEP, s.feet + SNAP);
    if (sf !== null) { s.feet = sf; s.vy = 0; }
    else { s.grounded = false; s.coyote = COYOTE; s.vy = 0; }
  }
  if (!s.grounded) {
    s.vy = Math.min(s.vy + GRAV * DT, 1500);
    let nf = s.feet + s.vy * DT;
    if (s.vy >= 0) {
      const sf = surfaceIn(W, s.x, s.feet - STEP, nf);
      if (sf !== null) {
        nf = sf; s.events.push(s.vy > 760 ? 'landHard' : 'land');
        s.vy = 0; s.grounded = true; s.coyote = 0;
      }
    } else {
      const c = ceilingIn(W, s.x, nf - BODY, s.feet - BODY + 0.5);
      if (c !== null) { nf = c + BODY; s.vy = 0; s.events.push('bonk'); }
    }
    s.feet = nf;
  }
  s.t += DT; s.f++;

  if (s.feet > FALL_Y) { s.status = 'fall'; s.events.push('fall'); return; }
  for (const a of W.alarms) {
    const bit = 1 << a.id;
    if (s.alarms & bit) continue;
    if (boxHit(s, a.x0, a.y0, a.x1, a.y1)) { s.alarms |= bit; s.d -= ALARM_PEN; s.events.push('alarm'); }
  }
  if (!s.film) {
    for (const f of W.films) {
      if (boxHit(s, f.x - 13, f.y - 13, f.x + 13, f.y + 13)) { s.film = true; s.events.push('film'); }
    }
  }
  for (const dr of W.drones) {
    const p = dronePos(dr, s.t);
    if (circleBox(s, p.x, p.y, dr.r)) { s.status = 'hit'; s.events.push('hit'); return; }
  }
  s.d -= (RUN - s.vx) * DT;
  if (s.d <= CATCH) { s.status = 'caught'; s.events.push('caught'); return; }
  if (W.proj && s.x >= W.proj.trigger) { s.status = s.film ? 'win' : 'nofilm'; s.events.push(s.status); }
}

// Breadth-first solver over jump timings (debug / verification).
function solve(stageIdx, order, opt) {
  opt = opt || {};
  const every = opt.every || 3, maxFrames = opt.maxFrames || 120 * 40;
  const st = STAGES[stageIdx];
  const W = buildWorld(order || st.order);
  let frontier = [{ s: createRun(W, st.d0), path: null }];
  const ends = {};
  for (let f = 0; f < maxFrames && frontier.length; f++) {
    const next = new Map();
    for (const node of frontier) {
      const can = node.s.grounded || node.s.coyote > 0;
      const choices = (can && f % every === 0) ? [false, true] : [false];
      for (const press of choices) {
        const s2 = cloneRun(node.s);
        stepRun(W, s2, press);
        const path = press ? { f: f, prev: node.path } : node.path;
        if (s2.status === 'win') {
          const jumps = []; for (let p = path; p; p = p.prev) jumps.unshift(p.f);
          return { ok: true, time: s2.t, jumps: jumps, ends: ends };
        }
        if (s2.status !== 'run') { ends[s2.status] = (ends[s2.status] || 0) + 1; continue; }
        const key = Math.round(s2.x * 2) + ',' + Math.round(s2.feet * 2) + ',' + Math.round(s2.vy / 4) + ',' + (s2.grounded ? 1 : 0) + ',' +
          (s2.coyote > 0 ? 1 : 0) + ',' + (s2.film ? 1 : 0) + ',' + s2.alarms + ',' + Math.round(s2.d);
        if (!next.has(key)) next.set(key, { s: s2, path: path });
      }
    }
    frontier = Array.from(next.values());
  }
  return { ok: false, ends: ends };
}

// ---------------------------------------------------------------- canvas helpers
function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}
const toneCache = new WeakMap();
function tones(g) {
  let t = toneCache.get(g);
  if (t) return t;
  t = {};
  const mk = (size, fn) => { const c = mkCanvas(size, size); fn(c.getContext('2d'), size); return g.createPattern(c, 'repeat'); };
  const dots = (col, r) => (x, s) => {
    x.fillStyle = col;
    for (const [cx, cy] of [[s * 0.25, s * 0.25], [s * 0.75, s * 0.75]]) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
  };
  const hatch = (col, w, both) => (x, s) => {
    x.strokeStyle = col; x.lineWidth = w; x.beginPath();
    x.moveTo(0, s); x.lineTo(s, 0); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(s - 2, s + 2); x.lineTo(s + 2, s - 2);
    if (both) { x.moveTo(0, 0); x.lineTo(s, s); x.moveTo(-2, s - 2); x.lineTo(2, s + 2); x.moveTo(s - 2, -2); x.lineTo(s + 2, 2); }
    x.stroke();
  };
  t.light = mk(8, dots(INK, 1.0));
  t.mid = mk(6, dots(INK, 1.4));
  t.dense = mk(5, dots(INK, 1.7));
  t.hatch = mk(7, hatch(INK, 1.1, false));
  t.cross = mk(7, hatch(INK, 1.0, true));
  t.wlight = mk(8, dots('rgba(255,255,255,0.6)', 1.0));
  t.wmid = mk(6, dots('rgba(255,255,255,0.55)', 1.4));
  t.whatch = mk(7, hatch('rgba(255,255,255,0.35)', 1.0, false));
  toneCache.set(g, t);
  return t;
}
// patterns stay at a fixed device-pixel size, like real screentone
function tone(g, name) {
  const p = tones(g)[name];
  if (p && p.setTransform && g.getTransform) {
    try { const m = g.getTransform(); m.invertSelf(); p.setTransform(m); } catch (e) { /* older browsers: scaled tone */ }
  }
  return p;
}
function rrect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
function line(g, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
function devScale(g) { try { const m = g.getTransform(); return Math.hypot(m.a, m.b) || 1; } catch (e) { return 1; } }
function wrapText(g, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let cur = '';
    for (const word of para.split(' ')) {
      const test = cur ? cur + ' ' + word : word;
      if (g.measureText(test).width <= maxW) { cur = test; continue; }
      if (cur) out.push(cur);
      if (g.measureText(word).width <= maxW) { cur = word; continue; }
      cur = '';
      for (const ch of word) {
        if (g.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ch; } else cur += ch;
      }
    }
    out.push(cur);
  }
  return out;
}
function inkText(g, text, x, y, size, fill, stroke, lw, weight) {
  g.font = font(weight || 900, size);
  g.lineJoin = 'round';
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || size * 0.16; g.strokeText(text, x, y); }
  g.fillStyle = fill; g.fillText(text, x, y);
}

// ---------------------------------------------------------------- KayKit prop sprites (manga-toned)
const spriteCache = new Map();
function getSprite(name, pxH) {
  pxH = clamp(Math.round(pxH / 4) * 4, 8, 640);
  const key = name + '|' + pxH;
  let sp = spriteCache.get(key);
  if (sp) return sp;
  const P = window.CC_PROPS && window.CC_PROPS[name];
  if (!P || !P.h) return null;
  const k = pxH / P.h, pad = 4;
  const cw = Math.ceil(P.w * k) + pad * 2, ch = pxH + pad * 2;
  const a = mkCanvas(cw, ch), ga = a.getContext('2d');
  ga.translate(pad, pad); ga.lineJoin = 'round'; ga.lineWidth = 1;
  const t = P.t;
  for (let i = 0; i + 6 < t.length; i += 7) {
    const v = t[i + 6];
    ga.beginPath();
    ga.moveTo(t[i] * k, t[i + 1] * k); ga.lineTo(t[i + 2] * k, t[i + 3] * k); ga.lineTo(t[i + 4] * k, t[i + 5] * k);
    ga.closePath();
    const base = v > 70 ? WHITE : '#222';
    ga.fillStyle = base; ga.strokeStyle = base; ga.fill(); ga.stroke();
    const tn = v > 205 ? null : v > 160 ? 'light' : v > 115 ? 'mid' : v > 70 ? 'dense' : null;
    if (tn) { ga.fillStyle = tone(ga, tn); ga.fill(); }
  }
  const s = mkCanvas(cw, ch), gs = s.getContext('2d');
  gs.drawImage(a, 0, 0); gs.globalCompositeOperation = 'source-in'; gs.fillStyle = INK; gs.fillRect(0, 0, cw, ch);
  const o = clamp(pxH / 50, 1, 2.4);
  const out = mkCanvas(cw, ch), go = out.getContext('2d');
  for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) go.drawImage(s, d[0] * o, d[1] * o);
  go.drawImage(a, 0, 0);
  sp = { c: out, pad: pad, cw: cw, ch: ch, pw: P.w * k, ph: pxH };
  if (spriteCache.size > 400) spriteCache.clear();
  spriteCache.set(key, sp);
  return sp;
}
function drawProp(g, name, cx, bottom, h, flip) {
  const sp = getSprite(name, h * devScale(g));
  if (!sp) { g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(cx - h / 2, bottom - h, h, h); return; }
  const f = sp.ph / h, w = sp.pw / f;
  g.save();
  if (flip) { g.translate(cx, 0); g.scale(-1, 1); g.translate(-cx, 0); }
  g.drawImage(sp.c, cx - w / 2 - sp.pad / f, bottom - h - sp.pad / f, sp.cw / f, sp.ch / f);
  g.restore();
}
function drawPropFit(g, name, x, y, w, h) {
  const sp = getSprite(name, h * devScale(g));
  if (!sp) {
    g.fillStyle = WHITE; g.fillRect(x, y, w, h); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    line(g, x, y, x + w, y + h); line(g, x + w, y, x, y + h); return;
  }
  const fx = sp.pw / w, fy = sp.ph / h;
  g.drawImage(sp.c, x - sp.pad / fx, y - sp.pad / fy, sp.cw / fx, sp.ch / fy);
}

// ---------------------------------------------------------------- panel art
function sign(g, x, y, w, h, text, dark, size) {
  g.save();
  rrect(g, x, y, w, h, 3);
  g.fillStyle = dark ? '#111' : WHITE; g.fill();
  g.strokeStyle = dark ? 'rgba(255,255,255,0.8)' : INK; g.lineWidth = 2; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = font(900, size || 14); g.fillStyle = dark ? '#f4f4f4' : INK;
  g.fillText(text, x + w / 2, y + h / 2 + 1);
  g.restore();
}
function neon(g, text, x, y, size) {
  g.save();
  g.font = font(900, size); g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + size * 0.9, h = size * 1.5;
  g.shadowColor = 'rgba(255,255,255,0.9)'; g.shadowBlur = 10 * devScale(g) / 2;
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 2;
  rrect(g, x - w / 2, y - h / 2, w, h, 6); g.stroke();
  g.lineWidth = 1.6; g.strokeText(text, x, y + 1);
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillText(text, x, y + 1);
  g.restore();
}
function cloud(g, x, y, s) {
  g.save(); g.fillStyle = WHITE; g.strokeStyle = INK; g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x - 40 * s, y);
  g.bezierCurveTo(x - 46 * s, y - 18 * s, x - 22 * s, y - 26 * s, x - 12 * s, y - 16 * s);
  g.bezierCurveTo(x - 6 * s, y - 34 * s, x + 26 * s, y - 32 * s, x + 24 * s, y - 14 * s);
  g.bezierCurveTo(x + 44 * s, y - 18 * s, x + 50 * s, y, x + 36 * s, y);
  g.closePath(); g.fill();
  g.beginPath();
  g.moveTo(x - 40 * s, y);
  g.bezierCurveTo(x - 46 * s, y - 18 * s, x - 22 * s, y - 26 * s, x - 12 * s, y - 16 * s);
  g.bezierCurveTo(x - 6 * s, y - 34 * s, x + 26 * s, y - 32 * s, x + 24 * s, y - 14 * s);
  g.bezierCurveTo(x + 44 * s, y - 18 * s, x + 50 * s, y, x + 36 * s, y);
  g.stroke();
  g.restore();
}
function lattice(g, x, w, top, bottom, lw) {
  g.save(); g.strokeStyle = INK; g.lineWidth = lw;
  line(g, x, top, x, bottom); line(g, x + w, top, x + w, bottom);
  g.lineWidth = lw * 0.5;
  for (let y = top; y < bottom; y += w) { line(g, x, y, x + w, y + w); line(g, x + w, y, x, y + w); line(g, x, y, x + w, y); }
  g.restore();
}

const BG = {
  theater(g, def, R) {
    g.fillStyle = '#24211f'; g.fillRect(0, 0, PW, PH);
    g.fillStyle = tone(g, 'wlight'); g.globalAlpha = 0.3; g.fillRect(0, 0, PW, PH); g.globalAlpha = 1;
    const sp = g.createRadialGradient(320, 110, 10, 320, 170, 320);
    sp.addColorStop(0, 'rgba(255,255,255,0.22)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sp; g.fillRect(0, 0, PW, PH);
    for (const side of [0, 1]) {
      const x0 = side ? PW - 84 : 0;
      g.fillStyle = '#0d0d0d'; g.fillRect(x0, 0, 84, PH);
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.3;
      for (let i = 0; i < 6; i++) {
        const fx = x0 + 8 + i * 13 + R() * 4;
        g.beginPath(); g.moveTo(fx, 0); g.bezierCurveTo(fx + 6, 120, fx - 6, 220, fx + 3, PH); g.stroke();
      }
    }
    for (let i = 0; i < 15; i++) {
      const x = i * 46 - 8;
      g.fillStyle = '#0d0d0d';
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 46, 0); g.lineTo(x + 46, 32); g.quadraticCurveTo(x + 23, 56, x, 32); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x + 46, 32); g.quadraticCurveTo(x + 23, 56, x, 32); g.stroke();
    }
    for (let row = 0; row < 2; row++) {
      const y = 252 + row * 26;
      for (let x = -20 + row * 17; x < PW; x += 34) {
        rrect(g, x, y, 28, 44, 7);
        g.fillStyle = row ? '#111' : '#1b1b1b'; g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.2; g.stroke();
      }
    }
    sign(g, 250, 66, 140, 30, '로비 · LOBBY', true, 14);
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
    for (let i = 0; i < 14; i++) { const x = 320 + (R() - 0.5) * 260; line(g, 320, 40, x, 240); }
  },
  storage(g, def, R) {
    g.fillStyle = '#e8e4d9'; g.fillRect(0, 0, PW, PH);
    g.strokeStyle = 'rgba(20,20,20,0.16)'; g.lineWidth = 1;
    for (let x = 8; x < PW; x += 26) line(g, x, 0, x, PH);
    g.fillStyle = tone(g, 'light'); g.fillRect(0, 0, PW, 58);
    g.strokeStyle = INK; g.lineWidth = 2; line(g, 0, 58, PW, 58);
    // shelves
    g.lineWidth = 2.4; line(g, 445, 176, 445, L); line(g, 632, 176, 632, L);
    for (let k = 0; k < 3; k++) {
      const y = 202 + k * 36;
      g.strokeStyle = INK; g.lineWidth = 2.2; line(g, 445, y, 632, y);
      for (let b = 0; b < 4; b++) {
        const bx = 452 + b * 44 + R() * 5, bh = 16 + R() * 12;
        g.fillStyle = WHITE; g.fillRect(bx, y - bh, 34, bh);
        g.fillStyle = tone(g, 'hatch'); g.fillRect(bx + 22, y - bh, 12, bh);
        g.strokeStyle = INK; g.lineWidth = 1.3; g.strokeRect(bx, y - bh, 34, bh);
      }
    }
    for (const lx of [200, 520]) {
      g.strokeStyle = INK; g.lineWidth = 1.5; line(g, lx, 58, lx, 74);
      const cone = g.createLinearGradient(0, 80, 0, 200);
      cone.addColorStop(0, 'rgba(255,255,255,0.75)'); cone.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = cone; g.beginPath(); g.moveTo(lx - 10, 82); g.lineTo(lx + 10, 82); g.lineTo(lx + 70, 230); g.lineTo(lx - 70, 230); g.closePath(); g.fill();
      g.fillStyle = INK; g.beginPath(); g.moveTo(lx - 12, 84); g.lineTo(lx + 12, 84); g.lineTo(lx + 5, 74); g.lineTo(lx - 5, 74); g.closePath(); g.fill();
    }
    sign(g, 470, 18, 130, 26, '필름 창고 B2', false, 13);
    g.save(); g.font = font(900, 12); g.fillStyle = INK; g.fillText('↑ 위층 보관함', 80, 46); g.restore();
  },
  dock(g, def, R) {
    g.fillStyle = '#dcd7cb'; g.fillRect(0, 0, PW, PH);
    g.strokeStyle = 'rgba(20,20,20,0.22)'; g.lineWidth = 1;
    for (let y = 30, row = 0; y < PH; y += 16, row++) {
      line(g, 0, y, PW, y);
      for (let x = (row % 2) * 18; x < PW; x += 36) line(g, x, y, x, y + 16);
    }
    g.fillStyle = INK; g.fillRect(0, 0, PW, 22);
    g.fillStyle = tone(g, 'wmid'); g.fillRect(0, 0, PW, 22);
    g.strokeStyle = INK; g.lineWidth = 5; line(g, 0, 32, PW, 32); g.lineWidth = 3; line(g, 0, 42, PW, 42);
    // shutter
    g.fillStyle = WHITE; g.fillRect(250, 110, 180, 200);
    g.strokeStyle = INK; g.lineWidth = 1.2;
    for (let y = 116; y < 310; y += 9) line(g, 250, y, 430, y);
    g.lineWidth = 3; g.strokeRect(250, 110, 180, 200);
    g.fillStyle = tone(g, 'mid'); g.fillRect(250, 110, 180, 24);
    sign(g, 286, 76, 110, 26, '하역장 3', false, 14);
    g.fillStyle = tone(g, 'hatch'); g.fillRect(0, 44, PW, 30);
  },
  booth(g, def, R) {
    g.fillStyle = '#2a2725'; g.fillRect(0, 0, PW, PH);
    g.fillStyle = tone(g, 'wlight'); g.globalAlpha = 0.35; g.fillRect(0, 0, PW, PH); g.globalAlpha = 1;
    // posters
    const posters = [[50, 70, 92, 124, '상영중'], [170, 84, 80, 110, 'NOW']];
    for (const p of posters) {
      g.fillStyle = WHITE; g.fillRect(p[0], p[1], p[2], p[3]);
      g.fillStyle = tone(g, 'mid'); g.fillRect(p[0] + 8, p[1] + 8, p[2] - 16, p[3] * 0.55);
      g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(p[0], p[1], p[2], p[3]);
      g.font = font(900, 16); g.fillStyle = INK; g.textAlign = 'center';
      g.fillText(p[4], p[0] + p[2] / 2, p[1] + p[3] - 14); g.textAlign = 'left';
    }
    // wall reels
    for (const [x, y, r] of [[340, 100, 30], [400, 150, 22], [292, 168, 18]]) {
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5;
        g.beginPath(); g.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.18, 0, Math.PI * 2); g.stroke();
      }
    }
    // port window to the auditorium
    g.fillStyle = '#0c0c0c'; g.fillRect(470, 90, 120, 60);
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2; g.strokeRect(470, 90, 120, 60);
    const bm = g.createLinearGradient(470, 0, 590, 0);
    bm.addColorStop(0, 'rgba(255,255,255,0.45)'); bm.addColorStop(1, 'rgba(255,255,255,0.05)');
    g.fillStyle = bm; g.beginPath(); g.moveTo(470, 112); g.lineTo(590, 92); g.lineTo(590, 148); g.lineTo(470, 128); g.closePath(); g.fill();
    sign(g, 470, 40, 120, 26, '영사실 · 출구', true, 13);
  },
  alley(g, def, R) {
    const sky = g.createLinearGradient(0, 0, 0, PH);
    sky.addColorStop(0, '#09090a'); sky.addColorStop(1, '#2a2826');
    g.fillStyle = sky; g.fillRect(0, 0, PW, PH);
    if (def.sub === '') {
      g.fillStyle = '#f2f2f2'; g.beginPath(); g.arc(520, 60, 26, 0, Math.PI * 2); g.fill();
      g.fillStyle = tone(g, 'light'); g.beginPath(); g.arc(520, 60, 26, 0, Math.PI * 2); g.fill();
    }
    let x = -10;
    while (x < PW) {
      const w = 54 + R() * 80, h = 130 + R() * 170, y = PH - h;
      g.fillStyle = '#131313'; g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.2; g.strokeRect(x + 0.5, y + 0.5, w, h + 5);
      for (let wy = y + 12; wy < PH - 60; wy += 20) {
        for (let wx = x + 8; wx < x + w - 12; wx += 16) {
          if (R() < 0.35) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.32)'; g.fillRect(wx, wy, 8, 10); }
        }
      }
      x += w + 4 + R() * 10;
    }
    if (def.sub === 'stairs') {
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const y = 60 + i * 50;
        line(g, 80, y, 200, y + 40); line(g, 80, y, 80, y + 50); line(g, 200, y + 40, 200, y + 90);
        line(g, 76, y, 204, y);
      }
    }
    if (def.sub === 'bridge') {
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.5;
      line(g, 250, 0, 250, 238); line(g, 420, 0, 420, 238);
    }
    if (def.sub === 'exit') {
      g.fillStyle = '#1d1c1b'; g.fillRect(360, 90, 280, 230);
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.strokeRect(360, 90, 290, 230);
      g.fillStyle = WHITE; g.fillRect(400, 120, 80, 110);
      g.fillStyle = tone(g, 'dense'); g.fillRect(406, 126, 68, 70);
      g.font = font(900, 13); g.fillStyle = INK; g.textAlign = 'center'; g.fillText('마지막 상영', 440, 216); g.textAlign = 'left';
    }
    const n = def.neon || [];
    n.forEach((w, i) => {
      const nx = def.sub === 'bridge' ? 335 : 120 + i * 300 + R() * 60;
      const ny = def.sub === 'bridge' ? 120 : 90 + R() * 70;
      neon(g, w, nx, ny, def.sub === 'bridge' ? 34 : 22);
    });
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const y = 30 + i * 18;
      g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(PW / 2, y + 30 + R() * 20, PW, y + R() * 10); g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.2)';
    for (let i = 0; i < 70; i++) { const rx = R() * PW, ry = R() * PH; line(g, rx, ry, rx - 6, ry + 16); }
  },
  tower(g, def, R) {
    const sky = g.createLinearGradient(0, 0, 0, PH);
    sky.addColorStop(0, '#c9c4ba'); sky.addColorStop(1, '#f6f4ee');
    g.fillStyle = sky; g.fillRect(0, 0, PW, PH);
    g.fillStyle = tone(g, 'light'); g.globalAlpha = 0.5; g.fillRect(0, 0, PW, 70); g.globalAlpha = 1;
    // distant city far below
    g.fillStyle = '#8f8a80';
    for (let x = 0; x < PW;) { const w = 18 + R() * 30, h = 20 + R() * 50; g.fillRect(x, PH - h, w, h); x += w + 2; }
    g.fillStyle = tone(g, 'mid'); g.fillRect(0, PH - 70, PW, 70);
    for (let i = 0; i < 3; i++) cloud(g, 60 + R() * 520, 60 + R() * 140, 0.8 + R() * 0.6);
    if (def.sub === 'base') {
      lattice(g, 430, 70, 0, L, 3);
      sign(g, 70, 70, 150, 28, '방송탑 출입구', false, 14);
    } else if (def.sub === 'lift') {
      lattice(g, 400, 60, 0, M, 3);
      g.strokeStyle = INK; g.lineWidth = 1.4; line(g, 300, 0, 300, 250); line(g, 312, 0, 312, 250);
      sign(g, 60, 80, 120, 26, '화물 리프트', false, 13);
    } else if (def.sub === 'high') {
      lattice(g, 40, 50, 0, PH, 2.6); lattice(g, 560, 50, 0, PH, 2.6);
      g.strokeStyle = 'rgba(20,20,20,0.18)'; g.lineWidth = 1;
      for (let i = 0; i < 18; i++) { const y = R() * PH; line(g, 0, y, PW * R(), y); }
    } else if (def.sub === 'cable') {
      g.strokeStyle = INK; g.lineWidth = 2.5; line(g, 0, 40, PW, 220); g.lineWidth = 1.5; line(g, 0, 56, PW, 236);
      lattice(g, 560, 50, 0, L, 2.6);
    }
  },
  relay(g, def, R) {
    g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, PW, PH);
    g.fillStyle = tone(g, 'wlight'); g.globalAlpha = 0.25; g.fillRect(0, 0, PW, PH); g.globalAlpha = 1;
    g.fillStyle = '#101010'; g.fillRect(0, 0, PW, 34);
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; line(g, 0, 34, PW, 34);
    g.lineWidth = 4; g.strokeStyle = '#555'; line(g, 0, 44, PW, 44);
    for (const x of [24, 420]) {
      g.fillStyle = '#161616'; g.fillRect(x, 60, 54, 140);
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.5; g.strokeRect(x, 60, 54, 140);
      for (let y = 70; y < 195; y += 12) { g.fillStyle = R() < 0.6 ? '#f4f4f4' : '#666'; g.fillRect(x + 8, y, 4, 4); g.fillRect(x + 18, y, 26, 2); }
    }
    for (const [x, t] of [[180, 'ON AIR'], [290, '송출 대기']]) {
      g.fillStyle = '#0b0b0b'; g.fillRect(x, 66, 96, 64);
      g.fillStyle = tone(g, 'wmid'); g.fillRect(x + 4, 70, 88, 56);
      g.strokeStyle = WHITE; g.lineWidth = 2.5; g.strokeRect(x, 66, 96, 64);
      g.font = font(900, 13); g.textAlign = 'center'; g.fillStyle = WHITE; g.fillText(t, x + 48, 103); g.textAlign = 'left';
    }
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 2;
    for (let i = 0; i < 4; i++) { const x = 120 + i * 120; g.beginPath(); g.moveTo(x, 34); g.quadraticCurveTo(x + 30, 80 + R() * 30, x + 60, 34); g.stroke(); }
    sign(g, 500, 52, 120, 26, '중계실 RELAY', true, 13);
  },
  transmit(g, def, R) {
    const sky = g.createLinearGradient(0, 0, 0, PH);
    sky.addColorStop(0, '#bdb7ab'); sky.addColorStop(1, '#f8f6f0');
    g.fillStyle = sky; g.fillRect(0, 0, PW, PH);
    g.strokeStyle = 'rgba(20,20,20,0.16)'; g.lineWidth = 1.2;
    for (let i = 0; i < 26; i++) { const a = Math.PI + i * Math.PI / 25; line(g, 600, 300, 600 + Math.cos(a) * 700, 300 + Math.sin(a) * 700); }
    g.fillStyle = WHITE; g.beginPath(); g.arc(600, 300, 40, Math.PI, 0); g.fill();
    g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
    // dish antenna
    g.save(); g.translate(170, 150); g.rotate(-0.5);
    g.fillStyle = WHITE; g.beginPath(); g.ellipse(0, 0, 70, 26, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = tone(g, 'mid'); g.beginPath(); g.ellipse(0, 4, 62, 18, 0, 0, Math.PI); g.fill();
    g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); g.ellipse(0, 0, 70, 26, 0, 0, Math.PI * 2); g.stroke();
    line(g, 0, 0, 0, -50); g.beginPath(); g.arc(0, -54, 5, 0, Math.PI * 2); g.stroke();
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 3; line(g, 170, 170, 150, L); line(g, 170, 170, 200, L);
    sign(g, 300, 40, 150, 28, '송출실 · 새벽 5시', false, 13);
  }
};

function drawSolid(g, q, def, R) {
  const x = q[0], y = q[1], w = q[2], h = q[3], kind = q[4] || 'ground';
  if (kind === 'crate') { drawPropFit(g, 'Box_A', x, y, w, h); return; }
  if (kind === 'barrel') { drawPropFit(g, 'Barrel_A', x, y, w, h); return; }
  g.save();
  if (kind === 'beam') {
    if (def.theme === 'tower' || def.theme === 'alley') {
      g.strokeStyle = def.theme === 'alley' ? 'rgba(255,255,255,0.75)' : INK; g.lineWidth = 1.3;
      for (let cx = x + 14; cx < x + w; cx += 90) line(g, cx, y, cx, 0);
    }
    g.fillStyle = WHITE; g.fillRect(x, y, w, h);
    g.fillStyle = tone(g, 'hatch'); g.fillRect(x, y + h * 0.55, w, h * 0.45);
    g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    g.lineWidth = 3; line(g, x, y + 1.5, x + w, y + 1.5);
    g.fillStyle = INK;
    for (let rx = x + 10; rx < x + w - 4; rx += 22) { g.beginPath(); g.arc(rx, y + h * 0.4, 1.4, 0, Math.PI * 2); g.fill(); }
  } else if (kind === 'slab') {
    g.fillStyle = WHITE; g.fillRect(x, y, w, h);
    g.strokeStyle = INK; g.lineWidth = 1;
    for (let px = x + 30; px < x + w; px += 30) line(g, px, y + 3, px, y + h * 0.5);
    g.fillStyle = tone(g, 'dense'); g.fillRect(x, y + h * 0.55, w, h * 0.45);
    g.lineWidth = 2.4; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    g.lineWidth = 3; line(g, x, y + 1.5, x + w, y + 1.5);
  } else {
    g.fillStyle = WHITE; g.fillRect(x, y, w, h);
    g.fillStyle = tone(g, kind === 'block' ? 'light' : 'light'); g.fillRect(x, y + 14, w, h - 14);
    g.fillStyle = tone(g, 'hatch'); g.fillRect(x, y + 3, w, 8);
    g.strokeStyle = INK;
    if (kind === 'block') {
      g.lineWidth = 1;
      for (let by = y + 22, row = 0; by < y + h; by += 16, row++) {
        line(g, x, by, x + w, by);
        for (let bx = x + (row % 2) * 16; bx < x + w; bx += 32) line(g, bx, by, bx, by + 16);
      }
    } else {
      g.lineWidth = 1;
      for (let i = 0; i < w / 60; i++) {
        const cx = x + R() * w, cy = y + 18 + R() * (h - 26);
        line(g, cx, cy, cx + 6 + R() * 10, cy + (R() - 0.5) * 6);
      }
    }
    g.lineWidth = 2;
    if (x > 0.5) line(g, x + 1, y, x + 1, y + h);
    if (x + w < PW - 0.5) line(g, x + w - 1, y, x + w - 1, y + h);
    g.lineWidth = 3; line(g, x, y + 1.5, x + w, y + 1.5);
  }
  g.restore();
}
function drawRamp(g, q) {
  const x0 = q[0], x1 = q[1], y0 = q[2], y1 = q[3], kind = q[4] || 'ramp';
  g.save();
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x1, PH + 2); g.lineTo(x0, PH + 2); g.closePath();
  g.fillStyle = WHITE; g.fill();
  g.save(); g.clip();
  g.fillStyle = tone(g, 'light'); g.fillRect(Math.min(x0, x1), Math.min(y0, y1) + 14, Math.abs(x1 - x0), PH);
  g.strokeStyle = INK; g.lineWidth = 1;
  const dir = (y1 - y0) / (x1 - x0);
  for (let o = 12; o < 60; o += 12) { g.beginPath(); g.moveTo(x0, y0 + o); g.lineTo(x1, y1 + o); g.stroke(); }
  g.restore();
  g.strokeStyle = INK;
  if (kind === 'stairs') {
    const n = Math.max(3, Math.round(Math.abs(x1 - x0) / 20));
    const sx = (x1 - x0) / n, sy = (y1 - y0) / n;
    g.lineWidth = 2.4; g.beginPath();
    for (let i = 0; i < n; i++) {
      const ax = x0 + sx * i, ay = y0 + sy * i + sy / 2;
      if (i === 0) g.moveTo(ax, ay); else g.lineTo(ax, ay);
      g.lineTo(ax + sx, ay);
    }
    g.stroke();
    g.lineWidth = 1.5; line(g, x0, y0 - 26, x1, y1 - 26);
    for (let i = 0; i <= n; i += 2) { const px = x0 + sx * i, py = y0 + sy * i; line(g, px, py, px, py - 26); }
  } else {
    g.lineWidth = 3; line(g, x0, y0 + 1, x1, y1 + 1);
    if (dir > 0) { g.lineWidth = 2; line(g, x0 + 1, y0, x0 + 1, PH); }
  }
  g.restore();
}
function drawVoids(g, def) {
  const covered = x => {
    for (const r of def.rects) if (x >= r[0] && x <= r[0] + r[2] && r[1] + r[3] >= PH - 4) return true;
    for (const r of def.ramps) if (x >= r[0] && x <= r[1]) return true;
    return false;
  };
  let start = -1;
  const spans = [];
  for (let x = 0; x <= PW; x += 4) {
    const c = x < PW && covered(x);
    if (!c && start < 0) start = x;
    if ((c || x >= PW) && start >= 0) { spans.push([start, x]); start = -1; }
  }
  for (const [a, b] of spans) {
    const gr = g.createLinearGradient(0, PH - 130, 0, PH);
    gr.addColorStop(0, 'rgba(10,10,10,0)'); gr.addColorStop(1, 'rgba(10,10,10,0.95)');
    g.fillStyle = gr; g.fillRect(a, PH - 130, b - a, 130);
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1;
    for (let x = a + 6; x < b - 4; x += 11) line(g, x, PH - 50 + ((x * 7) % 30), x, PH);
  }
}
function drawAlarmStatic(g, a) {
  g.save();
  if (a.k === 'plate') {
    const y = a.y - 5;
    g.fillStyle = WHITE; g.fillRect(a.x, y, a.w, 5);
    g.save(); g.beginPath(); g.rect(a.x, y, a.w, 5); g.clip();
    g.strokeStyle = INK; g.lineWidth = 3;
    for (let x = a.x - 10; x < a.x + a.w + 10; x += 9) line(g, x, y + 7, x + 7, y - 2);
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 1.6; g.strokeRect(a.x, y, a.w, 5);
    drawProp(g, 'target_small', a.x - 2, a.y, 24);
    g.lineWidth = 1.6; line(g, a.x + a.w / 2, a.y, a.x + a.w / 2, a.y - 40);
    sign(g, a.x + a.w / 2 - 30, a.y - 62, 60, 22, '⚠ 경보', false, 12);
  } else {
    const x = a.x, y = a.y;
    g.fillStyle = WHITE; g.fillRect(x - 3, y - 18, 6, 18);
    g.fillStyle = INK; for (let k = 0; k < 3; k++) g.fillRect(x - 3, y - 18 + k * 6, 6, 3);
    g.strokeStyle = INK; g.lineWidth = 1.5; g.strokeRect(x - 3, y - 18, 6, 18);
    g.fillStyle = WHITE; g.beginPath(); g.arc(x, y - 20, 4, 0, Math.PI * 2); g.fill(); g.stroke();
    g.font = font(900, 10); g.textAlign = 'center'; g.fillStyle = INK;
    g.strokeStyle = WHITE; g.lineWidth = 3; g.strokeText('경보선', x, y - 28); g.fillText('경보선', x, y - 28);
  }
  g.restore();
}
function drawProjector(g, x, y, on, t) {
  g.save();
  g.strokeStyle = INK; g.lineJoin = 'round';
  g.lineWidth = 3; line(g, x - 24, y, x - 4, y - 32); line(g, x + 24, y, x + 4, y - 32); line(g, x, y, x, y - 32);
  g.fillStyle = WHITE; g.fillRect(x - 34, y - 68, 68, 38);
  g.fillStyle = tone(g, 'mid'); g.fillRect(x - 34, y - 48, 68, 18);
  g.lineWidth = 2.4; g.strokeRect(x - 34, y - 68, 68, 38);
  g.fillStyle = WHITE; g.fillRect(x + 34, y - 60, 16, 16); g.strokeRect(x + 34, y - 60, 16, 16);
  g.beginPath(); g.arc(x + 52, y - 52, 6, 0, Math.PI * 2); g.fillStyle = on ? WHITE : '#333'; g.fill(); g.stroke();
  const reels = [[x - 16, y - 88, 17], [x + 18, y - 92, 15]];
  for (const [rx, ry, r] of reels) {
    g.fillStyle = on ? BLUE : WHITE;
    g.beginPath(); g.arc(rx, ry, r, 0, Math.PI * 2); g.fill(); g.lineWidth = 2.2; g.stroke();
    g.fillStyle = on ? WHITE : INK;
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5 + (on ? t * 6 : 0);
      g.beginPath(); g.arc(rx + Math.cos(a) * r * 0.55, ry + Math.sin(a) * r * 0.55, r * 0.17, 0, Math.PI * 2); g.fill();
    }
    g.lineWidth = 2; line(g, rx, ry + r, rx, y - 68);
  }
  g.font = font(900, 11); g.textAlign = 'center'; g.fillStyle = INK; g.fillText('영사기', x, y - 52);
  g.restore();
}
function drawCaption(g, def) {
  g.save();
  g.font = font(900, 14);
  const w = g.measureText(def.name).width + 18;
  g.fillStyle = WHITE; g.fillRect(GUT + 6, 8, w, 24);
  g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(GUT + 6, 8, w, 24);
  g.fillStyle = INK; g.textBaseline = 'middle'; g.fillText(def.name, GUT + 15, 21);
  g.restore();
}
function drawPanelStatic(g, def) {
  const R = rng(hash(def.id));
  g.save();
  g.fillStyle = PAPER; g.fillRect(0, 0, PW, PH);
  (BG[def.theme] || BG.theater)(g, def, R);
  drawVoids(g, def);
  for (const p of def.props) if (p.bg) drawProp(g, p.m, p.x, p.b, p.h, p.flip);
  for (const q of def.ramps) drawRamp(g, q);
  for (const q of def.rects) drawSolid(g, q, def, R);
  for (const p of def.props) if (!p.bg) drawProp(g, p.m, p.x, p.b, p.h, p.flip);
  for (const a of def.alarms) drawAlarmStatic(g, a);
  if (def.projector) drawProjector(g, def.projector.x, L, false, 0);
  drawCaption(g, def);
  g.restore();
}
const panelCache = new Map();
function getPanelCache(def, s) {
  const key = def.id + '@' + s.toFixed(3);
  let c = panelCache.get(key);
  if (c) return c;
  c = mkCanvas(PW * s, PH * s);
  const g = c.getContext('2d');
  g.setTransform(s, 0, 0, s, 0, 0);
  try { drawPanelStatic(g, def); } catch (e) { console.error('panel draw failed', def.id, e); }
  if (panelCache.size > 80) panelCache.clear();
  panelCache.set(key, c);
  return c;
}

// ---------------------------------------------------------------- characters & dynamic objects
function drawFilm(g, x, y, t) {
  const bob = Math.sin(t * 3) * 3;
  g.save(); g.translate(x, y + bob);
  const glow = g.createRadialGradient(0, 0, 4, 0, 0, 26);
  glow.addColorStop(0, 'rgba(30,155,255,0.45)'); glow.addColorStop(1, 'rgba(30,155,255,0)');
  g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.fill();
  g.strokeStyle = INK; g.lineWidth = 1.8;
  g.fillStyle = BLUE;
  g.beginPath(); g.moveTo(4, 6); g.quadraticCurveTo(16, 14 + Math.sin(t * 5) * 3, 24, 6); g.lineTo(24, 12); g.quadraticCurveTo(16, 20, 4, 12); g.closePath(); g.fill(); g.stroke();
  g.rotate(t * 2);
  g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = WHITE;
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; g.beginPath(); g.arc(Math.cos(a) * 6, Math.sin(a) * 6, 2.1, 0, Math.PI * 2); g.fill(); }
  g.beginPath(); g.arc(0, 0, 1.8, 0, Math.PI * 2); g.fill();
  g.restore();
  g.save(); g.strokeStyle = WHITE; g.lineWidth = 1.5;
  const sp = (t * 2) % 1;
  g.globalAlpha = 1 - sp;
  const sx = x - 12 + sp * 4, sy = y - 14 - sp * 8;
  line(g, sx - 4, sy, sx + 4, sy); line(g, sx, sy - 4, sx, sy + 4);
  g.restore();
}
function drawDroneBody(g, x, y, t, scale, eyeDir) {
  g.save(); g.translate(x, y); g.scale(scale, scale);
  g.strokeStyle = INK; g.lineWidth = 2; g.lineCap = 'round';
  line(g, -10, -3, -24, -10); line(g, 10, -3, 24, -10);
  for (const sx of [-24, 24]) {
    g.fillStyle = 'rgba(20,20,20,0.25)';
    g.beginPath(); g.ellipse(sx, -12, 14 * Math.abs(Math.sin(t * 40 + sx)) + 4, 2.4, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = INK; g.fillRect(sx - 2, -13, 4, 4);
  }
  g.fillStyle = INK;
  g.beginPath(); g.ellipse(0, 0, 19, 9, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(0, -6, 10, 6, 0, Math.PI, 0); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.2;
  g.beginPath(); g.ellipse(0, 0, 15, 5, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  // scissor claws
  g.strokeStyle = INK; g.lineWidth = 2;
  const sn = Math.sin(t * 8) * 0.3;
  line(g, -4, 8, -8 - sn * 6, 16); line(g, 4, 8, 8 + sn * 6, 16);
  // red eye
  const ex = eyeDir * 9, ey = 3;
  const gl = g.createRadialGradient(ex, ey, 1, ex, ey, 12);
  gl.addColorStop(0, 'rgba(255,38,56,0.9)'); gl.addColorStop(1, 'rgba(255,38,56,0)');
  g.fillStyle = gl; g.beginPath(); g.arc(ex, ey, 12, 0, Math.PI * 2); g.fill();
  g.fillStyle = RED; g.beginPath(); g.arc(ex, ey, 4, 0, Math.PI * 2); g.fill();
  g.fillStyle = WHITE; g.beginPath(); g.arc(ex + 1, ey - 1.3, 1.3, 0, Math.PI * 2); g.fill();
  g.restore();
}
function drawSearchlight(g, x, y, tx, ty, width, alpha) {
  const dx = tx - x, dy = ty - y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const gr = g.createLinearGradient(x, y, tx, ty);
  gr.addColorStop(0, 'rgba(255,38,56,' + (0.55 * alpha) + ')');
  gr.addColorStop(1, 'rgba(255,38,56,0)');
  g.save(); g.fillStyle = gr;
  g.beginPath(); g.moveTo(x + nx * 3, y + ny * 3); g.lineTo(tx + nx * width, ty + ny * width); g.lineTo(tx - nx * width, ty - ny * width); g.lineTo(x - nx * 3, y - ny * 3); g.closePath(); g.fill();
  g.restore();
}
function drawPatrol(g, x, y, t) {
  drawSearchlight(g, x, y + 4, x, y + 120, 30, 0.8);
  drawDroneBody(g, x, y, t, 0.8, 0);
}
// Cue — the projectionist
function drawCue(g, x, y, ph, air, alive, sc) {
  g.save(); g.translate(x, y); if (sc) g.scale(sc, sc);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const sw = Math.sin(ph), cw = Math.cos(ph);
  const leg = (a, k) => {
    const kx = Math.sin(a) * 11, ky = -21 + Math.cos(a) * 11;
    const fx = kx + Math.sin(a - k) * 11, fy = ky + Math.cos(a - k) * 11;
    g.strokeStyle = INK; g.lineWidth = 5.2;
    g.beginPath(); g.moveTo(0, -21); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.ellipse(fx + 2.6, fy - 0.6, 4.4, 2.4, 0, 0, Math.PI * 2); g.fill();
  };
  if (!alive) { leg(1.2, 0.4); leg(-0.9, 0.2); }
  else if (air) { leg(0.95, 1.7); leg(-0.35, 0.9); }
  else { leg(sw * 0.85, 0.5 + Math.max(0, -cw) * 1.2); leg(-sw * 0.85, 0.5 + Math.max(0, cw) * 1.2); }
  g.translate(0, -21); g.rotate(air ? 0.06 : 0.17);
  // back arm
  const ba = air ? -2.2 : -sw * 0.9;
  g.strokeStyle = INK; g.lineWidth = 4;
  g.beginPath(); g.moveTo(-1, -15); g.lineTo(-1 + Math.sin(ba) * 9, -15 + Math.cos(ba) * 9); g.lineTo(-1 + Math.sin(ba) * 9 + Math.sin(ba + 0.8) * 8, -15 + Math.cos(ba) * 9 + Math.cos(ba + 0.8) * 8); g.stroke();
  // scarf trailing
  const wv = Math.sin(ph * 2) * 2.5;
  g.strokeStyle = INK; g.lineWidth = 3.6;
  g.beginPath(); g.moveTo(-1, -18); g.quadraticCurveTo(-11, -20 + wv, -19, -16 - wv); g.quadraticCurveTo(-24, -14 + wv, -29, -18 + wv); g.stroke();
  // coat
  const fl = Math.sin(ph * 2) * 3;
  g.fillStyle = WHITE; g.strokeStyle = INK; g.lineWidth = 2;
  g.beginPath(); g.moveTo(-6, -18); g.lineTo(6, -18); g.lineTo(8, 2); g.lineTo(-3, 4); g.lineTo(-13 - fl, 7); g.lineTo(-7, -6); g.closePath(); g.fill(); g.stroke();
  g.lineWidth = 1.4; line(g, 1, -18, 3, 2); line(g, -7, -4, 7, -4);
  // head
  g.fillStyle = WHITE; g.lineWidth = 2;
  g.beginPath(); g.arc(2, -25, 6.8, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = INK;
  g.beginPath(); g.arc(2, -26.5, 7.3, Math.PI * 1.02, Math.PI * 1.98); g.lineTo(13, -27); g.lineTo(9, -25.5); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(-4, -24); g.lineTo(-9, -21); g.lineTo(-4, -20); g.fill();
  if (alive) { g.fillRect(5.5, -25.5, 1.8, 2.6); } else { g.lineWidth = 1.2; line(g, 4.5, -26, 7.5, -23); line(g, 7.5, -26, 4.5, -23); }
  // front arm + handheld projector
  g.strokeStyle = INK; g.lineWidth = 4;
  g.beginPath(); g.moveTo(3, -15); g.lineTo(9, -10); g.lineTo(13, -12); g.stroke();
  g.fillStyle = '#9a968e'; g.lineWidth = 1.8;
  g.fillRect(11, -17, 9, 8); g.strokeRect(11, -17, 9, 8);
  g.fillStyle = WHITE; g.beginPath(); g.arc(21, -13, 2.4, 0, Math.PI * 2); g.fill(); g.stroke();
  g.restore();
}

// ---------------------------------------------------------------- audio
const Sfx = {
  ac: null, master: null, muted: false, loop: null, noiseBuf: null,
  init() {
    try {
      if (!this.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ac = new AC();
        this.master = this.ac.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ac.destination);
        const len = this.ac.sampleRate;
        this.noiseBuf = this.ac.createBuffer(1, len, this.ac.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ac.state === 'suspended') this.ac.resume();
    } catch (e) { this.ac = null; }
  },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; },
  tone(f, dur, o) {
    o = o || {};
    const ac = this.ac; if (!ac) return;
    const t0 = ac.currentTime + (o.delay || 0);
    const osc = ac.createOscillator(), gn = ac.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(f, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.exponentialRampToValueAtTime(o.vol || 0.15, t0 + 0.008);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gn); gn.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  },
  noise(dur, o) {
    o = o || {};
    const ac = this.ac; if (!ac || !this.noiseBuf) return;
    const t0 = ac.currentTime + (o.delay || 0);
    const src = ac.createBufferSource(); src.buffer = this.noiseBuf;
    const flt = ac.createBiquadFilter(); flt.type = o.type || 'lowpass'; flt.frequency.setValueAtTime(o.freq || 1200, t0);
    if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    const gn = ac.createGain();
    gn.gain.setValueAtTime(o.vol || 0.25, t0); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(gn); gn.connect(this.master);
    src.start(t0, Math.random() * 0.5); src.stop(t0 + dur + 0.05);
  },
  play(n) {
    if (!this.ac || this.muted) return;
    try {
      switch (n) {
        case 'jump': this.tone(240, 0.15, { vol: 0.1, to: 560 }); this.noise(0.08, { vol: 0.1, freq: 2600 }); break;
        case 'land': this.noise(0.09, { vol: 0.18, freq: 500 }); break;
        case 'landHard': this.noise(0.18, { vol: 0.35, freq: 380 }); this.tone(90, 0.14, { type: 'sine', vol: 0.25, to: 50 }); break;
        case 'bonk': this.tone(180, 0.1, { type: 'triangle', vol: 0.2, to: 90 }); break;
        case 'film': [660, 880, 1320].forEach((f, i) => this.tone(f, 0.16, { type: 'triangle', vol: 0.16, delay: i * 0.07 })); break;
        case 'alarm': for (let i = 0; i < 3; i++) { this.tone(900, 0.12, { vol: 0.12, delay: i * 0.24 }); this.tone(650, 0.12, { vol: 0.12, delay: i * 0.24 + 0.12 }); } break;
        case 'swap': this.noise(0.2, { vol: 0.18, freq: 400, to: 3000, type: 'bandpass' }); this.tone(520, 0.06, { type: 'square', vol: 0.08, delay: 0.16 }); break;
        case 'select': this.tone(760, 0.05, { type: 'square', vol: 0.07 }); break;
        case 'deny': this.tone(160, 0.14, { type: 'sawtooth', vol: 0.1 }); break;
        case 'start': this.noise(0.05, { vol: 0.4, freq: 3000, type: 'highpass' }); this.tone(1046, 0.1, { type: 'triangle', vol: 0.12, delay: 0.05 }); break;
        case 'fall': this.tone(900, 0.7, { type: 'sine', vol: 0.15, to: 120 }); break;
        case 'crash': this.noise(0.4, { vol: 0.45, freq: 1800, to: 200 }); this.tone(110, 0.35, { type: 'sawtooth', vol: 0.15, to: 40 }); break;
        case 'buzz': this.tone(120, 0.5, { type: 'sawtooth', vol: 0.14 }); break;
        case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.15, delay: i * 0.09 })); break;
        case 'click': this.tone(1200, 0.03, { type: 'square', vol: 0.05 }); break;
      }
    } catch (e) { /* audio is optional */ }
  },
  startLoop() {
    if (!this.ac || this.loop) return;
    try {
      const ac = this.ac, sr = ac.sampleRate;
      const buf = ac.createBuffer(1, sr, sr), d = buf.getChannelData(0);
      for (let k = 0; k < 18; k++) {
        const st = Math.floor(k * sr / 18);
        for (let i = 0; i < 260 && st + i < sr; i++) d[st + i] = (Math.random() * 2 - 1) * Math.exp(-i / 50) * (k % 2 ? 0.5 : 1);
      }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const cg = ac.createGain(); cg.gain.value = 0.07;
      src.connect(cg); cg.connect(this.master); src.start();
      const osc = ac.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 62;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340;
      const hg = ac.createGain(); hg.gain.value = 0.02;
      osc.connect(lp); lp.connect(hg); hg.connect(this.master); osc.start();
      this.loop = { src: src, osc: osc, hg: hg };
    } catch (e) { this.loop = null; }
  },
  setDanger(v) {
    if (!this.loop || !this.ac) return;
    try {
      this.loop.hg.gain.setTargetAtTime(0.015 + 0.13 * v, this.ac.currentTime, 0.1);
      this.loop.osc.frequency.setTargetAtTime(62 + 50 * v, this.ac.currentTime, 0.1);
    } catch (e) { /* ignore */ }
  },
  stopLoop() {
    if (!this.loop) return;
    try { this.loop.src.stop(); this.loop.osc.stop(); } catch (e) { /* ignore */ }
    this.loop = null;
  }
};

// ---------------------------------------------------------------- save data
const SAVE_KEY = 'cutchase.save.v1';
function loadSave() {
  const d = { cleared: [false, false, false], swaps: [null, null, null], time: [null, null, null] };
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      for (let i = 0; i < 3; i++) {
        if (o.cleared && o.cleared[i] === true) d.cleared[i] = true;
        if (o.swaps && Number.isFinite(o.swaps[i])) d.swaps[i] = o.swaps[i];
        if (o.time && Number.isFinite(o.time[i])) d.time[i] = o.time[i];
      }
    }
  } catch (e) { /* storage unavailable */ }
  return d;
}
let save = loadSave();
function writeSave() { try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }

// ---------------------------------------------------------------- game state
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let K = 1;
let fogC = null;
const G = {
  screen: 'title', t: 0, stage: 0, order: [], swaps: 0, sel: -1, msg: '', msgKind: 'brief',
  W: null, run: null, phase: 'run', acc: 0, pendingJump: false, cam: { x: 0 }, shake: 0,
  parts: [], pops: [], reveal: [], swapAnim: null, lockShake: null, fail: null, win: null,
  ui: [], mouse: { x: -1, y: -1 }, trans: null, fails: 0, clearConfirm: 0, dVis: 0, cueAnim: 0,
  introT: 0, flash: 0, ending: 0,
  autoJumps: null   // debug: Set of physics frames to auto-jump on (used by tests only)
};

function resize() {
  const ww = window.innerWidth, wh = window.innerHeight;
  const sc = Math.min(ww / VW, wh / VH);
  const cw = Math.max(320, Math.floor(VW * sc)), ch = Math.max(180, Math.floor(VH * sc));
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  K = canvas.width / VW;
  panelCache.clear(); fogC = null;
}

function transition(cb) {
  if (G.trans) return;
  G.trans = { t: 0, dur: 0.38, cb: cb, fired: false };
}
function goSelect() { Sfx.stopLoop(); transition(() => { G.screen = 'select'; G.clearConfirm = 0; }); }
function goTitle() { Sfx.stopLoop(); transition(() => { G.screen = 'title'; }); }
function unlocked(i) { return i === 0 || save.cleared[i - 1]; }
function startStage(i) {
  if (!unlocked(i)) { Sfx.play('deny'); return; }
  Sfx.stopLoop();
  transition(() => {
    G.stage = i; G.order = STAGES[i].order.slice(); G.swaps = 0; G.fails = 0; G.sel = -1;
    G.msg = STAGES[i].brief; G.msgKind = 'brief'; G.screen = 'edit';
  });
}
function resetOrder() {
  if (G.swapAnim) return;
  G.order = STAGES[G.stage].order.slice(); G.swaps = 0; G.sel = -1;
  G.msg = '처음 배치로 되돌렸어. 교환 횟수도 0회부터!'; G.msgKind = 'info';
  Sfx.play('swap');
}
function slotClick(i) {
  const st = STAGES[G.stage];
  if (G.swapAnim || i < 0 || i >= G.order.length) return;
  if (st.fixed.indexOf(i) >= 0) {
    G.lockShake = { i: i, t: 0.35 };
    G.msg = i === 0 ? '출발 칸은 고정이야. 가운데 칸을 골라 줘.' : i === G.order.length - 1 ? '출구 칸은 고정이야. 가운데 칸을 골라 줘.' : '이 칸은 고정된 중계실이야. 움직일 수 없어.';
    G.msgKind = 'info'; Sfx.play('deny'); return;
  }
  if (G.sel < 0) { G.sel = i; Sfx.play('select'); G.msg = '바꿀 다른 칸을 눌러 줘.'; G.msgKind = 'info'; }
  else if (G.sel === i) { G.sel = -1; Sfx.play('select'); }
  else {
    const a = G.sel, o = G.order;
    const tmp = o[a]; o[a] = o[i]; o[i] = tmp;
    G.swaps++; G.swapAnim = { a: a, b: i, t: 0, dur: 0.4 }; G.sel = -1;
    G.msg = '교환 완료! 준비되면 ▶ 재생.'; G.msgKind = 'info';
    Sfx.play('swap');
  }
}
function startPlay() {
  if (G.swapAnim) return;
  const st = STAGES[G.stage];
  transition(() => {
    G.W = buildWorld(G.order);
    G.run = createRun(G.W, st.d0);
    G.dVis = st.d0; G.acc = 0; G.pendingJump = false; G.parts = []; G.pops = [];
    G.reveal = G.order.map((_, i) => (i === 0 ? 1 : 0));
    G.phase = 'intro'; G.introT = 0; G.fail = null; G.win = null; G.cueAnim = 0; G.flash = 0; G.shake = 0;
    G.cam.x = clamp(G.run.x - (VW / S) * 0.37, 0, Math.max(0, G.W.width - VW / S));
    G.screen = 'play';
    Sfx.startLoop(); Sfx.play('start');
  });
}
function backToEdit(msg, kind) {
  Sfx.stopLoop();
  transition(() => {
    G.screen = 'edit'; G.sel = -1;
    if (msg) { G.msg = msg; G.msgKind = kind || 'info'; }
  });
}
function finishFail() {
  if (!G.fail) return;
  let msg = FAIL_MSG[G.fail.reason] || '';
  if (G.fails >= 3) msg += '\n' + STAGES[G.stage].hint;
  backToEdit(msg, 'fail');
}

// ---------------------------------------------------------------- effects
function pop(text, x, y, size, opt) {
  opt = opt || {};
  G.pops.push({ text: text, x: x, y: y, size: size, life: opt.life || 0.9, t: 0, rot: opt.rot !== undefined ? opt.rot : (Math.random() - 0.5) * 0.4, color: opt.color || WHITE, vy: opt.vy !== undefined ? opt.vy : -30 });
}
function dust(x, y, n, spread) {
  for (let i = 0; i < n; i++) {
    G.parts.push({ type: 'dust', x: x + (Math.random() - 0.5) * 10, y: y - 2, vx: (Math.random() - 0.5) * spread - 40, vy: -Math.random() * 60, life: 0.5 + Math.random() * 0.3, t: 0, r: 3 + Math.random() * 4 });
  }
}
function sparkle(x, y, n, col) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
    G.parts.push({ type: 'spark', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.4, t: 0, r: 2 + Math.random() * 2, col: col });
  }
}
function inkSplat(x, y) {
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 260;
    G.parts.push({ type: 'ink', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.7 + Math.random() * 0.4, t: 0, r: 2 + Math.random() * 5 });
  }
}
function handleEvents(evts) {
  const r = G.run;
  for (const e of evts) {
    switch (e) {
      case 'jump': Sfx.play('jump'); dust(r.x, r.feet, 5, 60); pop('탓!', r.x - 10, r.feet - 8, 15, { color: WHITE, life: 0.5 }); break;
      case 'land': Sfx.play('land'); dust(r.x, r.feet, 4, 80); break;
      case 'landHard': Sfx.play('landHard'); dust(r.x, r.feet, 10, 160); G.shake = Math.max(G.shake, 5); pop('쿵!', r.x + 8, r.feet - 10, 22); break;
      case 'bonk': Sfx.play('bonk'); pop('쾅', r.x + 6, r.feet - BODY - 6, 16); G.shake = Math.max(G.shake, 3); break;
      case 'film': Sfx.play('film'); sparkle(r.x, r.feet - 28, 26, BLUE); pop('필름 확보!', r.x, r.feet - 60, 22, { color: BLUE, life: 1.2, rot: -0.08 }); break;
      case 'alarm': Sfx.play('alarm'); G.shake = Math.max(G.shake, 8); G.flash = 1; pop('삐-삐-!', r.x + 10, r.feet - 70, 28, { life: 1.1 }); break;
      case 'fall': Sfx.play('fall'); break;
      case 'caught': case 'hit': Sfx.play('crash'); inkSplat(r.x, r.feet - 24); G.shake = 14; break;
      case 'nofilm': Sfx.play('buzz'); break;
      case 'win': Sfx.play('win'); sparkle(G.W.proj.x, L - 90, 40, BLUE); break;
    }
  }
}
function onRunEnd(status) {
  const r = G.run;
  Sfx.stopLoop();
  if (status === 'win') {
    const i = G.stage;
    const newS = save.swaps[i] === null || G.swaps < save.swaps[i];
    const newT = save.time[i] === null || r.t < save.time[i];
    if (newS) save.swaps[i] = G.swaps;
    if (newT) save.time[i] = Math.round(r.t * 100) / 100;
    save.cleared[i] = true;
    writeSave();
    G.win = { time: r.t, swaps: G.swaps, newS: newS, newT: newT, t: 0 };
    G.phase = 'win';
  } else {
    G.fails++;
    G.fail = { reason: status, t: 0 };
    G.phase = 'fail';
    if (status === 'nofilm') pop('필름이 없어!', r.x, r.feet - 70, 26, { life: 1.6 });
  }
}

// ---------------------------------------------------------------- input
function toLogical(e) {
  const rc = canvas.getBoundingClientRect();
  return { x: (e.clientX - rc.left) / rc.width * VW, y: (e.clientY - rc.top) / rc.height * VH };
}
function inRect(p, x, y, w, h) { return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h; }
function jumpPress() {
  if (G.screen === 'play' && G.phase === 'run') G.pendingJump = true;
}
function onPress(p) {
  if (G.trans) return;
  for (let i = G.ui.length - 1; i >= 0; i--) {
    const b = G.ui[i];
    if (inRect(p, b.x, b.y, b.w, b.h)) { if (!b.silent) Sfx.play('click'); b.act(); return; }
  }
  switch (G.screen) {
    case 'title': Sfx.play('click'); goSelect(); break;
    case 'edit': {
      const slots = slotRects(G.order.length);
      for (let i = 0; i < slots.length; i++) { const s = slots[i]; if (inRect(p, s.x, s.y, s.w, s.h)) { slotClick(i); return; } }
      if (G.sel >= 0) { G.sel = -1; }
      break;
    }
    case 'play':
      if (G.phase === 'run') jumpPress();
      else if (G.phase === 'fail' && G.fail && G.fail.t > 0.35) finishFail();
      break;
    case 'ending': if (G.ending > 2.5) goTitle(); break;
  }
}
function onKey(e) {
  const k = e.key, code = e.code;
  const isJump = code === 'Space' || k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'z' || k === 'Z' || k === 'x' || k === 'X';
  if (code === 'Space' || k === ' ' || k.indexOf('Arrow') === 0) e.preventDefault();
  if (k === 'm' || k === 'M') { Sfx.setMuted(!Sfx.muted); return; }
  if (e.repeat) return;
  if (G.trans) return;
  const enter = k === 'Enter';
  switch (G.screen) {
    case 'title': if (isJump || enter) { Sfx.play('click'); goSelect(); } break;
    case 'select':
      if (k === 'Escape') goTitle();
      else if (k >= '1' && k <= '3') startStage(+k - 1);
      else if (enter || isJump) { let i = 0; for (let j = 0; j < 3; j++) if (unlocked(j)) i = j; startStage(i); }
      break;
    case 'edit':
      if (isJump || enter) startPlay();
      else if (k === 'r' || k === 'R') resetOrder();
      else if (k === 'Escape') goSelect();
      else if (k >= '1' && k <= '9') slotClick(+k - 1);
      break;
    case 'play':
      if (G.phase === 'run' || G.phase === 'intro') {
        if (isJump) jumpPress();
        else if (k === 'Escape') backToEdit('재생을 멈췄어. 칸을 다시 살펴보자.', 'info');
      } else if (G.phase === 'fail') {
        if (G.fail && G.fail.t > 0.35) finishFail();
      } else if (G.phase === 'win' && G.win && G.win.t > 0.8) {
        if (enter || isJump) winNext();
        else if (k === 'Escape') goSelect();
        else if (k === 'r' || k === 'R') startStage(G.stage);
      }
      break;
    case 'ending': if (G.ending > 2.5 && (enter || isJump || k === 'Escape')) goTitle(); break;
  }
}
function winNext() {
  if (G.stage < STAGES.length - 1) startStage(G.stage + 1);
  else transition(() => { G.screen = 'ending'; G.ending = 0; });
}

// ---------------------------------------------------------------- update
function update(dt) {
  G.t += dt;
  if (G.trans) {
    G.trans.t += dt;
    if (!G.trans.fired && G.trans.t >= G.trans.dur / 2) {
      G.trans.fired = true;
      try { G.trans.cb(); } catch (e) { console.error(e); }
    }
    if (G.trans.t >= G.trans.dur) G.trans = null;
  }
  if (G.swapAnim) { G.swapAnim.t += dt; if (G.swapAnim.t >= G.swapAnim.dur) G.swapAnim = null; }
  if (G.lockShake) { G.lockShake.t -= dt; if (G.lockShake.t <= 0) G.lockShake = null; }
  if (G.screen === 'ending') G.ending += dt;
  if (G.screen !== 'play' || !G.run) return;

  const r = G.run;
  if (G.phase === 'intro') {
    G.introT += dt;
    G.pendingJump = false;
    if (G.introT >= 0.8) G.phase = 'run';
  } else if (G.phase === 'run') {
    G.acc += dt;
    let n = 0;
    while (G.acc >= DT && n < 14) {
      const press = G.pendingJump || !!(G.autoJumps && G.autoJumps.has(r.f)); G.pendingJump = false;
      stepRun(G.W, r, press);
      handleEvents(r.events);
      G.acc -= DT; n++;
      if (r.status !== 'run') { onRunEnd(r.status); break; }
    }
    if (n >= 14) G.acc = 0;
    if (r.grounded) G.cueAnim += r.vx * dt / 13;
  } else if (G.phase === 'fail') {
    G.fail.t += dt;
    if (G.fail.reason === 'fall') { r.vy = Math.min(r.vy + GRAV * dt, 1400); r.feet += r.vy * dt; }
    if (G.fail.reason === 'caught') G.dVis = lerp(G.dVis, 0, Math.min(1, dt * 8));
    if (G.fail.t > 1.9) finishFail();
  } else if (G.phase === 'win') {
    G.win.t += dt;
  }
  // camera
  const viewW = VW / S;
  const target = clamp(r.x - viewW * 0.37, 0, Math.max(0, G.W.width - viewW));
  G.cam.x += (target - G.cam.x) * Math.min(1, dt * 6);
  // reveal panels
  const cur = Math.floor(r.x / PW);
  for (let j = 0; j < G.reveal.length; j++) if (j <= cur) G.reveal[j] = Math.min(1, G.reveal[j] + dt * 4);
  // chase visuals
  if (G.phase !== 'fail' || G.fail.reason !== 'caught') G.dVis = lerp(G.dVis, Math.max(r.d, 0), Math.min(1, dt * 5));
  const st = STAGES[G.stage];
  Sfx.setDanger(clamp(1 - r.d / st.d0, 0, 1));
  G.shake = Math.max(0, G.shake - dt * 30);
  G.flash = Math.max(0, G.flash - dt * 2.2);
  for (const p of G.parts) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.type === 'ink' || p.type === 'spark') p.vy += 500 * dt;
    else { p.vx *= 0.94; p.vy *= 0.94; }
  }
  G.parts = G.parts.filter(p => p.t < p.life);
  for (const p of G.pops) { p.t += dt; p.y += p.vy * dt; }
  G.pops = G.pops.filter(p => p.t < p.life);
}

// ---------------------------------------------------------------- UI widgets
function button(x, y, w, h, label, act, opt) {
  opt = opt || {};
  const hov = inRect(G.mouse, x, y, w, h) && !opt.disabled;
  ctx.save();
  const lift = hov ? -2 : 0;
  ctx.fillStyle = INK; rrect(ctx, x + 4, y + 5, w, h, 6); ctx.fill();
  rrect(ctx, x, y + lift, w, h, 6);
  ctx.fillStyle = opt.disabled ? '#cfcac0' : opt.primary ? BLUE : hov ? '#ffffff' : WHITE;
  ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
  ctx.font = font(900, opt.size || 20); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = opt.primary ? WHITE : INK;
  if (opt.primary) { ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeText(label, x + w / 2, y + h / 2 + lift + 1); }
  ctx.fillText(label, x + w / 2, y + h / 2 + lift + 1);
  ctx.restore();
  if (!opt.disabled) G.ui.push({ x: x, y: y, w: w, h: h, act: act });
}
function muteButton(x, y) {
  const w = 40, h = 28;
  ctx.save();
  rrect(ctx, x, y, w, h, 5); ctx.fillStyle = WHITE; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.moveTo(x + 9, y + 11); ctx.lineTo(x + 14, y + 11); ctx.lineTo(x + 20, y + 6); ctx.lineTo(x + 20, y + 22); ctx.lineTo(x + 14, y + 17); ctx.lineTo(x + 9, y + 17); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2;
  if (Sfx.muted) { line(ctx, x + 24, y + 9, x + 32, y + 19); line(ctx, x + 32, y + 9, x + 24, y + 19); }
  else { ctx.beginPath(); ctx.arc(x + 21, y + 14, 6, -0.9, 0.9); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 21, y + 14, 10, -0.9, 0.9); ctx.stroke(); }
  ctx.restore();
  G.ui.push({ x: x, y: y, w: w, h: h, act: () => Sfx.setMuted(!Sfx.muted), silent: true });
}
function balloon(x, y, w, text, kind) {
  ctx.save();
  ctx.font = font(700, 16);
  const lines = wrapText(ctx, text, w - 36);
  const h = Math.max(70, lines.length * 23 + 24);
  y = Math.min(y, 694 - h);
  rrect(ctx, x, y, w, h, 18);
  ctx.fillStyle = WHITE; ctx.fill();
  ctx.strokeStyle = kind === 'fail' ? RED : INK; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = WHITE; ctx.beginPath(); ctx.moveTo(x + 2, y + h * 0.45); ctx.lineTo(x - 24, y + h * 0.62); ctx.lineTo(x + 2, y + h * 0.65); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 1, y + h * 0.45); ctx.lineTo(x - 24, y + h * 0.62); ctx.lineTo(x + 1, y + h * 0.65); ctx.stroke();
  ctx.fillStyle = INK; ctx.textBaseline = 'top';
  lines.forEach((ln, i) => ctx.fillText(ln, x + 18, y + 13 + i * 23));
  ctx.restore();
}
function paperBg() {
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, VW, VH);
  ctx.save(); ctx.globalAlpha = 0.25; ctx.fillStyle = tone(ctx, 'light');
  ctx.fillRect(0, 0, VW, 90); ctx.fillRect(0, VH - 40, VW, 40); ctx.restore();
}

// ---------------------------------------------------------------- screens
const titleSky = (function () { const R = rng(77); const b = []; for (let i = 0; i < 40; i++) b.push({ w: 40 + R() * 90, h: 60 + R() * 220, win: R() }); return b; })();
function renderTitle() {
  paperBg();
  const t = G.t;
  const px = 70, py = 60, pw = 1140, ph = 470;
  ctx.save();
  ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
  const sky = ctx.createLinearGradient(0, py, 0, py + ph);
  sky.addColorStop(0, '#0a0a0b'); sky.addColorStop(1, '#2c2a27');
  ctx.fillStyle = sky; ctx.fillRect(px, py, pw, ph);
  ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = tone(ctx, 'wlight'); ctx.fillRect(px, py, pw, ph); ctx.restore();
  // speed lines
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 2;
  const R = rng(5 + Math.floor(t * 12));
  for (let i = 0; i < 26; i++) { const y = py + R() * ph, x = px + R() * pw; line(ctx, x, y, x + 120 + R() * 200, y); }
  // scrolling skyline
  let off = -((t * 160) % 2400);
  let x = px + off;
  let i = 0;
  while (x < px + pw) {
    const b = titleSky[i % titleSky.length];
    if (x + b.w > px) {
      const y = py + ph - 80 - b.h;
      ctx.fillStyle = '#121212'; ctx.fillRect(x, y, b.w, b.h + 80);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, b.w, b.h + 80);
      for (let wy = y + 12; wy < py + ph - 90; wy += 22) for (let wx = x + 8; wx < x + b.w - 12; wx += 16) if (((wx * 7 + wy * 13 + i) % 10) < 3) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(wx, wy, 7, 10); }
    }
    x += b.w + 6; i++;
    if (i > 400) break;
  }
  // rooftop
  ctx.fillStyle = WHITE; ctx.fillRect(px, py + ph - 80, pw, 80);
  ctx.fillStyle = tone(ctx, 'mid'); ctx.fillRect(px, py + ph - 64, pw, 64);
  ctx.strokeStyle = INK; ctx.lineWidth = 4; line(ctx, px, py + ph - 78, px + pw, py + ph - 78);
  // drone + searchlight on Cue
  const cx = px + 760, cy = py + ph - 80;
  const dx = px + 330 + Math.sin(t * 1.3) * 40, dy = py + 120 + Math.sin(t * 2.1) * 14;
  drawSearchlight(ctx, dx, dy + 6, cx - 10 + Math.sin(t * 1.7) * 60, cy - 30, 70, 1);
  drawDroneBody(ctx, dx, dy, t, 2.4, 1);
  drawCue(ctx, cx, cy, t * 14, false, true, 3.2);
  // film reel in front
  drawFilm(ctx, cx + 120, cy - 150, t);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.strokeRect(px, py, pw, ph);
  // logo
  ctx.save();
  ctx.translate(VW / 2, 215); ctx.rotate(-0.04);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  inkText(ctx, '컷 체이스', 6, 8, 118, INK, null);
  inkText(ctx, '컷 체이스', 0, 0, 118, WHITE, INK, 14);
  ctx.fillStyle = BLUE; ctx.fillRect(-190, 62, 380, 40);
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(-190, 62, 380, 40);
  ctx.fillStyle = WHITE; for (let k = -180; k < 190; k += 22) { ctx.fillRect(k, 65, 10, 6); ctx.fillRect(k, 93, 10, 6); }
  inkText(ctx, 'CUT  CHASE', 0, 84, 26, WHITE, INK, 5);
  ctx.restore();
  // caption & prompt
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = font(700, 18); ctx.fillStyle = INK;
  ctx.fillText('새벽의 마지막 상영까지, 증거가 담긴 필름을 배달하라.', VW / 2, 572);
  if (Math.floor(t * 2) % 2 === 0) { ctx.font = font(900, 24); ctx.fillText('▶ 클릭하거나 SPACE를 눌러 시작', VW / 2, 620); }
  ctx.font = font(400, 13); ctx.fillStyle = '#555';
  ctx.fillText('편집: 칸 두 개를 눌러 교환  ·  재생: SPACE / 터치로 점프  ·  M: 소리 켜기/끄기', VW / 2, 664);
  ctx.fillText('소품 3D 모델: KayKit Prototype Bits (CC0) by Kay Lousberg', VW / 2, 690);
  ctx.restore();
  muteButton(VW - 52, 12);
}
function fmtTime(t) { return t === null || t === undefined ? '—' : t.toFixed(2) + '초'; }
function renderSelect() {
  paperBg();
  ctx.save();
  ctx.textBaseline = 'middle';
  inkText(ctx, '에피소드 선택', 60, 58, 44, INK, null);
  ctx.font = font(700, 16); ctx.fillStyle = '#444';
  ctx.fillText('완료한 에피소드와 최소 교환 횟수 · 최단 완주 시간이 기기에 저장됩니다.', 60, 100);
  ctx.restore();
  const cw = 360, chh = 430, gap = 40, x0 = (VW - (cw * 3 + gap * 2)) / 2, y0 = 130;
  STAGES.forEach((st, i) => {
    const x = x0 + i * (cw + gap), y = y0;
    const open = unlocked(i);
    const hov = open && inRect(G.mouse, x, y, cw, chh);
    ctx.save();
    ctx.translate(0, hov ? -4 : 0);
    ctx.fillStyle = INK; ctx.fillRect(x + 7, y + 8, cw, chh);
    ctx.fillStyle = WHITE; ctx.fillRect(x, y, cw, chh);
    // illustration from the stage's second panel
    const def = PANELS[st.order[1]];
    const s = (cw - 24) / PW;
    const c = getPanelCache(def, s * K);
    ctx.drawImage(c, x + 12, y + 12, cw - 24, PH * s);
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.strokeRect(x + 12, y + 12, cw - 24, PH * s);
    const ty = y + 12 + PH * s + 16;
    ctx.textBaseline = 'top';
    ctx.font = font(900, 15); ctx.fillStyle = BLUE; ctx.fillText('EPISODE ' + (i + 1), x + 18, ty);
    ctx.font = font(900, 28); ctx.fillStyle = INK; ctx.fillText(st.name, x + 18, ty + 22);
    ctx.font = font(700, 15); ctx.fillStyle = '#444'; ctx.fillText(st.place + ' · ' + st.order.length + '칸 · 고정 ' + st.fixed.length + '칸', x + 18, ty + 60);
    ctx.font = font(700, 16); ctx.fillStyle = INK;
    ctx.fillText('최소 교환  ' + (save.swaps[i] === null ? '—' : save.swaps[i] + '회'), x + 18, ty + 92);
    ctx.fillText('최단 시간  ' + fmtTime(save.time[i]), x + 18, ty + 118);
    if (save.cleared[i]) {
      ctx.save(); ctx.translate(x + cw - 70, ty + 100); ctx.rotate(-0.25);
      ctx.strokeStyle = RED; ctx.lineWidth = 3; ctx.strokeRect(-46, -20, 92, 40);
      ctx.font = font(900, 20); ctx.fillStyle = RED; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('상영 완료', 0, 1);
      ctx.restore();
    }
    ctx.strokeStyle = hov ? BLUE : INK; ctx.lineWidth = hov ? 5 : 3.5; ctx.strokeRect(x, y, cw, chh);
    if (!open) {
      ctx.fillStyle = 'rgba(242,239,230,0.82)'; ctx.fillRect(x, y, cw, chh);
      ctx.fillStyle = tone(ctx, 'hatch'); ctx.globalAlpha = 0.4; ctx.fillRect(x, y, cw, chh); ctx.globalAlpha = 1;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      inkText(ctx, '🔒 잠김', x + cw / 2, y + chh / 2 - 10, 30, INK, WHITE, 6);
      ctx.font = font(700, 15); ctx.fillStyle = INK; ctx.fillText('이전 에피소드를 완료하세요', x + cw / 2, y + chh / 2 + 26);
    }
    ctx.restore();
    if (open) G.ui.push({ x: x, y: y, w: cw, h: chh, act: () => startStage(i) });
  });
  button(60, 640, 150, 50, '◀ 타이틀', goTitle, { size: 18 });
  const anySaved = save.cleared.some(Boolean) || save.swaps.some(v => v !== null);
  if (anySaved) {
    const label = G.clearConfirm > 0 ? '한 번 더 누르면 삭제' : '기록 지우기';
    button(VW - 280, 640, 220, 50, label, () => {
      if (G.clearConfirm > 0) { save = { cleared: [false, false, false], swaps: [null, null, null], time: [null, null, null] }; writeSave(); G.clearConfirm = 0; }
      else G.clearConfirm = 1;
    }, { size: 17 });
  }
  muteButton(VW - 52, 12);
}

function slotRects(n) {
  const cols = n === 4 ? 2 : n <= 3 ? n : 3, rows = Math.ceil(n / cols);
  const gap = 30, maxW = 1180, areaTop = 112, areaH = rows === 1 ? 330 : 456;
  let tw = (maxW - gap * (cols - 1)) / cols, th = tw * PH / PW;
  if (rows * th + (rows - 1) * gap > areaH) { th = (areaH - (rows - 1) * gap) / rows; tw = th * PW / PH; }
  const totalW = cols * tw + (cols - 1) * gap, totalH = rows * th + (rows - 1) * gap;
  const x0 = (VW - totalW) / 2, y0 = areaTop + (areaH - totalH) / 2;
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    out.push({ x: x0 + c * (tw + gap), y: y0 + r * (th + gap), w: tw, h: th, s: tw / PW, row: r, col: c, cols: cols });
  }
  return out;
}
function drawThumb(def, r, t) {
  const c = getPanelCache(def, r.s * K);
  ctx.save();
  ctx.fillStyle = INK; ctx.fillRect(r.x + 5, r.y + 6, r.w, r.h);
  ctx.drawImage(c, r.x, r.y, r.w, r.h);
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.translate(r.x, r.y); ctx.scale(r.s, r.s);
  if (def.film) drawFilm(ctx, def.film.x, def.film.y, t);
  for (const d of def.drones) { const p = dronePos(d, t); drawPatrol(ctx, p.x, p.y, t); }
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.strokeRect(r.x, r.y, r.w, r.h);
}
function renderEdit() {
  paperBg();
  const st = STAGES[G.stage];
  const n = G.order.length;
  // header
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.font = font(900, 16); ctx.fillStyle = BLUE; ctx.fillText('EPISODE ' + (G.stage + 1) + ' · ' + st.place, 50, 34);
  inkText(ctx, st.name, 50, 72, 38, INK, null);
  ctx.textAlign = 'right';
  ctx.font = font(700, 16); ctx.fillStyle = INK;
  ctx.fillText('최소 교환 ' + (save.swaps[G.stage] === null ? '—' : save.swaps[G.stage] + '회') + '   ·   최단 ' + fmtTime(save.time[G.stage]), VW - 70, 34);
  ctx.font = font(900, 22);
  ctx.fillText('이번 편집: 교환 ' + G.swaps + '회', VW - 70, 72);
  ctx.restore();
  // slots
  const slots = slotRects(n);
  // reading-order arrows
  ctx.save(); ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 3;
  for (let i = 0; i < n - 1; i++) {
    const a = slots[i], b = slots[i + 1];
    if (a.row === b.row) {
      const mx = a.x + a.w + (b.x - a.x - a.w) / 2, my = a.y + a.h / 2;
      ctx.beginPath(); ctx.moveTo(mx - 7, my - 10); ctx.lineTo(mx + 8, my); ctx.lineTo(mx - 7, my + 10); ctx.closePath(); ctx.fill();
    } else {
      const sx = a.x + a.w + 10, sy = a.y + a.h / 2, ey = b.y + b.h / 2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 6, sy); ctx.lineTo(sx + 6, a.y + a.h + 15); ctx.lineTo(b.x - 14, a.y + a.h + 15); ctx.lineTo(b.x - 14, ey); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.x - 20, ey - 9); ctx.lineTo(b.x - 4, ey); ctx.lineTo(b.x - 20, ey + 9); ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  const sa = G.swapAnim;
  for (let i = 0; i < n; i++) {
    const def = PANELS[G.order[i]];
    let r = slots[i];
    let lifted = false;
    if (sa && (i === sa.a || i === sa.b)) {
      const from = slots[i === sa.a ? sa.b : sa.a];
      const k = ease(clamp(sa.t / sa.dur, 0, 1));
      const arc = Math.sin(k * Math.PI) * 40 * (i === sa.a ? -1 : 1);
      r = { x: lerp(from.x, r.x, k), y: lerp(from.y, r.y, k) + arc, w: r.w, h: r.h, s: r.s };
      lifted = true;
    }
    if (lifted) continue;
    let rr = r;
    if (G.lockShake && G.lockShake.i === i) rr = Object.assign({}, r, { x: r.x + Math.sin(G.t * 60) * 5 });
    drawThumb(def, rr, G.t);
    decorateSlot(i, rr, st);
  }
  if (sa) {
    for (const i of [sa.a, sa.b]) {
      const def = PANELS[G.order[i]];
      const from = slots[i === sa.a ? sa.b : sa.a], to = slots[i];
      const k = ease(clamp(sa.t / sa.dur, 0, 1));
      const arc = Math.sin(k * Math.PI) * 40 * (i === sa.a ? -1 : 1);
      const r = { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) + arc, w: to.w, h: to.h, s: to.s };
      drawThumb(def, r, G.t);
    }
  }
  // bottom bar: Cue + balloon + buttons
  const by = 598;
  ctx.save();
  ctx.fillStyle = WHITE; ctx.beginPath(); ctx.arc(78, by + 54, 46, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(78, by + 54, 46, 0, Math.PI * 2); ctx.clip();
  drawCue(ctx, 70, by + 54 + 122, 0.6, false, true, 3.0);
  ctx.restore();
  balloon(150, by, 640, G.msg, G.msgKind);
  button(830, by + 8, 220, 64, '▶ 재생', startPlay, { primary: true, size: 26 });
  button(1068, by + 8, 160, 30, '↺ 초기 배치', resetOrder, { size: 15 });
  button(1068, by + 44, 160, 30, '◀ 에피소드', goSelect, { size: 15 });
  ctx.save(); ctx.font = font(400, 13); ctx.fillStyle = '#555'; ctx.textAlign = 'center';
  ctx.fillText('칸 클릭(또는 숫자키)으로 선택 → 다른 칸 클릭으로 교환   ·   SPACE 재생   ·   R 초기화   ·   ESC 목록', VW / 2, by + 108);
  ctx.restore();
  muteButton(VW - 52, 12);
}
function decorateSlot(i, r, st) {
  const fixed = st.fixed.indexOf(i) >= 0;
  const sel = G.sel === i;
  const hov = !G.swapAnim && inRect(G.mouse, r.x, r.y, r.w, r.h);
  ctx.save();
  if (sel) {
    ctx.strokeStyle = BLUE; ctx.lineWidth = 7; ctx.strokeRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8);
    ctx.fillStyle = 'rgba(30,155,255,0.12)'; ctx.fillRect(r.x, r.y, r.w, r.h);
  } else if (hov && !fixed) {
    ctx.strokeStyle = BLUE; ctx.lineWidth = 3; ctx.setLineDash([10, 6]); ctx.strokeRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8); ctx.setLineDash([]);
  }
  // number badge
  ctx.fillStyle = sel ? BLUE : INK;
  ctx.beginPath(); ctx.arc(r.x + r.w - 18, r.y + 18, 15, 0, Math.PI * 2); ctx.fill();
  ctx.font = font(900, 16); ctx.fillStyle = WHITE; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(i + 1), r.x + r.w - 18, r.y + 19);
  if (fixed) {
    const label = i === 0 ? '출발 · 고정' : i === G.order.length - 1 ? '출구 · 고정' : '고정';
    ctx.font = font(900, 13);
    const w = ctx.measureText(label).width + 28;
    ctx.fillStyle = INK; ctx.fillRect(r.x + r.w - w - 40, r.y + 8, w, 22);
    ctx.fillStyle = WHITE; ctx.textAlign = 'left';
    ctx.fillText('🔒 ' + label, r.x + r.w - w - 34, r.y + 20);
  }
  ctx.restore();
}

function renderPlay() {
  const r = G.run, W = G.W, t = G.t;
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, VW, VH);
  const shx = (Math.random() - 0.5) * G.shake, shy = (Math.random() - 0.5) * G.shake;
  const camx = G.cam.x - shx / S;
  const top = TOP + shy;
  // panels
  for (let i = 0; i < W.panels.length; i++) {
    const p = W.panels[i];
    const sx = (p.ox - camx) * S;
    if (sx > VW || sx + PW * S < 0) continue;
    const c = getPanelCache(p.def, S * K);
    ctx.save();
    ctx.beginPath(); ctx.rect(sx + GUT * S, top, (PW - 2 * GUT) * S, PH * S); ctx.clip();
    ctx.drawImage(c, sx, top, PW * S, PH * S);
    ctx.restore();
  }
  // dynamic world (clipped to the strip)
  ctx.save();
  ctx.beginPath(); ctx.rect(0, top, VW, PH * S); ctx.clip();
  ctx.translate(-camx * S, top); ctx.scale(S, S);
  if (!r.film) for (const f of W.films) drawFilm(ctx, f.x, f.y, t);
  for (const d of W.drones) { const p = dronePos(d, r.t); drawPatrol(ctx, p.x, p.y, t); }
  for (const a of W.alarms) {
    if (r.alarms & (1 << a.id)) {
      ctx.save(); ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 20);
      inkText(ctx, '삐!', a.cx - 8, a.y - 70, 16, WHITE, INK, 3);
      ctx.restore();
    }
  }
  if (W.proj && G.phase === 'win') {
    const px = W.proj.x, py = L;
    const bm = ctx.createLinearGradient(px + 50, 0, px + 340, 0);
    bm.addColorStop(0, 'rgba(255,255,255,0.95)'); bm.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bm; ctx.beginPath(); ctx.moveTo(px + 52, py - 56); ctx.lineTo(px + 400, py - 160); ctx.lineTo(px + 400, py + 40); ctx.lineTo(px + 52, py - 48); ctx.closePath(); ctx.fill();
    drawProjector(ctx, px, py, true, G.win.t);
  }
  ctx.restore();
  // fog over panels Cue has not reached yet (the handheld projector lights the way)
  drawFog(camx, top);
  // panel frames (gutters)
  ctx.save();
  ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
  for (const p of W.panels) {
    const sx = (p.ox - camx) * S;
    if (sx > VW || sx + PW * S < 0) continue;
    ctx.strokeRect(sx + GUT * S, top, (PW - 2 * GUT) * S, PH * S);
  }
  ctx.restore();
  // world, unclipped: beam, Cue, chaser, particles, pops
  ctx.save();
  ctx.translate(-camx * S, top); ctx.scale(S, S);
  const alive = !(G.phase === 'fail' && (G.fail.reason === 'caught' || G.fail.reason === 'hit'));
  const air = !r.grounded;
  if (G.phase !== 'fail') {
    const lx = r.x + 21, ly = r.feet - 34;
    const len = 300;
    const gr = ctx.createRadialGradient(lx, ly, 2, lx, ly, len);
    gr.addColorStop(0, 'rgba(255,255,248,0.42)'); gr.addColorStop(1, 'rgba(255,255,248,0)');
    ctx.fillStyle = gr;
    const a0 = 0.12 - 0.3, a1 = 0.12 + 0.3;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + Math.cos(a0) * len, ly + Math.sin(a0) * len); ctx.lineTo(lx + Math.cos(a1) * len, ly + Math.sin(a1) * len); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,120,120,0.35)'; ctx.lineWidth = 1; ctx.setLineDash([6, 6]);
    line(ctx, lx, ly, lx + Math.cos(a0) * len * 0.8, ly + Math.sin(a0) * len * 0.8);
    line(ctx, lx, ly, lx + Math.cos(a1) * len * 0.8, ly + Math.sin(a1) * len * 0.8);
    ctx.setLineDash([]);
  }
  // speed lines behind Cue
  if (G.phase === 'run' && r.vx > 100) {
    ctx.strokeStyle = 'rgba(20,20,20,0.35)'; ctx.lineWidth = 1.2;
    const R = rng(Math.floor(t * 30) + 3);
    for (let i = 0; i < 5; i++) { const yy = r.feet - 6 - R() * 40, xx = r.x - 20 - R() * 30; line(ctx, xx, yy, xx - 25 - R() * 40, yy); }
  }
  drawCue(ctx, r.x, r.feet, G.cueAnim, air, alive, 1);
  // chaser — Blackout
  const dvx = r.x - G.dVis, dvy = r.feet - 92 + Math.sin(t * 3) * 6;
  drawSearchlight(ctx, dvx + 8, dvy + 4, r.x, r.feet - 18, 26 + 8 * Math.sin(t * 5), clamp(0.6 + G.flash, 0, 1.5));
  drawDroneBody(ctx, dvx, dvy, t, 1.1, 1);
  for (const p of G.parts) {
    const k = 1 - p.t / p.life;
    ctx.globalAlpha = clamp(k, 0, 1);
    if (p.type === 'dust') { ctx.fillStyle = WHITE; ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.3 - k * 0.3), 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    else if (p.type === 'ink') { ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.fillStyle = p.col || BLUE; ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); }
  }
  ctx.globalAlpha = 1;
  for (const p of G.pops) {
    const k = p.t / p.life, sc = k < 0.15 ? 0.6 + k / 0.15 * 0.6 : 1.2 - Math.min(0.2, (k - 0.15));
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(sc, sc);
    ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    inkText(ctx, p.text, 0, 0, p.size, p.color, INK, p.size * 0.22);
    ctx.restore();
  }
  ctx.restore();
  // off-screen chaser indicator
  const dsx = (dvx - camx) * S;
  if (dsx < 10) {
    const gr = ctx.createLinearGradient(0, 0, 90, 0);
    gr.addColorStop(0, 'rgba(255,38,56,' + (0.35 + 0.2 * Math.sin(t * 8)) + ')'); gr.addColorStop(1, 'rgba(255,38,56,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, top, 90, PH * S);
  }
  // danger vignette
  const danger = clamp(1 - r.d / STAGES[G.stage].d0, 0, 1);
  if (danger > 0.35 || G.flash > 0) {
    const a = Math.max((danger - 0.35) * 0.5, G.flash * 0.35);
    const vg = ctx.createRadialGradient(VW / 2, VH / 2, 200, VW / 2, VH / 2, 760);
    vg.addColorStop(0, 'rgba(255,38,56,0)'); vg.addColorStop(1, 'rgba(255,38,56,' + a.toFixed(3) + ')');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
  }
  renderHUD(danger);
  if (G.phase === 'intro') renderIntro();
  if (G.phase === 'fail') renderFailOverlay();
  if (G.phase === 'win') renderWinOverlay();
}
function drawFog(camx, top) {
  if (!fogC || fogC.width !== canvas.width || fogC.height !== canvas.height) fogC = mkCanvas(canvas.width, canvas.height);
  const g = fogC.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, fogC.width, fogC.height);
  g.setTransform(K, 0, 0, K, 0, 0);
  const W = G.W, r = G.run;
  let any = false;
  for (let j = 0; j < W.panels.length; j++) {
    const a = 0.9 * (1 - G.reveal[j]);
    if (a <= 0.01) continue;
    const sx = (j * PW - camx) * S;
    if (sx > VW || sx + PW * S < 0) continue;
    any = true;
    g.fillStyle = 'rgba(242,239,230,' + a.toFixed(3) + ')';
    g.fillRect(sx + GUT * S, top, (PW - 2 * GUT) * S, PH * S);
    g.save(); g.globalAlpha = a * 0.5; g.fillStyle = tone(g, 'hatch'); g.fillRect(sx + GUT * S, top, (PW - 2 * GUT) * S, PH * S); g.restore();
  }
  if (!any) return;
  if (G.phase !== 'fail') {
    const lx = (r.x + 21 - camx) * S, ly = top + (r.feet - 34) * S, len = 300 * S;
    g.globalCompositeOperation = 'destination-out';
    const gr = g.createRadialGradient(lx, ly, 0, lx, ly, len);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    const a0 = 0.12 - 0.3, a1 = 0.12 + 0.3;
    g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + Math.cos(a0) * len, ly + Math.sin(a0) * len); g.lineTo(lx + Math.cos(a1) * len, ly + Math.sin(a1) * len); g.closePath(); g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  ctx.drawImage(fogC, 0, 0, VW, VH);
}
function renderHUD(danger) {
  const r = G.run, st = STAGES[G.stage];
  ctx.save();
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, VW, TOP - 2); ctx.fillRect(0, TOP + PH * S + 2, VW, VH);
  ctx.textBaseline = 'middle';
  ctx.font = font(900, 17); ctx.fillStyle = INK;
  ctx.fillText('EP.' + (G.stage + 1) + '  ' + st.name, 16, 19);
  // film status
  const fx = VW / 2 - 70;
  ctx.save(); ctx.translate(fx, 18);
  ctx.fillStyle = r.film ? BLUE : WHITE; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = r.film ? WHITE : INK;
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 + G.t * (r.film ? 3 : 0); ctx.beginPath(); ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6, 2, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  ctx.font = font(900, 16); ctx.fillStyle = r.film ? BLUE : '#555';
  ctx.fillText(r.film ? '필름 확보!' : '필름을 찾아라', fx + 20, 19);
  ctx.textAlign = 'right'; ctx.font = font(900, 20); ctx.fillStyle = INK;
  ctx.fillText('⏱ ' + r.t.toFixed(2), VW - 120, 19);
  ctx.textAlign = 'left';
  // chase meter
  const mx = VW / 2 - 200, my = TOP + PH * S + 18, mw = 400;
  ctx.font = font(900, 14); ctx.fillStyle = danger > 0.5 ? RED : INK; ctx.textAlign = 'right';
  ctx.fillText('블랙아웃 접근', mx - 14, my);
  ctx.textAlign = 'left';
  ctx.fillStyle = WHITE; ctx.fillRect(mx, my - 7, mw, 14);
  ctx.fillStyle = tone(ctx, 'light'); ctx.fillRect(mx, my - 7, mw, 14);
  ctx.fillStyle = RED; ctx.fillRect(mx, my - 7, mw * danger, 14);
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(mx, my - 7, mw, 14);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(mx + mw * danger, my, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = WHITE; ctx.beginPath(); ctx.arc(mx + mw + 10, my, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.font = font(400, 13); ctx.fillStyle = '#555';
  ctx.fillText('SPACE · 클릭/터치 = 점프    ESC = 편집으로', 16, my);
  ctx.restore();
  muteButton(VW - 52, 4);
  button(VW - 108, 4, 48, 28, '■', () => { if (G.phase === 'run' || G.phase === 'intro') backToEdit('재생을 멈췄어. 칸을 다시 살펴보자.', 'info'); }, { size: 14 });
}
function renderIntro() {
  const k = G.introT / 0.8;
  ctx.save();
  ctx.translate(VW / 2, VH / 2 - 40);
  ctx.rotate(-0.06);
  const sc = 1 + (1 - Math.min(1, k * 3)) * 0.6;
  ctx.scale(sc, sc);
  ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  inkText(ctx, k < 0.45 ? '레디…' : '액션!', 0, 0, 84, WHITE, INK, 14);
  ctx.restore();
}
function renderFailOverlay() {
  const f = G.fail, k = Math.min(1, f.t / 0.25);
  ctx.save();
  ctx.fillStyle = 'rgba(20,20,20,' + (0.35 * k) + ')'; ctx.fillRect(0, 0, VW, VH);
  ctx.translate(VW / 2, VH / 2 - 30); ctx.rotate(-0.1);
  const sc = 2.2 - 1.2 * ease(k);
  ctx.scale(sc, sc);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = WHITE; ctx.strokeStyle = RED; ctx.lineWidth = 8;
  rrect(ctx, -170, -76, 340, 150, 10); ctx.fill(); ctx.stroke();
  inkText(ctx, 'NG!', 0, -22, 78, RED, INK, 8);
  inkText(ctx, FAIL_TITLE[f.reason] || '', 0, 44, 30, INK, null);
  ctx.restore();
  if (f.t > 0.6) {
    ctx.save(); ctx.textAlign = 'center'; ctx.font = font(700, 18); ctx.fillStyle = WHITE;
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.strokeText('편집 화면으로 돌아갑니다 — 클릭하면 바로', VW / 2, VH / 2 + 110);
    ctx.fillText('편집 화면으로 돌아갑니다 — 클릭하면 바로', VW / 2, VH / 2 + 110);
    ctx.restore();
  }
}
function renderWinOverlay() {
  const w = G.win, k = Math.min(1, w.t / 0.4);
  ctx.save();
  ctx.fillStyle = 'rgba(242,239,230,' + (0.55 * k) + ')'; ctx.fillRect(0, 0, VW, VH);
  ctx.translate(VW / 2, 190); ctx.rotate(-0.05);
  ctx.scale(0.6 + 0.4 * ease(k), 0.6 + 0.4 * ease(k));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  inkText(ctx, '상영 성공!', 0, 0, 86, BLUE, INK, 12);
  ctx.restore();
  if (w.t < 0.6) return;
  const bx = VW / 2 - 300, by = 270, bw = 600, bh = 300;
  ctx.save();
  ctx.fillStyle = INK; ctx.fillRect(bx + 8, by + 9, bw, bh);
  ctx.fillStyle = WHITE; ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(bx, by, bw, bh);
  ctx.textBaseline = 'middle';
  const i = G.stage;
  ctx.font = font(900, 24); ctx.fillStyle = INK; ctx.textAlign = 'left';
  ctx.fillText('EP.' + (i + 1) + ' ' + STAGES[i].name, bx + 34, by + 42);
  ctx.font = font(700, 22);
  ctx.fillText('교환 횟수', bx + 34, by + 100); ctx.fillText('완주 시간', bx + 34, by + 150);
  ctx.font = font(900, 26);
  ctx.fillText(w.swaps + '회', bx + 190, by + 100); ctx.fillText(w.time.toFixed(2) + '초', bx + 190, by + 150);
  ctx.font = font(700, 16); ctx.fillStyle = '#555';
  ctx.fillText('최소 기록 ' + save.swaps[i] + '회', bx + 330, by + 100);
  ctx.fillText('최단 기록 ' + fmtTime(save.time[i]), bx + 330, by + 150);
  const badge = (x, y) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.15);
    ctx.fillStyle = RED; rrect(ctx, -30, -13, 60, 26, 5); ctx.fill();
    ctx.font = font(900, 15); ctx.fillStyle = WHITE; ctx.textAlign = 'center'; ctx.fillText('NEW!', 0, 1);
    ctx.restore();
  };
  if (w.newS) badge(bx + 540, by + 100);
  if (w.newT) badge(bx + 540, by + 150);
  ctx.restore();
  const last = i >= STAGES.length - 1;
  button(bx + 30, by + 210, 250, 58, last ? '엔딩 보기 ▶' : '다음 에피소드 ▶', winNext, { primary: true, size: 22 });
  button(bx + 300, by + 210, 130, 58, '다시 도전', () => startStage(i), { size: 18 });
  button(bx + 445, by + 210, 125, 58, '목록', goSelect, { size: 18 });
}
const ENDING = [
  '새벽 5시. 방송탑 꼭대기에서 영사기가 돌기 시작했다.',
  '도시 전체의 스크린에 범인이 증거를 지우던 순간이 비쳤다.',
  '블랙아웃의 붉은 불빛은 아침 햇살 속으로 꺼져 갔다.',
  '큐는 빈 필름 통을 들고 말했다. "오늘의 상영은 여기까지."'
];
function renderEnding() {
  paperBg();
  const t = G.ending;
  ctx.save();
  ctx.fillStyle = INK; ctx.fillRect(90, 70, 1100, 420);
  const gr = ctx.createRadialGradient(640, 520, 50, 640, 400, 700);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(90, 70, 1100, 420);
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2;
  for (let i = 0; i < 30; i++) { const a = Math.PI + i * Math.PI / 29; line(ctx, 640, 490, 640 + Math.cos(a) * 900, 490 + Math.sin(a) * 900); }
  ctx.beginPath(); ctx.rect(90, 70, 1100, 420); ctx.clip();
  drawCue(ctx, 640, 470, 0, false, true, 4);
  drawFilm(ctx, 740, 330, G.t);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.strokeRect(90, 70, 1100, 420);
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ENDING.forEach((s, i) => {
    const a = clamp((t - i * 0.9) / 0.6, 0, 1);
    ctx.globalAlpha = a; ctx.font = font(700, 21); ctx.fillStyle = INK;
    ctx.fillText(s, VW / 2, 530 + i * 34);
  });
  ctx.globalAlpha = clamp((t - 3.8) / 0.6, 0, 1);
  inkText(ctx, 'THE END', VW / 2, 130, 64, WHITE, INK, 10);
  ctx.restore();
  if (t > 2.5) button(VW / 2 - 110, 670, 220, 40, '타이틀로', goTitle, { size: 17 });
}

// ---------------------------------------------------------------- main loop
function render() {
  ctx.setTransform(K, 0, 0, K, 0, 0);
  ctx.imageSmoothingEnabled = true;
  G.ui = [];
  switch (G.screen) {
    case 'title': renderTitle(); break;
    case 'select': renderSelect(); break;
    case 'edit': renderEdit(); break;
    case 'play': renderPlay(); break;
    case 'ending': renderEnding(); break;
  }
  if (G.trans) {
    const k = G.trans.t / G.trans.dur;
    const a = k < 0.5 ? k * 2 : (1 - k) * 2;
    ctx.fillStyle = 'rgba(21,21,21,' + clamp(a, 0, 1).toFixed(3) + ')';
    ctx.fillRect(0, 0, VW, VH);
  }
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  try { update(dt); render(); } catch (e) { console.error(e); }
  requestAnimationFrame(frame);
}

canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  Sfx.init();
  try { canvas.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  const p = toLogical(e);
  G.mouse = p;
  onPress(p);
});
canvas.addEventListener('pointermove', e => { G.mouse = toLogical(e); });
canvas.addEventListener('pointerleave', () => { G.mouse = { x: -1, y: -1 }; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => { Sfx.init(); onKey(e); });
window.addEventListener('resize', resize);
window.addEventListener('blur', () => { if (G.screen === 'play' && G.phase === 'run') backToEdit('화면을 벗어나서 재생을 멈췄어.', 'info'); });

resize();
requestAnimationFrame(frame);

// debug / verification hooks
window.CutChase = { STAGES: STAGES, PANELS: PANELS, buildWorld: buildWorld, createRun: createRun, stepRun: stepRun, solve: solve, G: G };
})();
