type ServiceArtKind = 'veterinary' | 'petshop' | 'food' | 'hotel';

const colors = {
  cream: '#FFF8EF',
  sand: '#F6EBDA',
  teal: '#0F5C5C',
  tealDark: '#093F3F',
  tealLight: '#DDEDEA',
  mint: '#9ED8CC',
  coral: '#FF6B57',
  coralSoft: '#FDECE8',
  amber: '#F2A33A',
  amberInk: '#7A4300',
  amberSoft: '#FDF1DC',
  white: '#FFFFFF',
  ink: '#1B2D2D',
};

function PawPrint({ x, y, scale = 1, fill = colors.teal, opacity = 1 }: { x: number; y: number; scale?: number; fill?: string; opacity?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill={fill} opacity={opacity}>
      <ellipse cx="0" cy="10" rx="8" ry="6" />
      <circle cx="-9" cy="1" r="3.8" />
      <circle cx="-3" cy="-4" r="3.8" />
      <circle cx="3" cy="-4" r="3.8" />
      <circle cx="9" cy="1" r="3.8" />
    </g>
  );
}

function Backdrop({ accent }: { accent: string }) {
  return (
    <>
      <rect width="320" height="180" rx="28" fill={accent} />
      <path d="M0 132 C55 108 83 156 135 132 S232 102 320 132 V180 H0 Z" fill={colors.cream} opacity="0.7" />
      <circle cx="280" cy="32" r="44" fill={colors.white} opacity="0.28" />
      <circle cx="36" cy="34" r="22" fill={colors.white} opacity="0.24" />
      <PawPrint x={276} y={126} scale={1.4} fill={colors.teal} opacity={0.12} />
      <PawPrint x={42} y={132} scale={1.1} fill={colors.teal} opacity={0.1} />
    </>
  );
}

function VeterinaryArt() {
  return (
    <>
      <Backdrop accent={colors.tealLight} />
      <rect x="70" y="48" width="180" height="104" rx="18" fill={colors.white} />
      <path d="M58 66 L160 24 L262 66 Z" fill={colors.teal} />
      <rect x="88" y="78" width="44" height="44" rx="10" fill={colors.tealLight} />
      <rect x="185" y="78" width="44" height="74" rx="10" fill={colors.sand} />
      <rect x="141" y="49" width="38" height="38" rx="11" fill={colors.coral} />
      <rect x="155" y="54" width="10" height="28" rx="3" fill={colors.white} />
      <rect x="146" y="63" width="28" height="10" rx="3" fill={colors.white} />
      <path d="M104 104 C104 92 124 92 124 104 C124 116 104 116 104 104" fill="none" stroke={colors.teal} strokeWidth="5" strokeLinecap="round" />
      <path d="M124 108 C139 112 142 122 146 132" fill="none" stroke={colors.teal} strokeWidth="5" strokeLinecap="round" />
      <circle cx="148" cy="137" r="7" fill={colors.amber} />
      <PawPrint x={218} y={119} scale={1.15} fill={colors.coral} />
    </>
  );
}

function PetshopArt() {
  return (
    <>
      <Backdrop accent={colors.coralSoft} />
      <rect x="65" y="52" width="190" height="100" rx="22" fill={colors.white} />
      <path d="M75 52 H245 L232 82 H88 Z" fill={colors.coral} />
      {[88, 112, 136, 160, 184, 208].map((x, i) => <rect key={x} x={x} y="52" width="13" height="30" fill={i % 2 ? colors.white : colors.coral} opacity="0.95" />)}
      <circle cx="126" cy="120" r="24" fill={colors.tealLight} />
      <circle cx="114" cy="112" r="4" fill={colors.teal} />
      <circle cx="136" cy="112" r="4" fill={colors.teal} />
      <path d="M117 124 Q126 132 136 124" fill="none" stroke={colors.teal} strokeWidth="4" strokeLinecap="round" />
      <path d="M101 104 L87 90 M111 100 L104 82 M151 104 L165 90 M141 100 L148 82" stroke={colors.teal} strokeWidth="6" strokeLinecap="round" />
      <circle cx="188" cy="106" r="9" fill={colors.mint} opacity="0.9" />
      <circle cx="207" cy="93" r="6" fill={colors.mint} opacity="0.75" />
      <circle cx="211" cy="122" r="12" fill={colors.mint} opacity="0.55" />
      <path d="M188 130 L216 94" stroke={colors.amber} strokeWidth="6" strokeLinecap="round" />
      <path d="M189 94 L216 130" stroke={colors.amber} strokeWidth="6" strokeLinecap="round" />
      <circle cx="188" cy="130" r="8" fill="none" stroke={colors.amberInk} strokeWidth="4" />
      <circle cx="216" cy="130" r="8" fill="none" stroke={colors.amberInk} strokeWidth="4" />
    </>
  );
}

function FoodStoreArt() {
  return (
    <>
      <Backdrop accent={colors.amberSoft} />
      <rect x="62" y="55" width="196" height="96" rx="20" fill={colors.white} />
      <path d="M73 54 H247 L235 84 H85 Z" fill={colors.amber} />
      <rect x="84" y="93" width="54" height="58" rx="12" fill={colors.tealLight} />
      <path d="M96 96 h30 v42 h-30z" fill={colors.white} />
      <path d="M99 110 h24 M99 122 h24" stroke={colors.teal} strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="191" cy="135" rx="45" ry="17" fill={colors.teal} />
      <path d="M151 126 Q191 147 231 126" fill={colors.tealLight} />
      <ellipse cx="191" cy="125" rx="39" ry="13" fill={colors.sand} />
      {[172, 187, 204, 181, 198].map((x, i) => <circle key={`${x}-${i}`} cx={x} cy={119 + (i % 2) * 7} r="6" fill={i % 2 ? colors.coral : colors.amber} />)}
      <PawPrint x={112} y={58} scale={0.85} fill={colors.white} opacity={0.9} />
    </>
  );
}

function HotelArt() {
  return (
    <>
      <Backdrop accent={colors.teal} />
      <path d="M70 91 L160 35 L250 91 V151 H70 Z" fill={colors.white} />
      <path d="M54 92 L160 28 L266 92" fill="none" stroke={colors.coral} strokeWidth="16" strokeLinecap="round" />
      <rect x="91" y="102" width="38" height="49" rx="9" fill={colors.tealLight} />
      <rect x="178" y="100" width="48" height="34" rx="10" fill={colors.sand} />
      <circle cx="248" cy="46" r="16" fill={colors.amber} />
      <path d="M253 34 A16 16 0 1 0 253 58 A12 12 0 1 1 253 34" fill={colors.cream} opacity="0.85" />
      <path d="M187 119 q12 -17 30 0" fill="none" stroke={colors.teal} strokeWidth="5" strokeLinecap="round" />
      <circle cx="194" cy="113" r="3.5" fill={colors.teal} />
      <circle cx="211" cy="113" r="3.5" fill={colors.teal} />
      <PawPrint x={111} y={124} scale={0.95} fill={colors.coral} />
      <rect x="71" y="151" width="178" height="8" rx="4" fill={colors.tealDark} opacity="0.22" />
    </>
  );
}

export function PartnerServiceArt({ kind, label }: { kind: ServiceArtKind; label: string }) {
  return (
    <svg viewBox="0 0 320 180" role="img" aria-label={label} className="h-full w-full">
      {kind === 'veterinary' ? <VeterinaryArt /> : null}
      {kind === 'petshop' ? <PetshopArt /> : null}
      {kind === 'food' ? <FoodStoreArt /> : null}
      {kind === 'hotel' ? <HotelArt /> : null}
    </svg>
  );
}
