import { memo, useId } from 'react';
import GameCharacter from './GameCharacters';
import { SCENE, blobPath, seededRandom } from '../utils/goldMine';

// Hình vẽ của trò chơi "Đào vàng tri thức" (SVG tự vẽ, không dùng hình của
// trò chơi khác): bãi đào nhiều lớp đất có hoá thạch, trạm tời có nhân vật
// của học sinh, cục đá, cục vàng, kim cương và móc kéo.
// Mỗi <svg> dùng 1 tiền tố `p` riêng cho id của gradient (tránh trùng id khi
// trang có nhiều hình cùng lúc).

const W = SCENE.width;
const H = SCENE.height;
const GROUND = 128;
const INK = '#2c313c';
const f1 = (n) => Number(n).toFixed(1);

export function useSvgPrefix(base = 'gm') {
  return base + useId().replace(/[^a-zA-Z0-9_-]/g, '');
}

export function GoldDefs({ p }) {
  return (
    <defs>
      <radialGradient id={`${p}-rock`} cx="0.36" cy="0.3" r="0.8">
        <stop offset="0" stopColor="#dfe2e8" />
        <stop offset="0.55" stopColor="#9da3ae" />
        <stop offset="1" stopColor="#686e7b" />
      </radialGradient>
      <radialGradient id={`${p}-gold`} cx="0.35" cy="0.3" r="0.85">
        <stop offset="0" stopColor="#fffbd6" />
        <stop offset="0.3" stopColor="#ffe25c" />
        <stop offset="0.72" stopColor="#f5b417" />
        <stop offset="1" stopColor="#c98600" />
      </radialGradient>
      <linearGradient id={`${p}-gem`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#f4feff" />
        <stop offset="0.45" stopColor="#9fe6ff" />
        <stop offset="1" stopColor="#3aa3e6" />
      </linearGradient>
      <linearGradient id={`${p}-sky`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#9fd6ff" />
        <stop offset="1" stopColor="#e4f5ff" />
      </linearGradient>
      <linearGradient id={`${p}-sky-night`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#0b1238" />
        <stop offset="1" stopColor="#2d3375" />
      </linearGradient>
      <mask id={`${p}-crescent`}>
        <rect x="0" y="0" width="960" height="140" fill="#fff" />
        <circle cx="92" cy="40" r="19" fill="#000" />
      </mask>
      <linearGradient id={`${p}-wood`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#c07f43" />
        <stop offset="1" stopColor="#8b5326" />
      </linearGradient>
      <radialGradient id={`${p}-sun`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0.55" stopColor="#ffe066" />
        <stop offset="1" stopColor="#ffe066" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

// ---------- Vật trong bãi đào ----------

function star4(x, y, k) {
  return `M${f1(x)} ${f1(y - k)} Q${f1(x)} ${f1(y)} ${f1(x + k)} ${f1(y)} Q${f1(x)} ${f1(y)} ${f1(x)} ${f1(y + k)} Q${f1(x)} ${f1(y)} ${f1(x - k)} ${f1(y)} Q${f1(x)} ${f1(y)} ${f1(x)} ${f1(y - k)}Z`;
}

function Rock({ r, seed, p }) {
  const rand = seededRandom(seed + 7);
  const outline = blobPath(r, seed, 8, 0.14, 0.8);
  const cx = (rand() - 0.5) * r * 0.4;
  const crack = `M${f1(cx)} ${f1(-r * 0.62)} l${f1(r * 0.12)} ${f1(r * 0.28)} l${f1(-r * 0.12)} ${f1(r * 0.2)} l${f1(r * 0.18)} ${f1(r * 0.22)}`;
  const specks = Array.from({ length: 4 }, () => [(rand() - 0.5) * r * 1.1, (rand() - 0.2) * r * 0.8, 0.8 + rand() * 1.4]);
  return (
    <g>
      <path d={outline} fill={`url(#${p}-rock)`} stroke="#4a505c" strokeWidth="2" strokeLinejoin="round" />
      <path d={crack} fill="none" stroke="#575d69" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.75" />
      {specks.map(([x, y, s], i) => <circle key={i} cx={f1(x)} cy={f1(y)} r={f1(s)} fill="#5f6572" opacity="0.45" />)}
      <ellipse cx={f1(-r * 0.32)} cy={f1(-r * 0.34)} rx={f1(r * 0.3)} ry={f1(r * 0.13)} fill="#ffffff" opacity="0.4" transform={`rotate(-18 ${f1(-r * 0.32)} ${f1(-r * 0.34)})`} />
    </g>
  );
}

function Nugget({ r, seed, p, big }) {
  const rand = seededRandom(seed + 3);
  const outline = blobPath(r, seed, big ? 12 : 9, big ? 0.2 : 0.17, 0.84);
  const lumps = Array.from({ length: big ? 4 : 2 }, () => [(rand() - 0.5) * r * 0.9, (rand() - 0.5) * r * 0.6, r * (0.14 + rand() * 0.12)]);
  return (
    <g>
      <path d={outline} fill={`url(#${p}-gold)`} stroke="#a86a00" strokeWidth={big ? 2.4 : 2} strokeLinejoin="round" />
      {lumps.map(([x, y, s], i) => <circle key={i} cx={f1(x)} cy={f1(y)} r={f1(s)} fill="#fff0a0" opacity="0.5" />)}
      <path d={`M${f1(-r * 0.45)} ${f1(r * 0.12)} q${f1(r * 0.16)} ${f1(r * 0.18)} ${f1(r * 0.4)} ${f1(r * 0.1)}`} fill="none" stroke="#c98600" strokeWidth="1.6" strokeLinecap="round" opacity="0.75" />
      {big && <path d={`M${f1(r * 0.12)} ${f1(r * 0.3)} q${f1(r * 0.14)} ${f1(-r * 0.12)} ${f1(r * 0.34)} ${f1(-r * 0.02)}`} fill="none" stroke="#c98600" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />}
      <ellipse cx={f1(-r * 0.34)} cy={f1(-r * 0.3)} rx={f1(r * 0.24)} ry={f1(r * 0.12)} fill="#ffffff" opacity="0.8" transform={`rotate(-25 ${f1(-r * 0.34)} ${f1(-r * 0.3)})`} />
      <circle cx={f1(r * 0.3)} cy={f1(-r * 0.36)} r={f1(Math.max(1.6, r * 0.07))} fill="#ffffff" opacity="0.9" />
    </g>
  );
}

function Diamond({ r, p }) {
  const s = r * 1.3;
  const pts = (list) => list.map(([x, y]) => `${f1(x * s)},${f1(y * s)}`).join(' ');
  return (
    <g>
      <circle r={f1(s * 1.2)} fill="#c7f2ff" opacity="0.35" className="gm-gem-glow" />
      <polygon points={pts([[-0.55, -0.62], [0.55, -0.62], [1, -0.12], [0, 1], [-1, -0.12]])} fill={`url(#${p}-gem)`} stroke="#1f6fae" strokeWidth="1.8" strokeLinejoin="round" />
      <polygon points={pts([[-0.55, -0.62], [-0.28, -0.12], [-1, -0.12]])} fill="#ffffff" opacity="0.6" />
      <polyline points={pts([[-1, -0.12], [1, -0.12]])} fill="none" stroke="#1f6fae" strokeWidth="1.1" opacity="0.8" />
      <polyline points={pts([[-0.55, -0.62], [-0.28, -0.12], [0, -0.62], [0.28, -0.12], [0.55, -0.62]])} fill="none" stroke="#1f6fae" strokeWidth="1.1" strokeLinejoin="round" opacity="0.8" />
      <polyline points={pts([[-0.28, -0.12], [0, 1], [0.28, -0.12]])} fill="none" stroke="#1f6fae" strokeWidth="1.1" strokeLinejoin="round" opacity="0.55" />
      <path className="gm-twinkle" d={star4(s * 0.9, -s * 0.78, s * 0.45)} fill="#ffffff" />
    </g>
  );
}

// item: { kind, r, seed } - vẽ quanh tâm (0, 0).
export const ItemArt = memo(function ItemArt({ kind, r, seed, p }) {
  if (kind === 'diamond') return <Diamond r={r} p={p} />;
  if (kind === 'rock') return <Rock r={r} seed={seed} p={p} />;
  return <Nugget r={r} seed={seed} p={p} big={kind === 'big-gold'} />;
});

const ICON = {
  rock: { r: 15, seed: 21 },
  gold: { r: 12.5, seed: 9 },
  'big-gold': { r: 16, seed: 14 },
  diamond: { r: 11, seed: 1 },
};

// Biểu tượng nhỏ của 1 loại vật (chú thích, thể lệ, hộp câu hỏi).
export function ItemIcon({ kind, size = 32, className = '' }) {
  const p = useSvgPrefix('gi');
  const spec = ICON[kind] || ICON.gold;
  return (
    <svg className={`gm-icon${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="-20 -20 40 40" aria-hidden="true" focusable="false">
      <GoldDefs p={p} />
      <ItemArt kind={kind} r={spec.r} seed={spec.seed} p={p} />
    </svg>
  );
}

// ---------- Móc kéo ----------

const LEFT_JAW = 'M-2 9 C-15 12 -17 25 -7 31';
const RIGHT_JAW = 'M2 9 C15 12 17 25 7 31';

// Vẽ trong hệ toạ độ của móc: đầu dây ở (0, 0), móc hướng xuống (+y).
export function Claw({ open }) {
  const a = open ? 28 : 6;
  return (
    <g className="gm-claw">
      <g transform={`rotate(${a} 0 9)`}>
        <path d={LEFT_JAW} fill="none" stroke={INK} strokeWidth="6.5" strokeLinecap="round" />
        <path d={LEFT_JAW} fill="none" stroke="#c6ccd6" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g transform={`rotate(${-a} 0 9)`}>
        <path d={RIGHT_JAW} fill="none" stroke={INK} strokeWidth="6.5" strokeLinecap="round" />
        <path d={RIGHT_JAW} fill="none" stroke="#c6ccd6" strokeWidth="3" strokeLinecap="round" />
      </g>
      <rect x="-5.5" y="-3" width="11" height="10" rx="3" fill="#636b7b" stroke={INK} strokeWidth="1.8" />
      <circle cx="0" cy="9" r="4.8" fill="#aab1be" stroke={INK} strokeWidth="1.8" />
    </g>
  );
}

// ---------- Trạm tời trên mặt đất ----------

export const Station = memo(function Station({ characterId, mood, reeling, p }) {
  const x = SCENE.pivotX;
  const sy = SCENE.pivotY - 16; // tâm trục cuốn dây
  const spokes = [0, 60, 120].map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return `M${f1(x - Math.cos(rad) * 15)} ${f1(sy - Math.sin(rad) * 15)} L${f1(x + Math.cos(rad) * 15)} ${f1(sy + Math.sin(rad) * 15)}`;
  }).join(' ');
  return (
    <g className={`gm-station${reeling ? ' is-reeling' : ''}`}>
      {/* Xe goòng chở vàng bên trái */}
      <g transform={`translate(${x - 150} ${GROUND - 40})`}>
        <circle cx="12" cy="20" r="5" fill="#d6a64e" stroke="#8a5a12" strokeWidth="1.6" />
        <circle cx="24" cy="16" r="6.5" fill="#ffd23f" stroke="#a86a00" strokeWidth="1.6" />
        <circle cx="38" cy="19" r="5.5" fill="#f5b417" stroke="#a86a00" strokeWidth="1.6" />
        <circle cx="50" cy="20" r="4.5" fill="#b8bec9" stroke="#4a505c" strokeWidth="1.6" />
        <path d="M0 20 H64 L58 34 H6 Z" fill="#7d8796" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M6 26 H58" stroke="#5c6573" strokeWidth="1.6" />
        <circle cx="16" cy="36" r="5" fill="#4a505c" stroke={INK} strokeWidth="2" />
        <circle cx="48" cy="36" r="5" fill="#4a505c" stroke={INK} strokeWidth="2" />
      </g>
      {/* Khung gỗ chữ A */}
      <path d={`M${x - 44} ${GROUND + 2} L${x - 12} ${sy - 18} M${x + 44} ${GROUND + 2} L${x + 12} ${sy - 18}`} stroke={`url(#${p}-wood)`} strokeWidth="10" strokeLinecap="round" />
      <path d={`M${x - 44} ${GROUND + 2} L${x - 12} ${sy - 18} M${x + 44} ${GROUND + 2} L${x + 12} ${sy - 18}`} fill="none" stroke="#6b3f1c" strokeWidth="1.6" strokeLinecap="round" opacity="0.6" />
      <path d={`M${x - 34} ${GROUND - 20} H${x + 34}`} stroke="#8b5326" strokeWidth="6" strokeLinecap="round" />
      <path d={`M${x - 18} ${sy - 20} H${x + 18}`} stroke="#6b3f1c" strokeWidth="7" strokeLinecap="round" />
      {/* Trục cuốn dây (quay khi đang thả / kéo móc) */}
      <circle cx={x} cy={sy} r="18" fill="#6b7280" stroke={INK} strokeWidth="2.4" />
      <g className="gm-spool">
        <circle cx={x} cy={sy} r="12" fill="#c9a26a" stroke="#7a4f22" strokeWidth="2" />
        <path d={spokes} stroke="#7a4f22" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <circle cx={x} cy={sy} r="3.2" fill={INK} />
      {/* Tay quay */}
      <path d={`M${x + 18} ${sy} h12 v12`} fill="none" stroke={INK} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x={x + 26} y={sy + 10} width="8" height="12" rx="3" fill="#e5484d" stroke={INK} strokeWidth="1.8" />
      {/* Nhân vật của học sinh đứng cạnh tời */}
      <g transform={`translate(${x + 42} ${GROUND - 72})`}>
        <GameCharacter id={characterId} mood={mood} size={68} decorative />
      </g>
    </g>
  );
});

// ---------- Nền: bầu trời, mặt đất, các lớp đất, hoá thạch ----------

function bandPath(y0, seed) {
  const rand = seededRandom(seed);
  const seg = 6;
  const w = W / seg;
  let d = `M0 ${y0}`;
  for (let i = 0; i < seg; i += 1) {
    d += ` Q${f1(w * i + w / 2)} ${f1(y0 + (rand() - 0.5) * 26)} ${f1(w * (i + 1))} ${f1(y0 + (rand() - 0.5) * 8)}`;
  }
  return `${d} V${H} H0Z`;
}

function spiral(cx, cy, turns, step) {
  let d = '';
  for (let i = 0; i <= turns * 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    const rr = 1.5 + (step * a) / (Math.PI * 2);
    d += `${i ? ' L' : 'M'}${f1(cx + Math.cos(a) * rr)} ${f1(cy + Math.sin(a) * rr)}`;
  }
  return d;
}

const LAYERS = [
  { y: GROUND + 2, seed: 3, fill: '#f1d59d' },
  { y: 214, seed: 11, fill: '#e7bf7d' },
  { y: 320, seed: 23, fill: '#d8a465' },
  { y: 430, seed: 37, fill: '#c68c50' },
];

// night: màn chẵn trời tối (trăng, sao), màn lẻ trời sáng.
export const SceneBackground = memo(function SceneBackground({ p, night = false }) {
  const rand = seededRandom(2026);
  const pebbles = Array.from({ length: 46 }, () => ({
    x: rand() * W,
    y: GROUND + 22 + rand() * (H - GROUND - 30),
    rx: 2 + rand() * 5,
    ry: 1.5 + rand() * 3,
    light: rand() > 0.6,
  }));
  const fossil = 'rgba(105, 60, 22, 0.3)';
  return (
    <g className="gm-bg">
      <rect width={W} height={GROUND + 6} fill={`url(#${p}-sky${night ? '-night' : ''})`} />
      {night ? (
        <>
          {[[150, 30], [260, 70], [340, 24], [610, 40], [700, 80], [860, 30], [920, 66], [420, 90], [520, 18], [40, 96]].map(([x, y]) => (
            <circle key={`${x}-${y}`} className="rc-star" cx={x} cy={y} r="1.6" fill="#fffbe0" />
          ))}
          <circle cx="78" cy="48" r="22" fill="#fff4c9" mask={`url(#${p}-crescent)`} />
        </>
      ) : (
        <>
          <circle cx="78" cy="48" r="40" fill={`url(#${p}-sun)`} opacity="0.7" />
          <circle cx="78" cy="48" r="21" fill="#ffd84d" stroke="#f2b705" strokeWidth="2" />
        </>
      )}
      <g className="gm-cloud is-a" fill="#ffffff" opacity={night ? 0.25 : 0.92}>
        <ellipse cx="236" cy="44" rx="34" ry="13" />
        <ellipse cx="258" cy="35" rx="20" ry="14" />
        <ellipse cx="216" cy="38" rx="15" ry="11" />
      </g>
      <g className="gm-cloud is-b" fill="#ffffff" opacity={night ? 0.2 : 0.85}>
        <ellipse cx="770" cy="36" rx="38" ry="12" />
        <ellipse cx="790" cy="27" rx="21" ry="13" />
        <ellipse cx="748" cy="30" rx="16" ry="10" />
      </g>
      <path d={`M0 ${GROUND} Q110 88 240 118 T520 116 T790 106 T${W} 116 V${GROUND + 6} H0Z`} fill={night ? '#2e5a45' : '#bde3a3'} />

      {LAYERS.map((l) => <path key={l.y} d={bandPath(l.y, l.seed)} fill={l.fill} />)}
      {pebbles.map((pb, i) => (
        <ellipse key={i} cx={f1(pb.x)} cy={f1(pb.y)} rx={f1(pb.rx)} ry={f1(pb.ry)} fill={pb.light ? 'rgba(255,255,255,0.28)' : 'rgba(110,64,24,0.2)'} />
      ))}

      {/* Hoá thạch mờ làm nền: cúc đá, lá dương xỉ, cá, vỏ ốc */}
      <g fill="none" stroke={fossil} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={spiral(96, 494, 3, 5.2)} />
        <circle cx="96" cy="494" r="19" />
        <path d="M150 262 q34 -26 70 -6 q-34 26 -70 6 Z M150 262 L224 256 M170 258 l10 -12 M186 257 l10 -12 M202 256 l9 -10 M170 260 l12 9 M186 259 l11 9 M202 258 l9 8" />
        <path d="M818 300 h76 M832 300 l-8 -12 M846 300 l-6 -14 M860 300 l-5 -14 M874 300 l-4 -12 M832 300 l-8 12 M846 300 l-6 14 M860 300 l-5 14 M874 300 l-4 12 M894 300 l14 -11 v22 z M818 300 l-12 -8 q-8 8 0 16 z" />
        <path d="M690 516 q14 -26 30 0 z M694 512 l8 -14 M702 516 l3 -18 M712 514 l-2 -16" />
      </g>

      {/* Mặt đất có cỏ và rễ cây */}
      <g fill="none" stroke="rgba(120,74,30,0.45)" strokeWidth="1.6" strokeLinecap="round">
        <path d="M120 134 q-4 14 4 24 q6 8 0 18" />
        <path d="M330 134 q6 12 -2 22" />
        <path d="M640 134 q-6 16 4 26 q4 6 -2 12" />
        <path d="M860 134 q5 12 -3 20" />
      </g>
      <path d={`M0 ${GROUND - 6} Q80 ${GROUND - 12} 160 ${GROUND - 6} T320 ${GROUND - 6} T480 ${GROUND - 7} T640 ${GROUND - 6} T800 ${GROUND - 6} T${W} ${GROUND - 6} V${GROUND + 6} Q${W - 80} ${GROUND + 10} ${W - 160} ${GROUND + 6} T${W - 320} ${GROUND + 6} T${W - 480} ${GROUND + 7} T${W - 640} ${GROUND + 6} T${W - 800} ${GROUND + 6} T0 ${GROUND + 6} Z`} fill="#8fd36e" stroke="#5fae48" strokeWidth="2" />
          {night && <rect x="0" y={GROUND} width={W} height={H - GROUND} fill="#0b1238" opacity="0.22" />}
    </g>
  );
});

// ---------- Hình minh hoạ ở sảnh trò chơi ----------

const PREVIEW_ITEMS = [
  { id: 'a', kind: 'big-gold', x: 232, y: 430, r: 38, seed: 11 },
  { id: 'b', kind: 'rock', x: 660, y: 296, r: 27, seed: 5 },
  { id: 'c', kind: 'gold', x: 372, y: 262, r: 17, seed: 9 },
  { id: 'd', kind: 'diamond', x: 772, y: 474, r: 14, seed: 2 },
  { id: 'e', kind: 'gold', x: 868, y: 372, r: 16, seed: 4 },
  { id: 'f', kind: 'rock', x: 118, y: 330, r: 24, seed: 8 },
  { id: 'g', kind: 'big-gold', x: 560, y: 470, r: 35, seed: 31 },
];

export function GoldMinePreview({ characterId }) {
  const p = useSvgPrefix('gp');
  const angle = 0.5; // radian - móc đang đưa sang phải
  const len = 168;
  const ex = SCENE.pivotX + Math.sin(angle) * len;
  const ey = SCENE.pivotY + Math.cos(angle) * len;
  return (
    <svg className="gm-preview" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <GoldDefs p={p} />
      <SceneBackground p={p} />
      <Station characterId={characterId} mood="happy" reeling p={p} />
      {PREVIEW_ITEMS.map((it) => (
        <g key={it.id} transform={`translate(${it.x} ${it.y})`}>
          <ItemArt kind={it.kind} r={it.r} seed={it.seed} p={p} />
        </g>
      ))}
      <line x1={SCENE.pivotX} y1={SCENE.pivotY} x2={f1(ex)} y2={f1(ey)} className="gm-rope" />
      <g transform={`translate(${f1(ex)} ${f1(ey)}) rotate(${f1((-angle * 180) / Math.PI)})`}>
        <g transform="translate(0 32)"><ItemArt kind="gold" r={18} seed={17} p={p} /></g>
        <Claw open={false} />
      </g>
    </svg>
  );
}
