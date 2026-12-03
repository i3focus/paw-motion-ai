import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle';
import { Badge, BrandLogo, Button, SponsoredLabel } from '../components/ui';
import { PawIcon } from '../components/petVisuals';
import { PartnerServiceArt } from './PartnerServiceArt';

const PartnerFlowPlayer = lazy(() => import('./PartnerFlowPlayer'));

const partnerTypes = [
  { kind: 'veterinary' as const, title: 'Veterinary clinics', text: 'Fill appointment slots and remind nearby owners about preventive care.', label: 'Stylized veterinary clinic illustration' },
  { kind: 'petshop' as const, title: 'Pet shops & grooming', text: 'Promote baths, grooming, daycare and retail offers to the right pet profiles.', label: 'Stylized pet shop and grooming illustration' },
  { kind: 'food' as const, title: 'Pet food stores', text: 'Launch local promotions and reach owners when they are already planning their pet routine.', label: 'Stylized pet food store illustration' },
  { kind: 'hotel' as const, title: 'Pet hotels & boarding', text: 'Turn weekends, holidays and last-minute trips into qualified booking requests.', label: 'Stylized pet hotel illustration' },
];

const steps = [
  { n: '01', title: 'Create your partner account', text: 'Register with a contact and business profile. A complete, verified profile creates trust before the first click.' },
  { n: '02', title: 'Buy credits securely', text: 'Add credits in billing and follow every purchase, spend and balance movement in a transparent ledger.' },
  { n: '03', title: 'Publish services', text: 'Create bookable services with duration and price — grooming, consultations, boarding, walks and more.' },
  { n: '04', title: 'Launch campaigns', text: 'Choose audience, location, species, ad formats and whether the CTA opens a link or starts an in-app booking.' },
  { n: '05', title: 'Receive bookings', text: 'Owners and PetLife AI can request appointments. You confirm, complete or decline from the bookings queue.' },
  { n: '06', title: 'Measure and improve', text: 'Track impressions, clicks, bookings and cost per result for each campaign, then iterate with evidence.' },
];

const surfaces = [
  { title: 'Subtle feed presence', text: 'A clearly labeled sponsored highlight can appear at the top of the owner feed and guide the owner to Discover.' },
  { title: 'Discover offers', text: 'Geo-relevant offers sit beside communities, events and challenges — exactly where owners look for things to do.' },
  { title: 'Promoted map pins', text: 'Your business appears on the pet-friendly map when owners nearby search for places and services.' },
  { title: 'PetLife AI recommendations', text: 'When an owner asks for a groomer, vet or hotel, the assistant can propose a booking — always with owner confirmation.' },
];

const faqs = [
  { q: 'Do I need a campaign to receive bookings?', a: 'No. Active services can be booked by owners and may be recommended by PetLife AI. Campaigns increase visibility and let you control audience, location, creative and timing.' },
  { q: 'How do credits work?', a: 'Credits are prepaid in the billing area and spent when you create campaigns. The ledger keeps purchases and campaign spending auditable.' },
  { q: 'Can I link to my own site instead of bookings?', a: 'Yes. Campaign CTAs can open an external link or start an in-app booking for one of your active services.' },
  { q: 'Are sponsored placements labeled?', a: 'Always. Sponsored cards, pins and AI recommendations carry visible disclosure so owners understand what is paid placement.' },
];

function PartnerDashboardPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      <div className="pl-card p-4 shadow-raised">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-teal text-white"><PawIcon className="h-5 w-5" /></span>
            <div><p className="font-extrabold text-teal-dark">The Paw Resort</p><p className="text-caption font-bold text-muted">Partner dashboard</p></div>
          </div>
          <Badge tone="success">ACTIVE</Badge>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[['Impressions', '12.4k'], ['Clicks', '846'], ['Bookings', '132']].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-sand p-3"><p className="text-[11px] font-black uppercase text-muted">{label}</p><p className="text-title font-black text-teal-dark">{value}</p></div>
          ))}
        </div>
        <div className="mt-4 rounded-2xl border-2 border-amber bg-white p-4">
          <div className="flex items-center justify-between"><SponsoredLabel /><span className="text-caption font-black text-muted">0.6 km</span></div>
          <div className="mt-3 grid h-32 place-items-center rounded-xl bg-teal-light text-5xl">🛁</div>
          <p className="mt-3 font-extrabold text-teal-dark">20% off grooming this week</p>
          <p className="text-body text-muted">Target: active dogs within 3 km</p>
        </div>
      </div>
      <div className="absolute -bottom-7 -left-4 hidden rotate-[-4deg] rounded-3xl bg-teal p-4 text-white shadow-raised sm:block">
        <p className="text-caption font-black uppercase text-white/70">New booking</p>
        <p className="mt-1 font-extrabold">Luna · tomorrow, 10:00</p>
      </div>
      <div className="absolute -right-4 -top-6 hidden rotate-[5deg] rounded-3xl bg-amber-soft p-4 text-amber-ink shadow-card sm:block">
        <p className="text-caption font-black uppercase">Credits</p>
        <p className="text-title font-black">⚡ 1,250</p>
      </div>
    </div>
  );
}

export function PartnerLandingPage() {
  const link = 'text-label font-extrabold text-teal hover:text-teal-dark';
  return (
    <div className="min-h-screen bg-cream">
      <header className="sticky top-0 z-40 border-b border-line bg-cream/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <BrandLogo />
          <nav aria-label="Partner sections" className="hidden items-center gap-6 md:flex">
            <a href="#why" className={link}>Why PetLife</a>
            <a href="#video" className={link}>How it works</a>
            <a href="#services" className={link}>Services</a>
            <a href="#surfaces" className={link}>Placements</a>
            <a href="#faq" className={link}>FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link to="/" className="hidden min-h-11 items-center rounded-pill px-4 text-label font-extrabold text-teal hover:bg-teal-light sm:inline-flex">Owner site</Link>
            <Link to="/partner/login" className="hidden min-h-11 items-center rounded-pill px-4 text-label font-extrabold text-teal hover:bg-teal-light sm:inline-flex">Sign in</Link>
            <Link to="/partner/login?mode=register" className="inline-flex min-h-11 items-center rounded-pill bg-coral px-5 text-label font-black text-coral-ink shadow-coral">Become a partner</Link>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-14 md:grid-cols-[1.02fr_0.98fr] md:pt-20">
        <div>
          <Badge tone="accent">PETLIFE FOR BUSINESS</Badge>
          <h1 className="mt-4 text-display font-black leading-[1.05] text-teal-dark md:text-hero">Turn nearby pet parents into loyal customers</h1>
          <p className="mt-4 max-w-xl text-body-lg text-muted">Create a trusted business profile, publish bookable services and reach owners through feed, Discover, map and PetLife AI — with metrics that connect visibility to real bookings.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/partner/login?mode=register"><Button size="lg">Create partner account</Button></Link>
            <a href="#video"><Button size="lg" variant="outline">Watch the flow</Button></a>
          </div>
          <div className="mt-6 flex flex-wrap gap-2 text-label font-extrabold text-teal">
            {['Vets', 'Pet shops', 'Food stores', 'Grooming', 'Pet hotels', 'Walkers'].map((item) => <span key={item} className="rounded-pill bg-white px-3 py-2 shadow-card">{item}</span>)}
          </div>
        </div>
        <PartnerDashboardPreview />
      </section>

      <section id="why" className="bg-teal py-16 text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 md:grid-cols-3">
          <div className="md:col-span-1">
            <Badge>WHY PETLIFE</Badge>
            <h2 className="mt-3 text-heading text-white">Reach owners at the exact moment of intent</h2>
          </div>
          {[
            ['📍', 'Local by design', 'Campaigns target pet parents by distance, species, breeds and interests — not generic audiences.'],
            ['📅', 'Built for action', 'The CTA can become a real booking request, not just a click that disappears into a website.'],
            ['📊', 'Accountable growth', 'Impressions, clicks, bookings and cost per result stay attached to each campaign.'],
          ].map(([emoji, title, text]) => (
            <div key={title} className="rounded-card bg-white/10 p-6 ring-1 ring-white/15">
              <span className="text-3xl" aria-hidden="true">{emoji}</span>
              <h3 className="mt-3 text-title text-white">{title}</h3>
              <p className="mt-2 text-body text-white/80">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="video" className="mx-auto max-w-6xl px-4 py-16">
        <div className="mx-auto max-w-3xl text-center">
          <Badge tone="accent">THE PARTNER FLOW</Badge>
          <h2 className="mt-3 text-heading">From registration to measurable bookings</h2>
          <p className="mt-3 text-body text-muted">A short Remotion walkthrough of the complete partner journey: account, profile, credits, services, campaigns, bookings and metrics.</p>
        </div>
        <div className="mt-8 overflow-hidden rounded-[28px] shadow-raised ring-1 ring-line">
          <Suspense fallback={<div className="grid aspect-video place-items-center bg-sand font-extrabold text-teal">Loading partner video…</div>}>
            <PartnerFlowPlayer />
          </Suspense>
        </div>
      </section>

      <section className="bg-sand/60 py-16">
        <div className="mx-auto max-w-6xl px-4">
          <div className="max-w-2xl">
            <Badge tone="accent">SIX STEPS</Badge>
            <h2 className="mt-3 text-heading">A complete operating loop for your pet business</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {steps.map((step) => (
              <div key={step.n} className="pl-card p-6">
                <span className="text-caption font-black tracking-[0.2em] text-coral">{step.n}</span>
                <h3 className="mt-3 text-title">{step.title}</h3>
                <p className="mt-2 text-body text-muted">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="services" className="mx-auto max-w-6xl px-4 py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <Badge tone="accent">WHO CAN JOIN</Badge>
            <h2 className="mt-3 text-heading">Built for every pet service</h2>
            <p className="mt-2 text-body text-muted">Use the same portal whether you sell care, time, products or a complete pet experience.</p>
          </div>
          <Link to="/partner/login?mode=register"><Button variant="outline">Start now</Button></Link>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {partnerTypes.map((type) => (
            <article key={type.title} className="pl-card overflow-hidden">
              <div className="aspect-[16/9]"><PartnerServiceArt kind={type.kind} label={type.label} /></div>
              <div className="p-5">
                                <h3 className="text-title">{type.title}</h3>
                <p className="mt-2 text-body text-muted">{type.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="surfaces" className="bg-teal py-16 text-white">
        <div className="mx-auto max-w-6xl px-4">
          <div className="max-w-2xl">
            <Badge>PLACEMENTS</Badge>
            <h2 className="mt-3 text-heading text-white">One campaign, several pet-parent moments</h2>
            <p className="mt-3 text-body text-white/80">Every placement is optional, targeted and labeled. You choose where each campaign can appear.</p>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {surfaces.map((surface) => (
              <div key={surface.title} className="rounded-card bg-white/10 p-6 ring-1 ring-white/15">
                <h3 className="text-title text-white">{surface.title}</h3>
                <p className="mt-2 text-body text-white/80">{surface.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="bg-sand/60 py-16">
        <div className="mx-auto max-w-3xl px-4">
          <h2 className="text-center text-heading">Partner questions</h2>
          <div className="mt-8 space-y-3">
            {faqs.map((faq) => (
              <details key={faq.q} className="pl-card group p-5">
                <summary className="cursor-pointer list-none font-extrabold text-teal-dark">{faq.q}<span className="float-right text-teal transition group-open:rotate-45">+</span></summary>
                <p className="mt-2 text-body text-muted">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-16 text-center">
        <Badge tone="accent">READY WHEN YOU ARE</Badge>
        <h2 className="mt-3 text-heading">Make your business part of the neighborhood pet routine</h2>
        <p className="mx-auto mt-3 max-w-xl text-body text-muted">Create the profile, publish your first service and prepare a campaign in one sitting.</p>
        <Link to="/partner/login?mode=register" className="mt-6 inline-block"><Button size="lg">Become a PetLife partner</Button></Link>
      </section>

      <footer className="border-t border-line bg-white py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-label text-muted md:flex-row">
          <BrandLogo />
          <nav aria-label="Partner footer" className="flex gap-5">
            <a href="#why" className={link}>Why PetLife</a>
            <a href="#video" className={link}>Flow</a>
            <Link to="/" className={link}>For pet owners</Link>
            <Link to="/partner/login" className={link}>Sign in</Link>
          </nav>
          <p>© {new Date().getFullYear()} PetLife. Made for pet businesses too.</p>
        </div>
      </footer>
    </div>
  );
}
