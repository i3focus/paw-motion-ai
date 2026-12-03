import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from 'remotion';

export const PARTNER_FLOW_FPS = 30;
export const PARTNER_FLOW_DURATION = 690;

const palette = {
  cream: '#FFF8EF',
  sand: '#F6EBDA',
  sandDeep: '#EBDCC4',
  white: '#FFFFFF',
  line: '#E7D9C3',
  teal: '#0F5C5C',
  tealDark: '#093F3F',
  tealLight: '#DDEDEA',
  mint: '#9ED8CC',
  coral: '#FF6B57',
  coralInk: '#3A0F09',
  amber: '#F2A33A',
  amberInk: '#7A4300',
  amberSoft: '#FDF1DC',
  ink: '#1B2D2D',
  muted: '#586767',
  success: '#1F7A52',
  successSoft: '#E3F3EA',
};

const font = 'Nunito, ui-rounded, system-ui, sans-serif';

function clamped(frame: number, input: [number, number], output: [number, number]) {
  return interpolate(frame, input, output, { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
}

function enter(frame: number, delay = 0) {
  return {
    opacity: clamped(frame, [delay, delay + 18], [0, 1]),
    transform: `translateY(${clamped(frame, [delay, delay + 18], [24, 0])}px)`,
  };
}

function Paw({ size = 54, color = palette.cream }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <g fill={color}>
        <ellipse cx="9.5" cy="14" rx="2.5" ry="3.2" />
        <ellipse cx="14.5" cy="9.5" rx="2.5" ry="3.4" />
        <ellipse cx="21" cy="9.5" rx="2.5" ry="3.4" />
        <ellipse cx="25" cy="14.5" rx="2.4" ry="3.2" transform="rotate(10 25 14.5)" />
        <path d="M17.5 14c3.6 0 7 4 7 7.3 0 2.4-2 3.2-4.2 2.9-1.1-.2-1.8-.6-2.8-.6s-1.7.4-2.8.6c-2.2.4-4.2-.5-4.2-2.9 0-3.3 3.4-7.3 7-7.3z" />
      </g>
    </svg>
  );
}

function Badge({ children, color = palette.teal, background = palette.tealLight }: { children: string; color?: string; background?: string }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', borderRadius: 999, padding: '7px 12px',
      color, background, fontSize: 18, fontWeight: 900, letterSpacing: 0.1,
    }}>{children}</span>
  );
}

function Card({ children, width, style = {} }: { children: ReactNode; width?: number; style?: CSSProperties }) {
  return (
    <div style={{
      width, borderRadius: 28, background: palette.white, border: `1px solid ${palette.line}`,
      boxShadow: '0 14px 34px rgba(15,92,92,0.13), 0 3px 8px rgba(15,92,92,0.08)',
      padding: 24, ...style,
    }}>{children}</div>
  );
}

function SceneShell({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle: string; children: ReactNode }) {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: palette.cream, fontFamily: font, padding: 54, color: palette.ink }}>
      <div style={{ ...enter(frame), maxWidth: 820 }}>
        <Badge>{eyebrow}</Badge>
        <h1 style={{ margin: '18px 0 0', color: palette.tealDark, fontSize: 54, lineHeight: 1.04, fontWeight: 900, letterSpacing: -1 }}>{title}</h1>
        <p style={{ margin: '14px 0 0', color: palette.muted, fontSize: 24, lineHeight: 1.32, fontWeight: 700 }}>{subtitle}</p>
      </div>
      <div style={{ position: 'absolute', inset: 0 }}>{children}</div>
    </AbsoluteFill>
  );
}

function IntroScene() {
  const frame = useCurrentFrame();
  const orbit = clamped(frame, [0, 80], [0, 1]) * 360;
  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${palette.cream}, ${palette.tealLight})`, fontFamily: font, color: palette.ink }}>
      <div style={{ position: 'absolute', left: 70, top: 70, ...enter(frame) }}>
        <Badge>PETLIFE FOR BUSINESS</Badge>
        <h1 style={{ margin: '22px 0 0', maxWidth: 560, color: palette.tealDark, fontSize: 66, lineHeight: 1.02, fontWeight: 900, letterSpacing: -1.4 }}>
          Turn nearby pet parents into loyal customers
        </h1>
        <p style={{ margin: '20px 0 0', maxWidth: 520, color: palette.muted, fontSize: 25, lineHeight: 1.35, fontWeight: 700 }}>
          One partner portal for profile, services, bookings, credits, campaigns and results.
        </p>
      </div>
      <div style={{ position: 'absolute', right: 105, top: 92, width: 310, height: 310, transform: `rotate(${orbit / 18}deg)` }}>
        {[0, 60, 120, 180, 240, 300].map((deg, i) => (
          <div key={deg} style={{
            position: 'absolute', left: 125, top: 0, width: 64, height: 64, borderRadius: 22,
            background: [palette.coral, palette.amber, palette.mint, palette.teal, palette.coral, palette.amber][i],
            transform: `rotate(${deg}deg) translateY(-8px)`, transformOrigin: '32px 155px', display: 'grid', placeItems: 'center',
            opacity: clamped(frame, [8 + i * 4, 24 + i * 4], [0, 1]),
          }}>
            <Paw size={30} />
          </div>
        ))}
        <div style={{ position: 'absolute', inset: 82, borderRadius: 999, background: palette.teal, display: 'grid', placeItems: 'center', boxShadow: '0 18px 44px rgba(15,92,92,.25)' }}>
          <Paw size={92} />
        </div>
      </div>
      <div style={{ position: 'absolute', left: 72, bottom: 58, display: 'flex', gap: 12, ...enter(frame, 30) }}>
        {['Vets', 'Pet shops', 'Grooming', 'Pet hotels', 'Food stores'].map((label) => <Badge key={label} background={palette.white}>{label}</Badge>)}
      </div>
    </AbsoluteFill>
  );
}

function RegisterScene() {
  const frame = useCurrentFrame();
  return (
    <SceneShell eyebrow="STEP 1" title="Create your account and build trust" subtitle="Register in minutes, complete the business profile and show pet parents exactly who you are.">
      <Card width={430} style={{ position: 'absolute', right: 78, top: 108, ...enter(frame, 12) }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 64, height: 64, borderRadius: 22, background: palette.teal, display: 'grid', placeItems: 'center' }}><Paw size={34} /></div>
          <div>
            <div style={{ color: palette.tealDark, fontSize: 26, fontWeight: 900 }}>Partner profile</div>
            <div style={{ color: palette.muted, fontSize: 17, fontWeight: 800 }}>Verified identity</div>
          </div>
        </div>
        {['Business name', 'Category and address', 'Opening hours', 'Photos and description'].map((label, i) => (
          <div key={label} style={{ ...enter(frame, 22 + i * 8), display: 'flex', alignItems: 'center', gap: 12, marginTop: 18 }}>
            <span style={{ width: 28, height: 28, borderRadius: 999, background: palette.successSoft, color: palette.success, display: 'grid', placeItems: 'center', fontSize: 18, fontWeight: 900 }}>✓</span>
            <span style={{ color: palette.ink, fontSize: 20, fontWeight: 850 }}>{label}</span>
          </div>
        ))}
      </Card>
    </SceneShell>
  );
}

function CreditsScene() {
  const frame = useCurrentFrame();
  const coinScale = clamped(frame, [8, 28], [0.5, 1]);
  return (
    <SceneShell eyebrow="STEP 2" title="Buy credits with a clear ledger" subtitle="Credits power campaign creation. Every purchase, spend and balance movement stays visible in billing.">
      <Card width={470} style={{ position: 'absolute', right: 86, top: 116, ...enter(frame, 10) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ color: palette.muted, fontSize: 17, fontWeight: 900, textTransform: 'uppercase' }}>Wallet balance</div>
            <div style={{ color: palette.tealDark, fontSize: 58, fontWeight: 900, letterSpacing: -1 }}>1,250</div>
            <div style={{ color: palette.muted, fontSize: 20, fontWeight: 800 }}>credits available</div>
          </div>
          <div style={{ width: 112, height: 112, borderRadius: 999, background: palette.amberSoft, display: 'grid', placeItems: 'center', transform: `scale(${coinScale})` }}>
            <div style={{ width: 78, height: 78, borderRadius: 999, background: palette.amber, color: palette.amberInk, display: 'grid', placeItems: 'center', fontSize: 37, fontWeight: 900 }}>⚡</div>
          </div>
        </div>
        <div style={{ marginTop: 26, borderRadius: 20, background: palette.sand, padding: 16 }}>
          {['PIX purchase confirmed', '+500 credits', 'Campaign creation · −500 credits'].map((line, i) => (
            <div key={line} style={{ ...enter(frame, 24 + i * 8), color: i === 1 ? palette.success : palette.ink, fontSize: 19, fontWeight: 850, marginTop: i === 0 ? 0 : 9 }}>{line}</div>
          ))}
        </div>
      </Card>
    </SceneShell>
  );
}

function ServicesScene() {
  const frame = useCurrentFrame();
  return (
    <SceneShell eyebrow="STEP 3" title="Publish bookable services" subtitle="Vet visits, grooming, boarding, walks and more become reservable directly inside PetLife.">
      <div style={{ position: 'absolute', right: 70, top: 96, width: 500, display: 'grid', gap: 13 }}>
        {[
          ['🛁', 'Full grooming session', '60 min · R$ 120'],
          ['🩺', 'Vet consultation', '30 min · R$ 180'],
          ['🏨', 'Overnight boarding', '24 h · R$ 95'],
        ].map(([emoji, name, meta], i) => (
          <Card key={name} style={{ ...enter(frame, 12 + i * 9), padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span style={{ fontSize: 34 }}>{emoji}</span>
              <div style={{ flex: 1 }}>
                <div style={{ color: palette.ink, fontSize: 22, fontWeight: 900 }}>{name}</div>
                <div style={{ color: palette.muted, fontSize: 17, fontWeight: 800 }}>{meta}</div>
              </div>
              <span style={{ borderRadius: 999, background: palette.coral, color: palette.coralInk, padding: '9px 14px', fontSize: 16, fontWeight: 900 }}>Book</span>
            </div>
          </Card>
        ))}
        <div style={{ ...enter(frame, 44), justifySelf: 'end', borderRadius: 24, background: palette.successSoft, color: palette.success, padding: '14px 18px', fontSize: 21, fontWeight: 900 }}>
          ✓ New booking request received
        </div>
      </div>
    </SceneShell>
  );
}

function CampaignScene() {
  const frame = useCurrentFrame();
  return (
    <SceneShell eyebrow="STEP 4" title="Launch targeted campaigns" subtitle="Choose the audience, location, species, formats and call-to-action. Sponsored placements are always labeled.">
      <Card width={470} style={{ position: 'absolute', right: 82, top: 88, ...enter(frame, 12) }}>
        <div style={{ borderRadius: 22, border: `2px solid ${palette.amber}`, padding: 18, background: palette.white }}>
          <Badge color={palette.amberInk} background={palette.amberSoft}>Sponsored</Badge>
          <div style={{ marginTop: 14, height: 112, borderRadius: 18, background: `linear-gradient(135deg, ${palette.tealLight}, ${palette.mint})`, display: 'grid', placeItems: 'center' }}>
            <Paw size={64} color={palette.teal} />
          </div>
          <div style={{ marginTop: 14, color: palette.tealDark, fontSize: 25, fontWeight: 900 }}>20% off grooming this week</div>
          <div style={{ color: palette.muted, fontSize: 18, fontWeight: 750 }}>The Paw Resort · 0.6 km away</div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9, marginTop: 18 }}>
          {['Feed', 'Discover', 'Map', 'AI recommendations'].map((surface, i) => (
            <span key={surface} style={{ ...enter(frame, 24 + i * 5) }}><Badge>{surface}</Badge></span>
          ))}
        </div>
      </Card>
    </SceneShell>
  );
}

function ResultsScene() {
  const frame = useCurrentFrame();
  const bars = [0.52, 0.76, 0.92];
  return (
    <SceneShell eyebrow="STEP 5" title="Measure real outcomes" subtitle="Track impressions, clicks, bookings and cost per result — then improve the next campaign with evidence.">
      <Card width={500} style={{ position: 'absolute', right: 78, top: 102, ...enter(frame, 12) }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          {[['Impressions', '12.4k'], ['Clicks', '846'], ['Bookings', '132']].map(([label, value]) => (
            <div key={label} style={{ borderRadius: 18, background: palette.sand, padding: 14, textAlign: 'center' }}>
              <div style={{ color: palette.muted, fontSize: 14, fontWeight: 900, textTransform: 'uppercase' }}>{label}</div>
              <div style={{ color: palette.tealDark, fontSize: 29, fontWeight: 900 }}>{value}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 25, display: 'flex', alignItems: 'end', gap: 18, height: 116 }}>
          {bars.map((height, i) => (
            <div key={height} style={{ flex: 1, display: 'flex', alignItems: 'end', height: '100%' }}>
              <div style={{
                width: '100%', height: `${height * clamped(frame, [22 + i * 7, 48 + i * 7], [0, 1]) * 100}%`,
                borderRadius: '14px 14px 6px 6px', background: [palette.mint, palette.teal, palette.coral][i],
              }} />
            </div>
          ))}
        </div>
        <div style={{ marginTop: 18, borderRadius: 999, background: palette.teal, color: palette.white, textAlign: 'center', padding: '14px 20px', fontSize: 21, fontWeight: 900 }}>
          Grow with PetLife
        </div>
      </Card>
    </SceneShell>
  );
}

export function PartnerFlowVideo() {
  return (
    <AbsoluteFill style={{ background: palette.cream }}>
      <Sequence durationInFrames={110}><IntroScene /></Sequence>
      <Sequence from={110} durationInFrames={112}><RegisterScene /></Sequence>
      <Sequence from={222} durationInFrames={112}><CreditsScene /></Sequence>
      <Sequence from={334} durationInFrames={112}><ServicesScene /></Sequence>
      <Sequence from={446} durationInFrames={122}><CampaignScene /></Sequence>
      <Sequence from={568} durationInFrames={122}><ResultsScene /></Sequence>
    </AbsoluteFill>
  );
}
