import { BALL_R, CUE_HOME_X, CUE_HOME_Y, TABLE_W } from './physics';

export type TierId = 'casual' | 'ordered' | 'puzzle';

export interface BallSpec {
  order: number;
  x: number;
  y: number;
  color: string;
  accent: string;
  label: string;
  gold?: boolean;
}

export interface PoolLevel {
  id: string;
  tier: TierId;
  tierLabel: string;
  name: string;
  tip: string;
  cueStart?: { x: number; y: number };
  ordered?: boolean;
  shotLimit?: number;
  /** Optional hint preset for recommended spin (purely informational badge) */
  recommendedSpin?: string;
  balls: BallSpec[];
}

export const TIERS: { id: TierId; label: string; desc: string }[] = [
  { id: 'casual', label: '自由解压', desc: '随便打都爽' },
  { id: 'ordered', label: '顺序进阶', desc: '按号依次击打' },
  { id: 'puzzle', label: '一杆残局', desc: '限杆清台挑战' },
];

const PALETTE = [
  { color: '#EE5A42', accent: '#FFF2EE' }, // 1 coral
  { color: '#F4A236', accent: '#FFF8E8' }, // 2 amber
  { color: '#3B78D8', accent: '#EFF5FF' }, // 3 blue
  { color: '#9B6EE0', accent: '#F6F0FF' }, // 4 violet
  { color: '#38B088', accent: '#ECFAF4' }, // 5 emerald
  { color: '#E86A92', accent: '#FFF0F5' }, // 6 pink
  { color: '#E06D3C', accent: '#FFF3EC' }, // 7 rust
];

export const LEVELS: PoolLevel[] = [
  // === Tier 1: Casual (自由解压) ===
  {
    id: 'c1',
    tier: 'casual',
    tierLabel: '自由解压',
    name: '经典开局 · 6球三角',
    tip: '任一位置向后拉杆，黄色力度就能痛快轰散！',
    balls: (() => {
      const cx = TABLE_W / 2;
      const topY = 126;
      const d = BALL_R * 2.08;
      const dy = d * 0.87;
      return [
        { order: 1, x: cx, y: topY + dy * 2, ...PALETTE[0], label: '1' },
        { order: 2, x: cx - d * 0.5, y: topY + dy, ...PALETTE[1], label: '2' },
        { order: 3, x: cx + d * 0.5, y: topY + dy, ...PALETTE[2], label: '3' },
        { order: 4, x: cx - d, y: topY, ...PALETTE[3], label: '4' },
        { order: 8, x: cx, y: topY, color: '#F5B82E', accent: '#FFFCE6', label: '8', gold: true },
        { order: 5, x: cx + d, y: topY, ...PALETTE[4], label: '5' },
      ];
    })(),
  },
  {
    id: 'c2',
    tier: 'casual',
    tierLabel: '自由解压',
    name: '双廊狙击 · 7球通道',
    tip: '两侧正对袋口，顺手试试高低杆走位',
    balls: [
      { order: 1, x: 46, y: 66, ...PALETTE[0], label: '1' },
      { order: 2, x: TABLE_W - 46, y: 66, ...PALETTE[1], label: '2' },
      { order: 3, x: 46, y: 174, ...PALETTE[2], label: '3' },
      { order: 4, x: TABLE_W - 46, y: 174, ...PALETTE[3], label: '4' },
      { order: 8, x: TABLE_W / 2, y: 138, color: '#F5B82E', accent: '#FFFCE6', label: '8', gold: true },
      { order: 5, x: TABLE_W / 2 - 34, y: 98, ...PALETTE[4], label: '5' },
      { order: 6, x: TABLE_W / 2 + 34, y: 98, ...PALETTE[5], label: '6' },
    ],
  },
  {
    id: 'c3',
    tier: 'casual',
    tierLabel: '自由解压',
    name: '一杆爆裂 · 8球菱形',
    tip: '满力红区一杆爆冲，看最多连进几颗！',
    balls: (() => {
      const cx = TABLE_W / 2;
      const cy = 128;
      const d = BALL_R * 2.12;
      return [
        { order: 1, x: cx, y: cy + d * 2, ...PALETTE[0], label: '1' },
        { order: 2, x: cx - d * 0.65, y: cy + d, ...PALETTE[1], label: '2' },
        { order: 3, x: cx + d * 0.65, y: cy + d, ...PALETTE[2], label: '3' },
        { order: 4, x: cx - d * 1.3, y: cy, ...PALETTE[3], label: '4' },
        { order: 8, x: cx, y: cy, color: '#F5B82E', accent: '#FFFCE6', label: '8', gold: true },
        { order: 5, x: cx + d * 1.3, y: cy, ...PALETTE[4], label: '5' },
        { order: 6, x: cx - d * 0.65, y: cy - d, ...PALETTE[5], label: '6' },
        { order: 7, x: cx + d * 0.65, y: cy - d, ...PALETTE[6], label: '7' },
      ];
    })(),
  },

  // === Tier 2: Ordered (顺序进阶) ===
  {
    id: 'o1',
    tier: 'ordered',
    tierLabel: '顺序进阶',
    name: '蛇形顺打 · 1→4号',
    tip: '必须先撞白圈高亮的最小号球，打完 1 再打 2！',
    ordered: true,
    cueStart: { x: 128, y: 344 },
    recommendedSpin: '试试低杆定住母球',
    balls: [
      { order: 1, x: 74, y: 200, ...PALETTE[0], label: '1' },
      { order: 2, x: 186, y: 122, ...PALETTE[1], label: '2' },
      { order: 3, x: 64, y: 78, ...PALETTE[2], label: '3' },
      { order: 4, x: 208, y: 66, ...PALETTE[3], label: '4' },
    ],
  },
  {
    id: 'o2',
    tier: 'ordered',
    tierLabel: '顺序进阶',
    name: '中袋连线 · 1→5号',
    tip: '按 1→2→3→4→5 顺序入袋，善用左下角击点控走位',
    ordered: true,
    cueStart: { x: 128, y: 356 },
    recommendedSpin: '高低杆控线',
    balls: [
      { order: 1, x: 52, y: 224, ...PALETTE[0], label: '1' },
      { order: 2, x: 204, y: 210, ...PALETTE[1], label: '2' },
      { order: 3, x: 128, y: 146, ...PALETTE[2], label: '3' },
      { order: 4, x: 58, y: 72, ...PALETTE[3], label: '4' },
      { order: 5, x: 202, y: 72, ...PALETTE[4], label: '5' },
    ],
  },
  {
    id: 'o3',
    tier: 'ordered',
    tierLabel: '顺序进阶',
    name: '绕障收官 · 1→6号',
    tip: '先清外圈再收金球 6，错碰会提示犯规并退回！',
    ordered: true,
    cueStart: { x: CUE_HOME_X, y: CUE_HOME_Y },
    recommendedSpin: '左右塞绕库',
    balls: [
      { order: 1, x: 48, y: 126, ...PALETTE[0], label: '1' },
      { order: 2, x: 208, y: 126, ...PALETTE[1], label: '2' },
      { order: 3, x: 48, y: 282, ...PALETTE[2], label: '3' },
      { order: 4, x: 208, y: 282, ...PALETTE[3], label: '4' },
      { order: 5, x: 128, y: 112, ...PALETTE[4], label: '5' },
      { order: 6, x: 128, y: 58, color: '#F5B82E', accent: '#FFFCE6', label: '6', gold: true },
    ],
  },

  // === Tier 3: Puzzle (一杆残局) ===
  {
    id: 'p1',
    tier: 'puzzle',
    tierLabel: '一杆残局',
    name: '对称双响 · 限 1 杆',
    tip: '直撞两球正中缝，约黄/红区力度一杆双落顶角！',
    shotLimit: 1,
    cueStart: { x: 128, y: 326 },
    recommendedSpin: '中杆 / 微高杆',
    balls: [
      { order: 1, x: 128 - 11.05, y: 170, ...PALETTE[0], label: '1' },
      { order: 2, x: 128 + 11.05, y: 170, color: '#F5B82E', accent: '#FFFCE6', label: '2', gold: true },
    ],
  },
  {
    id: 'p2',
    tier: 'puzzle',
    tierLabel: '一杆残局',
    name: '右塞解球 · 限 1 杆',
    tip: '打开左下击点拉满【右塞】，垂直打顶库弹进右侧中袋！',
    shotLimit: 1,
    cueStart: { x: 128, y: 290 },
    recommendedSpin: '必须加右塞',
    balls: [
      { order: 1, x: 214, y: 174, color: '#F5B82E', accent: '#FFFCE6', label: '8', gold: true },
    ],
  },
  {
    id: 'p3',
    tier: 'puzzle',
    tierLabel: '一杆残局',
    name: '高低缩杆 · 限 2 杆',
    tip: '先送 1 号入顶左袋，善用【低杆】拉回或【高杆】走位接 2 号！',
    shotLimit: 2,
    cueStart: { x: 128, y: 312 },
    recommendedSpin: '第 1 杆试低杆缩球',
    balls: [
      { order: 1, x: 56, y: 74, ...PALETTE[0], label: '1' },
      { order: 2, x: 204, y: 334, color: '#F5B82E', accent: '#FFFCE6', label: '2', gold: true },
    ],
  },
];
