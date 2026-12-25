import './styles.css';
import { haptic, sfx } from '../../kit/audio';
import {
  type FloatingText,
  type Particle,
  spawnBurst,
  updateAndDrawParticles,
  updateAndDrawTexts,
} from '../../kit/fx';
import { generatePosterDataUrl } from '../../kit/poster';
import { safeGetJson, safeSetJson } from '../../kit/storage';
import type { StationApp, StationContext } from '../../kit/types';
import { type Pt, polygonCentroid, splitPolygonByLine } from './geometry';

interface DessertRound {
  name: string;
  shortName: string;
  targetSmall: number;
  tip: string;
  baseColor: string;
  topColor: string;
  edgeColor: string;
  crumbColor: string;
  seedColor: string;
  /** Normalized polygon vertices centered at 0,0 in roughly [-1, 1] */
  shape: Pt[];
  pattern: 'strawberry' | 'matcha' | 'mango' | 'taro' | 'caramel';
}

interface RoundRecord {
  shortName: string;
  targetSmall: number;
  actualSmall: number;
  actualLarge: number;
  error: number;
  grade: string;
}

interface SavedBest {
  bestAvgError: number | null;
}

const SAVE_KEY = 'station_perfect_slice_v1';

const ROUNDS: DessertRound[] = [
  {
    name: '草莓生乳方糕',
    shortName: '草莓方糕',
    targetSmall: 50,
    tip: '一刀均分，强迫症第一关',
    baseColor: '#FFE0E6',
    topColor: '#FFF5F7',
    edgeColor: '#E58E9F',
    crumbColor: '#FF8DA1',
    seedColor: '#D64560',
    pattern: 'strawberry',
    shape: [
      { x: -0.92, y: -0.78 },
      { x: 0.92, y: -0.78 },
      { x: 0.92, y: 0.78 },
      { x: -0.92, y: 0.78 },
    ],
  },
  {
    name: '宇治抹茶豆腐',
    shortName: '抹茶豆腐',
    targetSmall: 40,
    tip: '别切一半，考验眼神偏切 40/60',
    baseColor: '#98C78D',
    topColor: '#C5E6BA',
    edgeColor: '#5B8E50',
    crumbColor: '#6EA860',
    seedColor: '#3C6A34',
    pattern: 'matcha',
    shape: [
      { x: -0.96, y: -0.68 },
      { x: 0.96, y: -0.68 },
      { x: 0.96, y: 0.68 },
      { x: -0.96, y: 0.68 },
    ],
  },
  {
    name: '芒果千层切块',
    shortName: '芒果千层',
    targetSmall: 33,
    tip: '黄金三分之一，稳住别抖',
    baseColor: '#FFD166',
    topColor: '#FFF0B3',
    edgeColor: '#E09A1F',
    crumbColor: '#F4A236',
    seedColor: '#C97B0E',
    pattern: 'mango',
    shape: [
      { x: -0.82, y: -0.85 },
      { x: 0.86, y: -0.82 },
      { x: 0.98, y: 0.76 },
      { x: -0.98, y: 0.78 },
    ],
  },
  {
    name: '香芋芝士布丁',
    shortName: '香芋布丁',
    targetSmall: 25,
    tip: '切掉四分之一边角，敢不敢下刀',
    baseColor: '#C7B8EA',
    topColor: '#EBE4FA',
    edgeColor: '#826CB8',
    crumbColor: '#A28CD6',
    seedColor: '#654F99',
    pattern: 'taro',
    shape: [
      { x: -0.46, y: -0.9 },
      { x: 0.46, y: -0.9 },
      { x: 0.94, y: -0.35 },
      { x: 0.94, y: 0.35 },
      { x: 0.46, y: 0.9 },
      { x: -0.46, y: 0.9 },
      { x: -0.94, y: 0.35 },
      { x: -0.94, y: -0.35 },
    ],
  },
  {
    name: '焦糖双色斜塔',
    shortName: '焦糖斜塔',
    targetSmall: 50,
    tip: '终局斜置不规则形，找准视觉重心',
    baseColor: '#F1C27D',
    topColor: '#FFE5B4',
    edgeColor: '#A86228',
    crumbColor: '#D6893D',
    seedColor: '#7C4215',
    pattern: 'caramel',
    shape: [
      { x: -0.15, y: -0.96 },
      { x: 0.84, y: -0.52 },
      { x: 0.96, y: 0.32 },
      { x: 0.25, y: 0.94 },
      { x: -0.78, y: 0.62 },
      { x: -0.92, y: -0.28 },
    ],
  },
];

function gradeCut(err: number): { label: string; stamp: string; color: string } {
  if (err <= 0.4) return { label: '神刀！', stamp: '封神', color: '#2D9B7E' };
  if (err <= 1.5) return { label: '超准！', stamp: '精准', color: '#2D9B7E' };
  if (err <= 3.5) return { label: '不错哟', stamp: '合格', color: '#D9822B' };
  if (err <= 7.0) return { label: '稍微偏了', stamp: '手抖', color: '#D94136' };
  return { label: '切歪啦', stamp: '重练', color: '#D94136' };
}

function getCertificate(avgError: number): {
  title: string;
  stamp: string;
  comment: string;
} {
  if (avgError <= 1.0) {
    return {
      title: '米其林无情刀神',
      stamp: '神级刀工',
      comment: '眼睛自带游标卡尺！甜品师看了你都得连夜递菜刀。',
    };
  }
  if (avgError <= 2.3) {
    return {
      title: '强迫症精算大师',
      stamp: '极其丝滑',
      comment: '切蛋糕永远不会被朋友吐槽不公平，稳得一批。',
    };
  }
  if (avgError <= 4.2) {
    return {
      title: '稳健切糕侠',
      stamp: '手感不错',
      comment: '偶尔差一点点，但整体非常体面，离封神只差再试一局！',
    };
  }
  return {
    title: '快乐手抖切瓜王',
    stamp: '重在参与',
    comment: '建议把最大那块留给自己，只要心宽，切哪儿都是 50%。',
  };
}

export const perfectSliceApp: StationApp = {
  meta: {
    id: 'slice',
    title: '一刀切准',
    subtitle: '强迫症甜品师',
    accent: '#CF5C36',
    tag: '切甜品',
  },

  mount(ctx: StationContext) {
    const saved = safeGetJson<SavedBest>(SAVE_KEY, { bestAvgError: null });
    ctx.setStageTheme('#FFF6EB', '#3A2A22');

    const root = document.createElement('div');
    root.className = 'ps-root';
    root.innerHTML = `
      <div class="ps-header">
        <div>
          <span class="ps-kicker">强迫症甜品师 · 5 关刀工测验</span>
          <h1 class="ps-title">一刀切准</h1>
        </div>
        <div class="ps-step-pill" id="ps-step-pill">第 1 / ${ROUNDS.length} 刀</div>
      </div>
      <div class="ps-target-card">
        <div class="ps-target-left">
          <span class="ps-dessert-name" id="ps-dessert-name">草莓生乳方糕</span>
          <span class="ps-dessert-tip" id="ps-dessert-tip">一刀均分，强迫症第一关</span>
        </div>
        <div class="ps-target-ratio" id="ps-target-ratio">50 / 50</div>
      </div>
      <div class="ps-stage-wrap">
        <canvas class="ps-canvas" id="ps-canvas"></canvas>
        <div class="ps-toast" id="ps-toast"></div>
      </div>
      <div class="ps-round-dots" id="ps-dots"></div>
      <div class="ps-actions">
        <button type="button" class="ps-btn secondary" id="ps-restart-btn">重头开始</button>
        <button type="button" class="ps-btn primary" id="ps-next-btn" disabled>拖刀切开甜品</button>
      </div>
    `;
    ctx.container.appendChild(root);

    const stepPill = root.querySelector<HTMLDivElement>('#ps-step-pill')!;
    const nameEl = root.querySelector<HTMLSpanElement>('#ps-dessert-name')!;
    const tipEl = root.querySelector<HTMLSpanElement>('#ps-dessert-tip')!;
    const ratioEl = root.querySelector<HTMLDivElement>('#ps-target-ratio')!;
    const toastEl = root.querySelector<HTMLDivElement>('#ps-toast')!;
    const dotsEl = root.querySelector<HTMLDivElement>('#ps-dots')!;
    const canvas = root.querySelector<HTMLCanvasElement>('#ps-canvas')!;
    const restartBtn = root.querySelector<HTMLButtonElement>('#ps-restart-btn')!;
    const nextBtn = root.querySelector<HTMLButtonElement>('#ps-next-btn')!;
    const gctx = canvas.getContext('2d')!;

    let width = 300;
    let height = 340;
    let roundIdx = 0;
    let records: RoundRecord[] = [];
    let isDragging = false;
    let dragStart: Pt | null = null;
    let dragEnd: Pt | null = null;

    // Post-slice animation state
    let sliced = false;
    let sliceResult: {
      sideA: Pt[];
      sideB: Pt[];
      normal: Pt;
      pctA: number;
      pctB: number;
      cutStart: Pt;
      cutEnd: Pt;
      err: number;
      grade: ReturnType<typeof gradeCut>;
    } | null = null;
    let splitAnim = 0;
    let flashAlpha = 0;
    let shakeTime = 0;
    let particles: Particle[] = [];
    let texts: FloatingText[] = [];
    let certBackdrop: HTMLDivElement | null = null;
    let toastTimer = 0;
    let rafId = 0;
    let lastFrame = performance.now();
    let elapsed = 0;

    function showToast(msg: string): void {
      toastEl.textContent = msg;
      toastEl.classList.add('visible');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toastEl.classList.remove('visible'), 1600);
    }

    function getWorldPoly(): Pt[] {
      const round = ROUNDS[roundIdx];
      const cx = width / 2;
      const cy = height / 2 - 4;
      const scale = Math.min(width * 0.31, height * 0.3, 102);
      return round.shape.map((p) => ({
        x: cx + p.x * scale,
        y: cy + p.y * scale,
      }));
    }

    function syncHeader(): void {
      const round = ROUNDS[roundIdx];
      const big = 100 - round.targetSmall;
      stepPill.textContent = `第 ${roundIdx + 1} / ${ROUNDS.length} 刀`;
      nameEl.textContent = round.name;
      tipEl.textContent = round.tip;
      ratioEl.textContent = `${round.targetSmall} / ${big}`;

      dotsEl.innerHTML = '';
      ROUNDS.forEach((_, idx) => {
        const dot = document.createElement('div');
        dot.className = `ps-dot ${idx < records.length ? 'done' : idx === roundIdx ? 'current' : ''}`;
        dotsEl.appendChild(dot);
      });

      if (!sliced) {
        nextBtn.disabled = true;
        nextBtn.textContent = '拖刀切开甜品';
      } else if (roundIdx < ROUNDS.length - 1) {
        nextBtn.disabled = false;
        nextBtn.textContent = '下一块甜品';
      } else {
        nextBtn.disabled = false;
        nextBtn.textContent = '查看刀工证书';
      }
    }

    function closeCert(): void {
      if (certBackdrop) {
        certBackdrop.remove();
        certBackdrop = null;
      }
    }

    function resetAll(): void {
      closeCert();
      roundIdx = 0;
      records = [];
      sliced = false;
      sliceResult = null;
      splitAnim = 0;
      dragStart = null;
      dragEnd = null;
      particles = [];
      texts = [];
      syncHeader();
    }

    function resize(): void {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function showCertificate(): void {
      if (certBackdrop) return;
      sfx.stamp();

      const avgError = records.reduce((s, r) => s + r.error, 0) / Math.max(1, records.length);
      const bestRec = [...records].sort((a, b) => a.error - b.error)[0];
      if (saved.bestAvgError === null || avgError < saved.bestAvgError) {
        saved.bestAvgError = Number(avgError.toFixed(2));
        safeSetJson(SAVE_KEY, saved);
      }

      const cert = getCertificate(avgError);
      const barsHtml = records
        .map((r) => {
          const widthPct = Math.max(10, Math.min(100, 100 - r.error * 7));
          const cls = r.error <= 1.5 ? '' : r.error <= 4 ? 'warn' : 'bad';
          return `
            <div class="ps-bar-row">
              <span>${r.shortName}</span>
              <div class="ps-bar-track"><div class="ps-bar-fill ${cls}" style="width:${widthPct}%"></div></div>
              <span style="text-align:right">±${r.error.toFixed(1)}%</span>
            </div>
          `;
        })
        .join('');

      const backdrop = document.createElement('div');
      backdrop.className = 'ps-cert-backdrop';
      backdrop.innerHTML = `
        <div class="ps-cert-card">
          <div class="ps-cert-stamp">${cert.stamp}</div>
          <span class="ps-cert-tag">甜品店刀工认证书</span>
          <h2 class="ps-cert-title">${cert.title}</h2>
          <p class="ps-cert-comment">${cert.comment}</p>
          <div class="ps-cert-stats">
            <div class="ps-stat-box"><small>平均误差</small><strong>±${avgError.toFixed(1)}%</strong></div>
            <div class="ps-stat-box"><small>最神一刀</small><strong>${bestRec ? `±${bestRec.error.toFixed(1)}%` : '--'}</strong></div>
          </div>
          <div class="ps-bars">${barsHtml}</div>
          <div class="ps-cert-actions">
            <button type="button" class="ps-btn secondary" id="ps-cert-retry">再战一局</button>
            <button type="button" class="ps-btn primary" id="ps-cert-poster">保存证书海报</button>
          </div>
        </div>
      `;

      backdrop.querySelector('#ps-cert-retry')!.addEventListener('click', () => {
        sfx.click();
        resetAll();
      });

      backdrop.querySelector('#ps-cert-poster')!.addEventListener('click', () => {
        sfx.click();
        const url = generatePosterDataUrl({
          kicker: '强迫症甜品师 · 刀工认证',
          title: '一刀切准挑战成绩单',
          headline: cert.title,
          subtitle: `5 刀平均误差 ±${avgError.toFixed(1)}%`,
          stampText: cert.stamp,
          stampColor: '#D94136',
          bgTop: '#FFF3E2',
          bgBottom: '#FFE6CF',
          accent: '#CF5C36',
          ink: '#3A2A22',
          badgeIcon: 'cake',
          stats: [
            { label: '平均误差', value: `±${avgError.toFixed(1)}%`, highlight: true },
            { label: '最神一刀', value: bestRec ? `±${bestRec.error.toFixed(1)}%` : '--' },
            { label: '最佳甜品', value: bestRec ? bestRec.shortName : '--' },
            { label: '历史最佳', value: saved.bestAvgError !== null ? `±${saved.bestAvgError.toFixed(1)}%` : '--' },
          ],
          comment: cert.comment,
          footerCta: '评论区晒出你的平均误差，敢不敢挑战 ±1.0% 以内',
          customDraw: (pctx, x, y, w, h) => {
            const rowH = h / (records.length + 0.6);
            records.forEach((r, idx) => {
              const ry = y + 24 + idx * rowH;
              pctx.fillStyle = '#3A2A22';
              pctx.font = '700 20px "PingFang SC", "Microsoft YaHei", sans-serif';
              pctx.textAlign = 'left';
              pctx.textBaseline = 'middle';
              pctx.fillText(r.shortName, x + 22, ry);

              const tx = x + 130;
              const tw = w - 246;
              pctx.fillStyle = 'rgba(58,42,34,0.12)';
              pctx.fillRect(tx, ry - 7, tw, 14);
              const fillW = Math.max(12, tw * Math.max(0.08, 1 - r.error * 0.08));
              pctx.fillStyle = r.error <= 1.5 ? '#2D9B7E' : r.error <= 4 ? '#D9822B' : '#D94136';
              pctx.fillRect(tx, ry - 7, fillW, 14);

              pctx.textAlign = 'right';
              pctx.fillStyle = '#3A2A22';
              pctx.fillText(`±${r.error.toFixed(1)}%`, x + w - 22, ry);
            });
          },
        });
        ctx.openPosterPreview(url, `perfect-slice-${avgError.toFixed(1)}.png`, '刀工认证书海报');
      });

      certBackdrop = backdrop;
      root.appendChild(backdrop);
    }

    function tracePoly(poly: Pt[]): void {
      if (poly.length === 0) return;
      gctx.beginPath();
      gctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        gctx.lineTo(poly[i].x, poly[i].y);
      }
      gctx.closePath();
    }

    function drawDessertHalf(poly: Pt[], round: DessertRound, offset: Pt, wobble: number, face: 'idle' | 'happy' | 'shock'): void {
      const c = polygonCentroid(poly);
      gctx.save();
      gctx.translate(c.x + offset.x, c.y + offset.y);
      gctx.scale(1 + wobble, 1 - wobble * 0.8);
      gctx.translate(-c.x, -c.y);

      // Soft board shadow
      gctx.save();
      gctx.translate(0, 10);
      tracePoly(poly);
      gctx.fillStyle = 'rgba(58, 42, 34, 0.16)';
      gctx.fill();
      gctx.restore();

      // Side sponge thickness (fake 2.5D extrusion)
      gctx.save();
      gctx.translate(0, 8);
      tracePoly(poly);
      gctx.fillStyle = round.edgeColor;
      gctx.fill();
      gctx.strokeStyle = '#3A2A22';
      gctx.lineWidth = 2.6;
      gctx.stroke();
      gctx.restore();

      // Top face clipped fill + texture details
      gctx.save();
      tracePoly(poly);
      const minY = Math.min(...poly.map((p) => p.y));
      const maxY = Math.max(...poly.map((p) => p.y));
      const grad = gctx.createLinearGradient(0, minY, 0, maxY);
      grad.addColorStop(0, round.topColor);
      grad.addColorStop(1, round.baseColor);
      gctx.fillStyle = grad;
      gctx.fill();
      gctx.clip();

      // Pattern details
      if (round.pattern === 'strawberry') {
        gctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        gctx.fillRect(0, minY + (maxY - minY) * 0.18, width, 14);
        gctx.fillStyle = round.seedColor;
        for (let i = 0; i < 10; i++) {
          const sx = width * 0.24 + (i * 37) % (width * 0.52);
          const sy = minY + 18 + (i * 29) % Math.max(40, maxY - minY - 36);
          gctx.beginPath();
          gctx.ellipse(sx, sy, 2.2, 4, 0.3, 0, Math.PI * 2);
          gctx.fill();
        }
      } else if (round.pattern === 'matcha') {
        gctx.fillStyle = 'rgba(60, 106, 52, 0.16)';
        for (let i = 0; i < 24; i++) {
          const sx = width * 0.2 + (i * 41) % (width * 0.6);
          const sy = minY + 10 + (i * 31) % Math.max(40, maxY - minY - 20);
          gctx.beginPath();
          gctx.arc(sx, sy, 2 + (i % 3), 0, Math.PI * 2);
          gctx.fill();
        }
      } else if (round.pattern === 'mango') {
        gctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        for (let y = minY; y < maxY; y += 26) {
          gctx.fillRect(0, y, width, 9);
        }
      } else if (round.pattern === 'taro') {
        gctx.strokeStyle = 'rgba(101, 79, 153, 0.2)';
        gctx.lineWidth = 6;
        for (let i = -2; i <= 2; i++) {
          gctx.beginPath();
          gctx.arc(width / 2 + i * 24, (minY + maxY) / 2, 48, 0.2, 2.2);
          gctx.stroke();
        }
      } else if (round.pattern === 'caramel') {
        gctx.fillStyle = 'rgba(168, 98, 40, 0.22)';
        gctx.beginPath();
        gctx.ellipse(width / 2, minY + 26, 130, 42, -0.1, 0, Math.PI * 2);
        gctx.fill();
      }

      // Glossy top-left sheen
      gctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      gctx.beginPath();
      gctx.ellipse(width * 0.38, minY + 26, 46, 12, -0.35, 0, Math.PI * 2);
      gctx.fill();
      gctx.restore();

      // Bold chocolate outline
      tracePoly(poly);
      gctx.strokeStyle = '#3A2A22';
      gctx.lineWidth = 3;
      gctx.lineJoin = 'round';
      gctx.stroke();

      // Cute minimalist face before slicing
      if (face === 'idle') {
        const fc = polygonCentroid(poly);
        const bob = Math.sin(elapsed * 3) * 1.5;
        gctx.fillStyle = '#3A2A22';
        gctx.beginPath();
        gctx.arc(fc.x - 16, fc.y + bob, 3.6, 0, Math.PI * 2);
        gctx.arc(fc.x + 16, fc.y + bob, 3.6, 0, Math.PI * 2);
        gctx.fill();
        gctx.fillStyle = 'rgba(232, 102, 114, 0.45)';
        gctx.beginPath();
        gctx.ellipse(fc.x - 24, fc.y + 7 + bob, 6, 3.4, 0, 0, Math.PI * 2);
        gctx.ellipse(fc.x + 24, fc.y + 7 + bob, 6, 3.4, 0, 0, Math.PI * 2);
        gctx.fill();
        gctx.strokeStyle = '#3A2A22';
        gctx.lineWidth = 2.4;
        gctx.lineCap = 'round';
        gctx.beginPath();
        gctx.arc(fc.x, fc.y + 3 + bob, 6, 0.2, Math.PI - 0.2);
        gctx.stroke();
      } else if (face === 'shock') {
        gctx.fillStyle = '#3A2A22';
        gctx.beginPath();
        gctx.arc(c.x, c.y - 16, 2.8, 0, Math.PI * 2);
        gctx.fill();
      }

      gctx.restore();
    }

    function executeCut(p1: Pt, p2: Pt): void {
      const round = ROUNDS[roundIdx];
      const poly = getWorldPoly();
      const split = splitPolygonByLine(poly, p1, p2);
      if (!split.valid) {
        sfx.nope();
        showToast('这一刀没穿过甜品主体，再横划一次～');
        return;
      }

      const pctA = (split.areaA / split.totalArea) * 100;
      const pctB = 100 - pctA;
      const actualSmall = Math.min(pctA, pctB);
      const actualLarge = 100 - actualSmall;
      const err = Math.abs(actualSmall - round.targetSmall);
      const grade = gradeCut(err);

      sliced = true;
      splitAnim = 0;
      flashAlpha = 1;
      shakeTime = 0.09;
      sliceResult = {
        sideA: split.sideA,
        sideB: split.sideB,
        normal: split.normal,
        pctA,
        pctB,
        cutStart: split.cutStart,
        cutEnd: split.cutEnd,
        err,
        grade,
      };

      records.push({
        shortName: round.shortName,
        targetSmall: round.targetSmall,
        actualSmall,
        actualLarge,
        error: err,
        grade: grade.stamp,
      });

      sfx.slice();
      haptic(16);
      if (err <= 1.5) {
        window.setTimeout(() => sfx.perfect(), 110);
      }

      // Crumb burst along the cut seam
      for (let i = 0; i < 4; i++) {
        const t = i / 3;
        const bx = split.cutStart.x + (split.cutEnd.x - split.cutStart.x) * t;
        const by = split.cutStart.y + (split.cutEnd.y - split.cutStart.y) * t;
        spawnBurst(particles, bx, by, err <= 1.5 ? '#FFB703' : round.crumbColor, 5, {
          speed: 145,
          gravity: 340,
          shape: err <= 1.5 ? 'star' : 'circle',
          size: 5,
        });
      }

      texts.push({
        x: width / 2,
        y: Math.max(46, height * 0.16),
        vy: -24,
        text: `${grade.label} 误差 ±${err.toFixed(1)}%`,
        color: grade.color,
        size: 20,
        life: 0,
        maxLife: 1.5,
      });

      syncHeader();
    }

    const toCanvasPt = (e: PointerEvent): Pt => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (sliced) return;
      isDragging = true;
      const pt = toCanvasPt(e);
      dragStart = pt;
      dragEnd = pt;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || sliced) return;
      dragEnd = toCanvasPt(e);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging || sliced) return;
      isDragging = false;
      const end = toCanvasPt(e);
      if (dragStart) {
        executeCut(dragStart, end);
      }
      dragStart = null;
      dragEnd = null;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', () => {
      isDragging = false;
      dragStart = null;
      dragEnd = null;
    });

    restartBtn.addEventListener('click', () => {
      sfx.click();
      resetAll();
    });

    nextBtn.addEventListener('click', () => {
      if (!sliced) return;
      sfx.click();
      if (roundIdx < ROUNDS.length - 1) {
        roundIdx += 1;
        sliced = false;
        sliceResult = null;
        splitAnim = 0;
        syncHeader();
      } else {
        showCertificate();
      }
    });

    function drawWoodenBoard(): void {
      const cx = width / 2;
      const cy = height / 2 - 2;
      const r = Math.min(width, height) * 0.43;

      gctx.save();
      // Shadow
      gctx.beginPath();
      gctx.arc(cx, cy + 10, r, 0, Math.PI * 2);
      gctx.fillStyle = 'rgba(58, 42, 34, 0.14)';
      gctx.fill();

      // Board base
      gctx.beginPath();
      gctx.arc(cx, cy, r, 0, Math.PI * 2);
      const wg = gctx.createRadialGradient(cx - 24, cy - 28, 18, cx, cy, r);
      wg.addColorStop(0, '#F5DEC0');
      wg.addColorStop(1, '#DEC098');
      gctx.fillStyle = wg;
      gctx.fill();
      gctx.strokeStyle = '#9D754A';
      gctx.lineWidth = 3;
      gctx.stroke();

      // Inner groove ring
      gctx.beginPath();
      gctx.arc(cx, cy, r - 11, 0, Math.PI * 2);
      gctx.strokeStyle = 'rgba(157, 117, 74, 0.35)';
      gctx.lineWidth = 2;
      gctx.stroke();

      // Subtle guide text when untouched
      if (!sliced && !isDragging) {
        gctx.fillStyle = 'rgba(58, 42, 34, 0.45)';
        gctx.font = '800 12px "PingFang SC", "Microsoft YaHei", sans-serif';
        gctx.textAlign = 'center';
        gctx.fillText('按住并拖出一道刀线，松手即切', cx, height - 18);
      }
      gctx.restore();
    }

    function drawCutGuide(a: Pt, b: Pt): void {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 6) return;
      const ux = dx / len;
      const uy = dy / len;
      const extA = { x: a.x - ux * 360, y: a.y - uy * 360 };
      const extB = { x: b.x + ux * 360, y: b.y + uy * 360 };

      gctx.save();
      gctx.setLineDash([7, 7]);
      gctx.strokeStyle = 'rgba(207, 92, 54, 0.85)';
      gctx.lineWidth = 2.6;
      gctx.beginPath();
      gctx.moveTo(extA.x, extA.y);
      gctx.lineTo(extB.x, extB.y);
      gctx.stroke();
      gctx.setLineDash([]);

      // Solid blade segment
      gctx.strokeStyle = '#FFFFFF';
      gctx.lineWidth = 4.5;
      gctx.lineCap = 'round';
      gctx.beginPath();
      gctx.moveTo(a.x, a.y);
      gctx.lineTo(b.x, b.y);
      gctx.stroke();
      gctx.strokeStyle = '#3A2A22';
      gctx.lineWidth = 2.2;
      gctx.stroke();

      // Knife tip circle
      gctx.fillStyle = '#CF5C36';
      gctx.beginPath();
      gctx.arc(b.x, b.y, 6, 0, Math.PI * 2);
      gctx.fill();
      gctx.strokeStyle = '#FFFFFF';
      gctx.lineWidth = 2;
      gctx.stroke();
      gctx.restore();
    }

    function drawPercentBadge(x: number, y: number, pct: number, isTargetMatch: boolean): void {
      const text = `${pct.toFixed(1)}%`;
      gctx.save();
      gctx.font = '900 16px "PingFang SC", "Microsoft YaHei", sans-serif';
      const w = gctx.measureText(text).width + 20;
      const h = 30;
      gctx.fillStyle = isTargetMatch ? '#2D9B7E' : '#3A2A22';
      const r = h / 2;
      const bx = x - w / 2;
      const by = y - h / 2;
      gctx.beginPath();
      gctx.moveTo(bx + r, by);
      gctx.lineTo(bx + w - r, by);
      gctx.arc(bx + w - r, by + r, r, -Math.PI / 2, Math.PI / 2);
      gctx.lineTo(bx + r, by + h);
      gctx.arc(bx + r, by + r, r, Math.PI / 2, Math.PI * 1.5);
      gctx.closePath();
      gctx.fill();
      gctx.strokeStyle = '#FFFDF9';
      gctx.lineWidth = 2;
      gctx.stroke();
      gctx.fillStyle = '#FFFDF9';
      gctx.textAlign = 'center';
      gctx.textBaseline = 'middle';
      gctx.fillText(text, x, y + 1);
      gctx.restore();
    }

    function frame(now: number): void {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;
      elapsed += dt;

      gctx.clearRect(0, 0, width, height);
      gctx.save();
      if (shakeTime > 0) {
        shakeTime -= dt;
        gctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
      }

      drawWoodenBoard();

      const round = ROUNDS[roundIdx];
      if (!sliced) {
        drawDessertHalf(getWorldPoly(), round, { x: 0, y: 0 }, 0, 'idle');
        if (isDragging && dragStart && dragEnd) {
          drawCutGuide(dragStart, dragEnd);
        }
      } else if (sliceResult) {
        splitAnim = Math.min(1, splitAnim + dt * 3.4);
        // Spring ease-out for separation & wobble
        const sep = 15 * (1 - Math.pow(1 - splitAnim, 3));
        const wobble = Math.sin(splitAnim * Math.PI * 3.5) * Math.exp(-splitAnim * 3.8) * 0.08;
        const offA = { x: sliceResult.normal.x * sep, y: sliceResult.normal.y * sep };
        const offB = { x: -sliceResult.normal.x * sep, y: -sliceResult.normal.y * sep };

        drawDessertHalf(sliceResult.sideA, round, offA, wobble, 'shock');
        drawDessertHalf(sliceResult.sideB, round, offB, -wobble, 'shock');

        // Flashing blade cut gleam
        if (flashAlpha > 0) {
          flashAlpha = Math.max(0, flashAlpha - dt * 3.2);
          gctx.save();
          gctx.globalAlpha = flashAlpha;
          gctx.strokeStyle = '#FFFFFF';
          gctx.lineWidth = 6;
          gctx.lineCap = 'round';
          gctx.beginPath();
          gctx.moveTo(sliceResult.cutStart.x, sliceResult.cutStart.y);
          gctx.lineTo(sliceResult.cutEnd.x, sliceResult.cutEnd.y);
          gctx.stroke();
          gctx.restore();
        }

        // Exact % badges on both halves
        const cA = polygonCentroid(sliceResult.sideA);
        const cB = polygonCentroid(sliceResult.sideB);
        const isGreat = sliceResult.err <= 1.5;
        drawPercentBadge(cA.x + offA.x, cA.y + offA.y, sliceResult.pctA, isGreat);
        drawPercentBadge(cB.x + offB.x, cB.y + offB.y, sliceResult.pctB, isGreat);
      }

      updateAndDrawParticles(gctx, particles, dt);
      updateAndDrawTexts(gctx, texts, dt);
      gctx.restore();

      rafId = requestAnimationFrame(frame);
    }

    resize();
    syncHeader();
    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    rafId = requestAnimationFrame(frame);

    ctx.onCleanup(() => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.clearTimeout(toastTimer);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      closeCert();
    });
  },
};
