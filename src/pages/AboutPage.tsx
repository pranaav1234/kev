import { Link } from 'react-router-dom';
import { ArchImage } from '../components/ArchImage';
import { useAuth } from '../context/AuthContext';

const TEAM_IMG = '/src/assets/images/about_architects_site_1798033753287.jpg';

const MILESTONES = [
  { year: '2011', event: 'Founded in Adyar, Chennai as a residential structural contracting practice.' },
  { year: '2015', event: 'Expanded into comprehensive home renovation, waterproofing, and modular interiors.' },
  { year: '2019', event: 'Established commercial & terracotta facade division serving corporate clients across Guindy and OMR.' },
  { year: '2024', event: 'Launched transparent digital quotation versioning and milestone payment tracking for all owners.' },
];

export function AboutPage() {
  const { siteContent } = useAuth();
  const team = siteContent?.team || [];

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-16 lg:px-10 lg:py-20">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-stretch">
        <div className="flex flex-col justify-center lg:col-span-6">
          <p className="text-xs font-semibold tracking-wide text-[#B85C38]">About {siteContent?.companyName || 'Kaveri Buildcraft'}</p>
          <h1 className="mt-3 font-display text-4xl font-medium leading-[1.12] tracking-tight text-[#1C1B19] lg:text-5xl">
            Structural rigour paired with calm architectural craft.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-[#5A544C]">
            Since 2011, our team of licensed civil engineers, architects, and site supervisors has delivered independent
            residences, corporate offices, and major structural renovations throughout Chennai and East Coast Road.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-[#5A544C]">
            Every build is governed by written material specifications, non-destructive condition checks on existing
            structures, and stage-wise billing tied directly to completed work on site.
          </p>
        </div>
        <div className="lg:col-span-6">
          <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#ECE8E1] lg:h-full">
            <ArchImage
              src={TEAM_IMG}
              alt="Kaveri Buildcraft senior civil engineers reviewing structural blueprints on site"
              className="h-full w-full object-cover"
              fallbackLabel="Engineering Leadership"
            />
          </div>
        </div>
      </div>

      {/* Mission & Vision */}
      <div className="mt-20 grid gap-8 border-y border-[#E4DFD8] py-14 md:grid-cols-2">
        <div>
          <h2 className="font-display text-2xl font-medium text-[#1C1B19]">Our Mission</h2>
          <p className="mt-3 text-sm leading-relaxed text-[#5A544C]">
            To eliminate guesswork from construction and renovation by pairing disciplined civil engineering with clear,
            itemised estimates, documented quality checks, and respectful on-site supervision.
          </p>
        </div>
        <div>
          <h2 className="font-display text-2xl font-medium text-[#1C1B19]">Our Vision</h2>
          <p className="mt-3 text-sm leading-relaxed text-[#5A544C]">
            To be South India’s most trusted single-window building partner—known for enduring structures that age
            gracefully in coastal climates and for complete financial transparency from enquiry to handover.
          </p>
        </div>
      </div>

      {/* Company History */}
      <section className="mt-20">
        <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Company History</p>
        <h2 className="mt-2 font-display text-3xl font-medium text-[#1C1B19]">Fourteen years of steady growth</h2>
        <div className="mt-8 divide-y divide-[#E4DFD8] border-y border-[#E4DFD8]">
          {MILESTONES.map((m) => (
            <div key={m.year} className="grid gap-2 py-5 sm:grid-cols-12">
              <div className="font-mono text-sm font-medium text-[#B85C38] sm:col-span-2">{m.year}</div>
              <div className="text-sm text-[#1C1B19] sm:col-span-10">{m.event}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Leadership Team */}
      <section className="mt-20">
        <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Leadership &amp; Engineers</p>
        <h2 className="mt-2 font-display text-3xl font-medium text-[#1C1B19]">People responsible for your site</h2>
        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {team.map((member) => (
            <div key={member.id} className="rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-6">
              <h3 className="font-display text-lg font-medium text-[#1C1B19]">{member.name}</h3>
              <p className="mt-1 text-sm font-medium text-[#B85C38]">{member.role}</p>
              <p className="mt-3 text-xs text-[#6A645B]">{member.experience}</p>
              <p className="mt-2 text-xs leading-relaxed text-[#5A544C]">{member.specialty}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Quality & Safety */}
      <section className="mt-20 rounded-lg bg-[#1C1B19] p-10 text-[#F7F5F2] lg:p-14">
        <div className="grid gap-10 md:grid-cols-3">
          <div>
            <h3 className="font-display text-xl font-medium text-white">Quality Control</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#B8B1A6]">
              Cube strength tests for every concrete pour, slump verification, pressure testing on concealed pipes, and
              48-hour ponding checks on wet areas.
            </p>
          </div>
          <div>
            <h3 className="font-display text-xl font-medium text-white">Site Safety</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#B8B1A6]">
              Mandatory helmets, harnesses for elevation work, insulated distribution panels, safety netting, and clean
              material stacking at all residential sites.
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <div>
              <h3 className="font-display text-xl font-medium text-white">Ready to meet our engineers?</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#B8B1A6]">
                Book a site assessment or submit your drawings through our quotation portal.
              </p>
            </div>
            <Link
              to="/quote"
              className="mt-6 inline-flex w-fit items-center rounded-md bg-[#B85C38] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#944628]"
            >
              Get a Quote
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
