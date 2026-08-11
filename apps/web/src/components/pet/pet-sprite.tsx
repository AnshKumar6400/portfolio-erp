import {
  PET_COLORS,
  type PetColor,
  type PetCosmetic,
  type PetMood,
  type PetStage,
  type PetVariant,
  STAGE_SCALE,
} from '@/lib/pet';

const INK = '#0f1729';
const GOLD = '#fbbf24';
const GOLD_D = '#f59e0b';

function Face({ mood }: { mood: PetMood }) {
  const ey = 49;
  const lx = 39;
  const rx = 61;
  return (
    <g>
      {mood === 'sleepy' ? (
        <>
          <path
            d={`M${lx - 6} ${ey} q6 5 12 0`}
            stroke={INK}
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d={`M${rx - 6} ${ey} q6 5 12 0`}
            stroke={INK}
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx={lx} cy={ey} r="6" fill="#fff" />
          <circle cx={rx} cy={ey} r="6" fill="#fff" />
          <circle cx={lx} cy={ey + (mood === 'happy' ? -0.5 : 0.6)} r="2.8" fill={INK} />
          <circle cx={rx} cy={ey + (mood === 'happy' ? -0.5 : 0.6)} r="2.8" fill={INK} />
        </>
      )}

      {mood === 'happy' && (
        <path
          d="M40 60 q10 12 20 0"
          stroke={INK}
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
        />
      )}
      {mood === 'content' && (
        <path
          d="M43 61 q7 7 14 0"
          stroke={INK}
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
        />
      )}
      {mood === 'sleepy' && <circle cx="50" cy="63" r="2.6" fill={INK} />}
      {mood === 'worried' && (
        <path
          d="M44 65 q6 -4 12 0"
          stroke={INK}
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
        />
      )}

      {(mood === 'happy' || mood === 'content') && (
        <>
          <circle cx="29" cy="57" r="3" fill="#fff" opacity="0.4" />
          <circle cx="71" cy="57" r="3" fill="#fff" opacity="0.4" />
        </>
      )}
    </g>
  );
}

function Body({ variant, c }: { variant: PetVariant; c: (typeof PET_COLORS)[PetColor] }) {
  switch (variant) {
    case 'orb':
      return (
        <g>
          <circle cx="50" cy="52" r="31" fill={c.base} stroke={c.dark} strokeWidth="3" />
          <ellipse cx="39" cy="39" rx="11" ry="7" fill={c.light} opacity="0.55" />
          <path d="M50 16 l3 7 l-6 0 z" fill={c.light} />
        </g>
      );
    case 'chip':
      return (
        <g>
          {[37, 49, 61].map((y) => (
            <rect key={`l${y}`} x="16" y={y} width="9" height="6" rx="2" fill={c.dark} />
          ))}
          {[37, 49, 61].map((y) => (
            <rect key={`r${y}`} x="75" y={y} width="9" height="6" rx="2" fill={c.dark} />
          ))}
          <rect
            x="26"
            y="30"
            width="48"
            height="46"
            rx="9"
            fill={c.base}
            stroke={c.dark}
            strokeWidth="3"
          />
          <circle cx="50" cy="30" r="3.5" fill={c.dark} />
          <circle cx="31" cy="71" r="2.5" fill={c.light} />
        </g>
      );
    case 'drone':
      return (
        <g>
          <ellipse cx="27" cy="27" rx="15" ry="4" fill={c.dark} opacity="0.65" />
          <ellipse cx="73" cy="27" rx="15" ry="4" fill={c.dark} opacity="0.65" />
          <line
            x1="35"
            y1="33"
            x2="41"
            y2="42"
            stroke={c.dark}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <line
            x1="65"
            y1="33"
            x2="59"
            y2="42"
            stroke={c.dark}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="27" cy="27" r="3" fill={c.dark} />
          <circle cx="73" cy="27" r="3" fill={c.dark} />
          <rect
            x="29"
            y="38"
            width="42"
            height="40"
            rx="15"
            fill={c.base}
            stroke={c.dark}
            strokeWidth="3"
          />
        </g>
      );
    default: // bot
      return (
        <g>
          <line
            x1="50"
            y1="26"
            x2="50"
            y2="15"
            stroke={c.dark}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="50" cy="12" r="4" fill={c.light} />
          <rect x="16" y="42" width="8" height="18" rx="4" fill={c.dark} />
          <rect x="76" y="42" width="8" height="18" rx="4" fill={c.dark} />
          <rect
            x="22"
            y="26"
            width="56"
            height="50"
            rx="17"
            fill={c.base}
            stroke={c.dark}
            strokeWidth="3"
          />
        </g>
      );
  }
}

/** Unhatched egg — its own shape, tinted by the chosen colour, gently wobbling. */
function Egg({ c }: { c: (typeof PET_COLORS)[PetColor] }) {
  return (
    <g className="rc-egg-wobble">
      <ellipse cx="50" cy="55" rx="27" ry="33" fill={c.light} stroke={c.dark} strokeWidth="3" />
      <circle cx="40" cy="46" r="3" fill={c.base} opacity="0.5" />
      <circle cx="61" cy="63" r="4" fill={c.base} opacity="0.4" />
      <circle cx="45" cy="72" r="2.4" fill={c.base} opacity="0.45" />
      {/* hatch crack */}
      <path
        d="M24 53 l7 -5 l6 6 l6 -6 l6 6 l6 -6 l7 5"
        fill="none"
        stroke={c.dark}
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* eyes peeking through */}
      <circle cx="43" cy="40" r="2.3" fill={INK} />
      <circle cx="57" cy="40" r="2.3" fill={INK} />
    </g>
  );
}

/** Halo that sits behind the buddy (unscaled), for the all-badges aura. */
function Aura() {
  return (
    <g>
      <circle cx="50" cy="52" r="46" fill={GOLD} opacity="0.08" />
      <circle
        cx="50"
        cy="52"
        r="44"
        fill="none"
        stroke={GOLD}
        strokeWidth="1.5"
        opacity="0.5"
        strokeDasharray="3 5"
      />
    </g>
  );
}

/** Cosmetics drawn behind the body so they tuck in (wings). */
function CosmeticsBack({ items }: { items: PetCosmetic[] }) {
  if (!items.includes('wings')) return null;
  return (
    <g opacity="0.9">
      <path
        d="M22 50 q-18 -7 -19 9 q11 4 19 -1 z"
        fill={GOLD}
        stroke={GOLD_D}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M78 50 q18 -7 19 9 q-11 4 -19 -1 z"
        fill={GOLD}
        stroke={GOLD_D}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </g>
  );
}

/** Cosmetics drawn over the body (bow tie, crown, spark) — none cover the face. */
function CosmeticsFront({ items }: { items: PetCosmetic[] }) {
  return (
    <g>
      {items.includes('bowtie') && (
        <g>
          <path d="M50 80 l-9 -5 v10 z" fill={GOLD} stroke={GOLD_D} strokeWidth="1.2" />
          <path d="M50 80 l9 -5 v10 z" fill={GOLD} stroke={GOLD_D} strokeWidth="1.2" />
          <circle cx="50" cy="80" r="2.6" fill={GOLD_D} />
        </g>
      )}
      {items.includes('crown') && (
        <g>
          <path
            d="M35 19 l4 8 l5 -7 l6 7 l6 -7 l5 7 l4 -8 v10 h-34 z"
            fill={GOLD}
            stroke={GOLD_D}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="39" cy="19" r="1.5" fill={GOLD_D} />
          <circle cx="50" cy="17" r="1.5" fill={GOLD_D} />
          <circle cx="61" cy="19" r="1.5" fill={GOLD_D} />
        </g>
      )}
      {items.includes('spark') && (
        <path
          d="M83 17 l1.7 3.6 l3.6 1.7 l-3.6 1.7 l-1.7 3.6 l-1.7 -3.6 l-3.6 -1.7 l3.6 -1.7 z"
          fill={GOLD}
        />
      )}
    </g>
  );
}

/**
 * Pure SVG buddy. Body varies by `variant`, palette by `color`, face by `mood`.
 * The growth `stage` (egg → legend) scales the body up so it visibly evolves,
 * and `cosmetics` (earned from achievements) layer on wings, a bow tie, a crown
 * and a golden aura. No client deps — safe to render anywhere.
 */
export function PetSprite({
  variant,
  color,
  mood,
  stage,
  cosmetics = [],
  size = 120,
  className,
}: {
  variant: PetVariant;
  color: PetColor;
  mood: PetMood;
  stage: PetStage;
  cosmetics?: PetCosmetic[];
  size?: number;
  className?: string;
}) {
  const c = PET_COLORS[color] ?? PET_COLORS.emerald;
  const s = STAGE_SCALE[stage] ?? 1;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={`${variant} buddy at ${stage} stage, feeling ${mood}`}
    >
      {stage === 'egg' ? (
        <Egg c={c} />
      ) : (
        <>
          {cosmetics.includes('aura') && <Aura />}
          <g transform={`translate(50 56) scale(${s}) translate(-50 -56)`}>
            <CosmeticsBack items={cosmetics} />
            <Body variant={variant} c={c} />
            <Face mood={mood} />
            <CosmeticsFront items={cosmetics} />
          </g>
        </>
      )}
    </svg>
  );
}
