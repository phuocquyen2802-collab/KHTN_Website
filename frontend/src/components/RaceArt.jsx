import { memo } from 'react';
import { RACE_SCENE, RACE_LEVELS } from '../utils/raceGame';
import { blobPath, seededRandom } from '../utils/goldMine';

// Hình vẽ trò chơi "Đường đua Khoa học" (SVG tự vẽ): bầu trời ngày / đêm,
// núi đồi trôi chậm hơn đường chạy (cảm giác xa gần), đường chạy có vạch,
// 10 loại chướng ngại vật vẽ to nhỏ theo 4 mức độ, cổng về đích.
// Các lớp nền vẽ 2 lần liền nhau (rộng 2 x 960) để trò chơi dịch chuyển lặp vô tận.

const W = RACE_SCENE.width;
const H = RACE_SCENE.height;
const INK = '#2c313c';
const f1 = (n) => Number(n).toFixed(1);

const PALETTE = {
  day: {
    sky: ['#79c6ff', '#e2f4ff'], mountain: '#a9b8e8', mountainShade: '#8e9fd6', hill: '#8fd16a',
    hillShade: '#6fbf52', tree: '#3f9a4a', trunk: '#8b5a2b', grass: '#7cc95b', track: '#e07a5f',
    trackEdge: '#c8634a', line: '#ffffff',
  },
  night: {
    sky: ['#0b1238', '#2d3375'], mountain: '#2c2f66', mountainShade: '#23265a', hill: '#24503f',
    hillShade: '#1c4033', tree: '#163a2c', trunk: '#3d2a1a', grass: '#2b5a3a', track: '#7d3f38',
    trackEdge: '#5f2d29', line: '#d8dcff',
  },
};

export function RaceDefs({ p }) {
  return (
    <defs>
      {['day', 'night'].map((mode) => (
        <linearGradient key={mode} id={`${p}-sky-${mode}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={PALETTE[mode].sky[0]} />
          <stop offset="1" stopColor={PALETTE[mode].sky[1]} />
        </linearGradient>
      ))}
      <radialGradient id={`${p}-glow`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0.5" stopColor="#ffe066" />
        <stop offset="1" stopColor="#ffe066" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${p}-moonglow`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0.45" stopColor="#fff7d6" stopOpacity="0.55" />
        <stop offset="1" stopColor="#fff7d6" stopOpacity="0" />
      </radialGradient>
      <mask id={`${p}-crescent`}>
        <rect x="0" y="0" width={W} height={H} fill="#fff" />
        <circle cx="836" cy="58" r="27" fill="#000" />
      </mask>
      <radialGradient id={`${p}-rock`} cx="0.36" cy="0.3" r="0.8">
        <stop offset="0" stopColor="#dfe2e8" />
        <stop offset="0.55" stopColor="#9da3ae" />
        <stop offset="1" stopColor="#686e7b" />
      </radialGradient>
    </defs>
  );
}

// Lặp 2 lần theo chiều ngang để dịch chuyển vô tận.
function Tile({ children }) {
  return (
    <>
      <g>{children}</g>
      <g transform={`translate(${W} 0)`}>{children}</g>
    </>
  );
}

const MOUNTAINS = `M0 262 L70 196 L140 236 L220 150 L300 226 L380 176 L460 244 L560 160 L650 232 L740 186 L830 240 L900 200 L${W} 262 V300 H0 Z`;
const HILLS = `M0 300 Q80 258 160 288 T320 284 T480 290 T640 280 T800 292 T${W} 300 V330 H0 Z`;
const TREES = [70, 200, 330, 470, 610, 750, 880];

export const SkyLayer = memo(function SkyLayer({ p, night }) {
  const rand = seededRandom(night ? 77 : 7);
  const stars = night ? Array.from({ length: 36 }, (_, i) => ({
    x: rand() * W, y: rand() * 210, r: 0.8 + rand() * 1.6, delay: (i % 7) * 0.4,
  })) : [];
  return (
    <g className={`rc-sky${night ? ' is-night' : ''}`}>
      <rect width={W} height={H} fill={`url(#${p}-sky-${night ? 'night' : 'day'})`} />
      {night ? (
        <>
          {stars.map((s, i) => (
            <circle key={i} className="rc-star" cx={f1(s.x)} cy={f1(s.y)} r={f1(s.r)} fill="#fffbe0" style={{ animationDelay: `${s.delay}s` }} />
          ))}
          <circle cx="820" cy="70" r="62" fill={`url(#${p}-moonglow)`} />
          <circle cx="820" cy="70" r="30" fill="#fff4c9" mask={`url(#${p}-crescent)`} />
        </>
      ) : (
        <>
          <circle cx="820" cy="72" r="58" fill={`url(#${p}-glow)`} opacity="0.7" />
          <circle cx="820" cy="72" r="30" fill="#ffd84d" stroke="#f2b705" strokeWidth="2" />
          <g className="rc-cloud" fill="#ffffff" opacity="0.9">
            <ellipse cx="190" cy="66" rx="38" ry="13" />
            <ellipse cx="214" cy="56" rx="22" ry="15" />
            <ellipse cx="168" cy="58" rx="16" ry="11" />
          </g>
          <g className="rc-cloud is-b" fill="#ffffff" opacity="0.82">
            <ellipse cx="520" cy="44" rx="34" ry="11" />
            <ellipse cx="540" cy="36" rx="20" ry="12" />
          </g>
        </>
      )}
    </g>
  );
});

export const MountainLayer = memo(function MountainLayer({ night }) {
  const c = night ? PALETTE.night : PALETTE.day;
  return (
    <Tile>
      <path d={MOUNTAINS} fill={c.mountain} />
      <path d="M220 150 L250 196 L232 194 L214 214 L200 172 Z M560 160 L592 206 L572 204 L556 222 L540 184 Z" fill={c.mountainShade} />
    </Tile>
  );
});

export const HillLayer = memo(function HillLayer({ night }) {
  const c = night ? PALETTE.night : PALETTE.day;
  return (
    <Tile>
      <path d={HILLS} fill={c.hill} />
      <path d={`M0 312 Q120 296 240 310 T480 306 T720 312 T${W} 312 V330 H0 Z`} fill={c.hillShade} opacity="0.6" />
      {TREES.map((x, i) => {
        const s = 0.8 + ((i * 37) % 5) / 10;
        return (
          <g key={x} transform={`translate(${x} ${292 - (i % 3) * 4}) scale(${s})`}>
            <rect x="-3" y="-6" width="6" height="18" rx="2" fill={c.trunk} />
            <circle cx="0" cy="-16" r="14" fill={c.tree} />
            <circle cx="-9" cy="-8" r="9" fill={c.tree} />
            <circle cx="9" cy="-9" r="10" fill={c.tree} />
          </g>
        );
      })}
    </Tile>
  );
});

export const GroundLayer = memo(function GroundLayer({ night }) {
  const c = night ? PALETTE.night : PALETTE.day;
  return (
    <>
      <rect x="0" y="316" width={W} height="22" fill={c.grass} />
      <rect x="0" y="334" width={W} height={H - 334} fill={c.track} />
      <rect x="0" y="334" width={W} height="5" fill={c.trackEdge} />
    </>
  );
});

// Vạch kẻ đường chạy (dịch theo đúng tốc độ chạy).
export const LaneLayer = memo(function LaneLayer({ night }) {
  const c = night ? PALETTE.night : PALETTE.day;
  const dashes = Array.from({ length: 12 }, (_, i) => i * 80);
  return (
    <Tile>
      {dashes.map((x) => (
        <g key={x} fill={c.line} opacity="0.75">
          <rect x={x} y="356" width="42" height="4" rx="2" />
          <rect x={x + 40} y="402" width="42" height="4" rx="2" />
        </g>
      ))}
    </Tile>
  );
});

// ---------- Chướng ngại vật ----------
// Vẽ với chân đặt ở (0, 0), cao khoảng 60-76 khi tỉ lệ 1.

export const OBSTACLE_HEIGHT = {
  cone: 70, hurdle: 64, rock: 60, crate: 64, books: 58, flask: 74, cactus: 76, tires: 60, magnet: 74, barrel: 66,
};

function ObstacleShape({ kind, seed, p }) {
  switch (kind) {
    case 'cone':
      return (
        <g>
          <path d="M-30 0 H30 L26 -8 H-26 Z" fill="#3b3f4a" />
          <path d="M-20 -8 L-6 -70 H6 L20 -8 Z" fill="#ff7a1a" stroke="#b34700" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M-15.5 -27 H15.5 L13 -38 H-13 Z" fill="#ffffff" />
          <path d="M-10.5 -48 H10.5 L8.7 -57 H-8.7 Z" fill="#ffffff" />
        </g>
      );
    case 'hurdle':
      return (
        <g>
          <rect x="-36" y="-60" width="7" height="60" rx="2" fill="#5c6270" />
          <rect x="29" y="-60" width="7" height="60" rx="2" fill="#5c6270" />
          <rect x="-44" y="-5" width="22" height="5" rx="2" fill={INK} />
          <rect x="22" y="-5" width="22" height="5" rx="2" fill={INK} />
          <rect x="-40" y="-64" width="80" height="16" rx="3" fill="#ffffff" stroke="#8a1c2b" strokeWidth="2.5" />
          {[-34, -10, 14].map((x) => <rect key={x} x={x} y="-63" width="12" height="14" fill="#e5484d" />)}
          <rect x="-34" y="-36" width="68" height="6" rx="2" fill="#e5484d" opacity="0.85" />
        </g>
      );
    case 'rock':
      return (
        <g transform="translate(0 -28)">
          <path d={blobPath(34, seed, 8, 0.14, 0.82)} fill={`url(#${p}-rock)`} stroke="#4a505c" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M-6 -22 l5 10 l-5 8 l7 8" fill="none" stroke="#575d69" strokeWidth="2" strokeLinecap="round" opacity="0.75" />
          <ellipse cx="-12" cy="-12" rx="10" ry="5" fill="#ffffff" opacity="0.4" />
        </g>
      );
    case 'crate':
      return (
        <g>
          <rect x="-32" y="-64" width="64" height="64" rx="4" fill="#d39a5a" stroke="#7a4f22" strokeWidth="3" />
          <path d="M-32 -43 H32 M-32 -21 H32" stroke="#a8713a" strokeWidth="2.5" />
          <path d="M-28 -60 L28 -4 M28 -60 L-28 -4" stroke="#8b5a2b" strokeWidth="5" strokeLinecap="round" />
          <rect x="-32" y="-64" width="64" height="64" rx="4" fill="none" stroke="#7a4f22" strokeWidth="3" />
        </g>
      );
    case 'books':
      return (
        <g>
          <rect x="-36" y="-20" width="72" height="20" rx="3" fill="#4f63f7" stroke="#2c3aa8" strokeWidth="2.5" />
          <rect x="-30" y="-16" width="62" height="3" fill="#ffffff" opacity="0.8" />
          <rect x="-28" y="-40" width="62" height="20" rx="3" fill="#e5484d" stroke="#9b1739" strokeWidth="2.5" />
          <rect x="-22" y="-35" width="52" height="3" fill="#ffffff" opacity="0.8" />
          <rect x="-34" y="-58" width="64" height="18" rx="3" fill="#12a06c" stroke="#0b6646" strokeWidth="2.5" />
          <rect x="-28" y="-53" width="54" height="3" fill="#ffffff" opacity="0.8" />
        </g>
      );
    case 'flask':
      return (
        <g>
          <path d="M-9 -64 V-46 L-31 -8 Q-34 0 -25 0 H25 Q34 0 31 -8 L9 -46 V-64 Z" fill="#eef9ff" stroke="#46698c" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M-22 -22 H22 L29 -8 Q31 -2 25 -2 H-25 Q-31 -2 -29 -8 Z" fill="#3ddc84" opacity="0.9" />
          <circle cx="-6" cy="-14" r="3" fill="#ffffff" opacity="0.8" />
          <circle cx="8" cy="-10" r="2" fill="#ffffff" opacity="0.8" />
          <circle cx="2" cy="-30" r="2.4" fill="#3ddc84" />
          <rect x="-12" y="-74" width="24" height="11" rx="3" fill="#b07a52" stroke="#7a4f22" strokeWidth="2" />
        </g>
      );
    case 'cactus':
      return (
        <g>
          <path d="M-20 0 L-16 -14 H16 L20 0 Z" fill="#c8634a" stroke="#8a3d2a" strokeWidth="2.5" strokeLinejoin="round" />
          <rect x="-9" y="-76" width="18" height="64" rx="9" fill="#3aa655" stroke="#1f6b33" strokeWidth="2.5" />
          <path d="M-9 -38 H-20 Q-26 -38 -26 -44 V-56" fill="none" stroke="#1f6b33" strokeWidth="13" strokeLinecap="round" />
          <path d="M-9 -38 H-20 Q-26 -38 -26 -44 V-56" fill="none" stroke="#3aa655" strokeWidth="8" strokeLinecap="round" />
          <path d="M9 -48 H19 Q25 -48 25 -54 V-64" fill="none" stroke="#1f6b33" strokeWidth="13" strokeLinecap="round" />
          <path d="M9 -48 H19 Q25 -48 25 -54 V-64" fill="none" stroke="#3aa655" strokeWidth="8" strokeLinecap="round" />
          <path d="M-3 -66 v6 M3 -54 v6 M-3 -42 v6" stroke="#1f6b33" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'tires':
      return (
        <g>
          {[0, -20, -40].map((y, i) => (
            <g key={y} transform={`translate(${i === 1 ? 3 : 0} ${y})`}>
              <rect x="-32" y="-20" width="64" height="20" rx="10" fill="#2c2f36" stroke="#15171c" strokeWidth="2" />
              <rect x="-18" y="-13" width="36" height="6" rx="3" fill="#6b7280" />
            </g>
          ))}
        </g>
      );
    case 'magnet':
      return (
        <g>
          <path d="M-22 -68 V-36 A22 22 0 0 0 22 -36 V-68" fill="none" stroke={INK} strokeWidth="19" />
          <path d="M-22 -68 V-36 A22 22 0 0 0 22 -36 V-68" fill="none" stroke="#e5484d" strokeWidth="14" />
          <rect x="-30" y="-76" width="16" height="14" rx="2" fill="#d7dbe3" stroke={INK} strokeWidth="2.5" />
          <rect x="14" y="-76" width="16" height="14" rx="2" fill="#d7dbe3" stroke={INK} strokeWidth="2.5" />
          <path d="M-22 -84 l-4 -6 M22 -84 l4 -6 M0 -88 v-7" stroke="#ffcf3f" strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case 'barrel':
    default:
      return (
        <g>
          <rect x="-27" y="-66" width="54" height="66" rx="9" fill="#2f80ed" stroke="#1b4f99" strokeWidth="2.5" />
          <path d="M-27 -50 H27 M-27 -16 H27" stroke="#1b4f99" strokeWidth="3" />
          <ellipse cx="0" cy="-64" rx="25" ry="5" fill="#5b9cf2" />
          <path d="M0 -42 q-8 10 0 14 q8 -4 0 -14 Z" fill="#ffffff" opacity="0.9" />
        </g>
      );
  }
}

// 1 chướng ngại vật kèm nhãn mức độ + điểm phía trên. state: track | asked | cleared | crashed.
export const ObstacleArt = memo(function ObstacleArt({ kind, level, seed, p, showTag = true }) {
  const lv = RACE_LEVELS[level] || RACE_LEVELS.nb;
  const h = (OBSTACLE_HEIGHT[kind] || 66) * lv.scale;
  const label = `${lv.short} · ${lv.points}`;
  const tagW = 14 + label.length * 7.2;
  return (
    <g>
      <ellipse cx="0" cy="2" rx={f1(40 * lv.scale)} ry={f1(6 * lv.scale)} fill="rgba(20,20,40,0.22)" />
      <g className="rc-obstacle-shape" transform={`scale(${lv.scale})`}>
        <ObstacleShape kind={kind} seed={seed} p={p} />
      </g>
      {showTag && (
        <g transform={`translate(0 ${f1(-h - 26)})`} className="rc-tag">
          <rect x={f1(-tagW / 2)} y="-12" width={f1(tagW)} height="22" rx="11" fill={lv.color} stroke="#ffffff" strokeWidth="2" />
          <text x="0" y="4" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff" fontFamily="'Baloo 2', sans-serif">{label}</text>
        </g>
      )}
    </g>
  );
});

// Biểu tượng nhỏ (chú thích, hộp câu hỏi).
export function ObstacleIcon({ kind, level, size = 44, p = 'oi' }) {
  const lv = RACE_LEVELS[level] || RACE_LEVELS.nb;
  const h = (OBSTACLE_HEIGHT[kind] || 66) * lv.scale;
  const box = Math.max(70, h + 14, 92 * lv.scale);
  return (
    <svg width={size} height={size} viewBox={`${f1(-box / 2)} ${f1(-box + 6)} ${f1(box)} ${f1(box)}`} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${p}-rock`} cx="0.36" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#dfe2e8" />
          <stop offset="0.55" stopColor="#9da3ae" />
          <stop offset="1" stopColor="#686e7b" />
        </radialGradient>
      </defs>
      <ObstacleArt kind={kind} level={level} seed={7} p={p} showTag={false} />
    </svg>
  );
}

// Cổng về đích (chân cột ở mặt đường).
export function FinishGate() {
  const squares = Array.from({ length: 12 }, (_, i) => i);
  return (
    <g className="rc-finish">
      <rect x="-70" y="-150" width="10" height="150" fill="#5c6270" />
      <rect x="60" y="-150" width="10" height="150" fill="#5c6270" />
      <rect x="-76" y="-166" width="152" height="34" rx="6" fill="#ffffff" stroke={INK} strokeWidth="3" />
      {squares.map((i) => (
        <rect key={i} x={-72 + (i % 12) * 12} y={i % 2 ? -162 : -150} width="12" height="12" fill={INK} />
      ))}
      <text x="0" y="-115" textAnchor="middle" fontSize="20" fontWeight="800" fill="#ffd23f" stroke={INK} strokeWidth="1" fontFamily="'Baloo 2', sans-serif">ĐÍCH</text>
      <rect x="-60" y="-6" width="120" height="10" fill="#ffffff" opacity="0.85" />
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} x={-60 + i * 12} y={i % 2 ? -6 : -1} width="12" height="5" fill={INK} opacity="0.8" />
      ))}
    </g>
  );
}

export { PALETTE };
