import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, ChevronDown, ShieldCheck } from 'lucide-react';
import { ArchImage } from '../components/ArchImage';
import { useAuth } from '../context/AuthContext';
import { STATIC_PROJECTS, STATIC_REVIEWS, STATIC_SERVICES } from '../data/staticCatalog';
import { fetchFeaturedProjects, fetchFeaturedServices, fetchPublicReviews } from '../services/firestoreData';
import { Project, Review, Service } from '../types';
import { formatSqFt } from '../utils/format';

const HERO_IMG = '/src/assets/images/hero_modern_villa_1798033752512.jpg';

const PROCESS_STEPS = [
  {
    num: '01.',
    title: 'Site Visit & Brief',
    description:
      'Our senior civil engineer inspects your plot or existing structure, records measurements, and listens to functional requirements.',
  },
  {
    num: '02.',
    title: 'Itemised Quotation',
    description:
      'We prepare a transparent bill of quantities detailing material grades, labour, design, taxes, timeline, and payment stages.',
  },
  {
    num: '03.',
    title: 'Supervised Execution',
    description:
      'A dedicated site supervisor executes structural, MEP, and finishing stages with weekly photo reports inside your dashboard.',
  },
  {
    num: '04.',
    title: 'Verification & Handover',
    description:
      'Every milestone is verified prior to stage billing, concluding with snag clearance, test certificates, and written warranties.',
  },
];

const WHY_US = [
  {
    title: 'No Blind Per-Sq.Ft Promises',
    body: 'Every project starts with an engineering inspection and an itemised quotation—so specifications never shrink mid-build.',
  },
  {
    title: 'Coastal-Grade Structural Discipline',
    body: 'Fe 550D corrosion-resistant steel, sulphate-resistant concreting, and 48-hour pond-tested waterproofing engineered for Chennai.',
  },
  {
    title: 'Immutable Quotation Version History',
    body: 'Compare revisions, approve formally inside your portal, and lock your accepted scope before work or payments commence.',
  },
  {
    title: 'Stage-Wise Milestone Billing',
    body: 'Pay strictly against completed construction stages—booking advance, foundation, structure, roofing, finishing, and handover.',
  },
];

export function HomePage() {
  const { siteContent } = useAuth();
  const [services, setServices] = useState<Service[]>(() =>
    STATIC_SERVICES.filter((s) => s.featured).slice(0, 5)
  );
  const [projects, setProjects] = useState<Project[]>(() => STATIC_PROJECTS.slice(0, 3));
  const [reviews, setReviews] = useState<Review[]>(() => STATIC_REVIEWS);
  const [openFaq, setOpenFaq] = useState<string | null>('faq-01');

  useEffect(() => {
    let active = true;
    Promise.all([fetchFeaturedServices(5), fetchFeaturedProjects(3), fetchPublicReviews(3)]).then(
      ([srvList, prjList, revList]) => {
        if (!active) return;
        setServices(srvList);
        setProjects(prjList);
        setReviews(revList);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const stats = siteContent?.stats || [
    { label: 'Projects Handed Over', value: '180+', detail: 'Residential & commercial since 2011' },
    { label: 'Built-Up Area', value: '1.4M sq.ft', detail: 'Delivered across Chennai & ECR' },
    { label: 'Structural Warranty', value: '10 Years', detail: 'Backed by written handover dossier' },
    { label: 'On-Time Delivery', value: '94%', detail: 'Measured against signed milestone plan' },
  ];

  const faqs = siteContent?.faqs || [];

  return (
    <div>
      {/* Hero Section */}
      <section className="relative h-[620px] lg:h-[680px] w-full overflow-hidden bg-[#1C1B19]">
        <ArchImage
          src={HERO_IMG}
          alt="Contemporary cantilevered residence built by Kaveri Buildcraft at twilight"
          className="h-full w-full object-cover object-center"
          fallbackLabel="Architectural Residence"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#141311]/90 via-[#141311]/45 to-[#141311]/20"
          aria-hidden="true"
        />
        <div className="absolute inset-0 mx-auto flex max-w-[1320px] flex-col justify-end px-6 pb-16 lg:px-10 lg:pb-20">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-2xl"
          >
            <p className="text-sm font-medium tracking-wide text-[#E5C9BA]">
              Chennai · Residential, Commercial &amp; Renovation Engineers
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.35rem,4.4vw,3.9rem)] font-medium leading-[1.08] tracking-tight text-white">
              {siteContent?.heroHeadline || 'Homes and workspaces built to endure coastal time.'}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#E4DFD8]">
              {siteContent?.heroSubheadline ||
                'Turnkey residential construction, structural renovations, and bespoke interiors governed by itemised quotations, engineer supervision, and stage-wise billing.'}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/quote"
                className="inline-flex items-center gap-2 rounded-md bg-[#B85C38] px-6 py-3.5 text-sm font-medium text-white transition-colors hover:bg-[#944628] whitespace-nowrap shrink-0"
              >
                Get a Quote
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/projects"
                className="inline-flex items-center gap-2 rounded-md border border-white/40 bg-white/10 px-6 py-3.5 text-sm font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
              >
                Explore Projects
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Achievements Strip */}
      <section className="border-b border-[#E4DFD8] bg-[#FFFFFF]">
        <div className="mx-auto grid max-w-[1320px] grid-cols-2 divide-y divide-[#E4DFD8] md:grid-cols-4 md:divide-x md:divide-y-0">
          {stats.map((stat) => (
            <div key={stat.label} className="px-6 py-8 lg:px-10">
              <div className="font-display text-3xl font-medium tracking-tight text-[#1C1B19] tabular-nums lg:text-4xl">
                {stat.value}
              </div>
              <div className="mt-2 text-sm font-semibold text-[#1C1B19]">{stat.label}</div>
              <div className="mt-1 text-xs text-[#6A645B]">{stat.detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Core Services (Asymmetric Grid) */}
      <section className="mx-auto max-w-[1320px] px-6 py-20 lg:px-10 lg:py-24">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl">
            <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Core Capabilities</p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#1C1B19] lg:text-4xl">
              Single-window execution from bare plot to finished interior.
            </h2>
          </div>
          <Link
            to="/services"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1C1B19] underline underline-offset-4 decoration-[#B85C38] hover:text-[#B85C38] whitespace-nowrap shrink-0"
          >
            View all 15 services
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {services.map((srv, idx) => (
            <Link
              key={srv.id}
              to={`/services?selected=${srv.slug}`}
              className={`group flex flex-col overflow-hidden rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] transition-colors hover:border-[#B85C38]/60 ${
                idx === 0 ? 'md:col-span-2' : ''
              }`}
            >
              <div className={`w-full overflow-hidden bg-[#ECE8E1] ${idx === 0 ? 'h-72 lg:h-80' : 'h-56'}`}>
                <ArchImage
                  src={srv.image}
                  alt={srv.title}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  fallbackLabel={srv.title}
                />
              </div>
              <div className="flex flex-1 flex-col p-6">
                <p className="text-xs text-[#6A645B]">
                  {`0${idx + 1}.`} {srv.category}
                </p>
                <h3 className="mt-2 font-display text-xl font-medium text-[#1C1B19] group-hover:text-[#B85C38]">
                  {srv.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5A544C]">{srv.shortDescription}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Projects */}
      <section className="border-y border-[#E4DFD8] bg-[#FFFFFF]">
        <div className="mx-auto max-w-[1320px] px-6 py-20 lg:px-10 lg:py-24">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-xl">
              <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Selected Works</p>
              <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#1C1B19] lg:text-4xl">
                Built structures across Chennai neighbourhoods.
              </h2>
            </div>
            <Link
              to="/projects"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1C1B19] underline underline-offset-4 decoration-[#B85C38] hover:text-[#B85C38] whitespace-nowrap shrink-0"
            >
              Explore full gallery
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {projects.map((project) => (
              <Link
                key={project.id}
                to={`/projects/${project.slug}`}
                className="group flex flex-col"
              >
                <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#ECE8E1]">
                  <ArchImage
                    src={project.images[0]}
                    alt={project.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    fallbackLabel={project.title}
                  />
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#6A645B]">
                  <span>{project.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{project.location}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatSqFt(project.areaSqFt)}</span>
                </div>
                <h3 className="mt-1.5 font-display text-xl font-medium text-[#1C1B19] group-hover:text-[#B85C38]">
                  {project.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#5A544C]">{project.summary}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Why Choose Us & Construction Process */}
      <section className="mx-auto max-w-[1320px] px-6 py-20 lg:px-10 lg:py-24">
        <div className="grid gap-14 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Why Choose Us</p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#1C1B19]">
              Accountability engineered into every contract.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#5A544C]">
              Construction stress usually comes from unclear scope and informal billing. Our platform pairs experienced
              civil engineers with documented digital approval at every stage.
            </p>
            <div className="mt-8 space-y-6 border-t border-[#E4DFD8] pt-8">
              {WHY_US.map((item) => (
                <div key={item.title}>
                  <h3 className="flex items-center gap-2 text-base font-semibold text-[#1C1B19]">
                    <ShieldCheck className="h-4 w-4 text-[#B85C38] shrink-0" />
                    {item.title}
                  </h3>
                  <p className="mt-1.5 pl-6 text-sm leading-relaxed text-[#5A544C]">{item.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-8 lg:p-10">
              <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Our Process</p>
              <h2 className="mt-2 font-display text-2xl font-medium tracking-tight text-[#1C1B19]">
                Four measured stages from enquiry to handover
              </h2>
              <div className="mt-8 divide-y divide-[#E4DFD8]">
                {PROCESS_STEPS.map((step) => (
                  <div key={step.num} className="grid gap-2 py-6 first:pt-0 last:pb-0 sm:grid-cols-12 sm:gap-6">
                    <div className="font-mono text-sm font-medium text-[#B85C38] sm:col-span-2">{step.num}</div>
                    <div className="sm:col-span-10">
                      <h3 className="text-base font-semibold text-[#1C1B19]">{step.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#5A544C]">{step.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="border-y border-[#E4DFD8] bg-[#1C1B19] text-[#F7F5F2]">
        <div className="mx-auto max-w-[1320px] px-6 py-20 lg:px-10 lg:py-24">
          <p className="text-xs font-semibold tracking-wide text-[#DF9B7E]">Client Perspectives</p>
          <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-white lg:text-4xl">
            Verified outcomes from completed handovers.
          </h2>
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {reviews.map((rev) => (
              <div key={rev.id} className="flex flex-col justify-between border-t border-[#3A3630] pt-6">
                <div>
                  <p className="text-xs text-[#B8B1A6]">{rev.projectType}</p>
                  <p className="mt-4 text-sm leading-relaxed text-[#EDE9E2]">“{rev.quote}”</p>
                </div>
                <div className="mt-6">
                  <p className="text-xs font-medium text-[#DF9B7E]">{rev.outcome}</p>
                  <div className="mt-3 text-sm font-semibold text-white">{rev.customerName}</div>
                  <div className="text-xs text-[#9C958A]">{rev.roleOrLocality}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="mx-auto max-w-[960px] px-6 py-20 lg:px-10">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Common Questions</p>
          <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#1C1B19]">
            Quotations, milestones, and warranties
          </h2>
        </div>
        <div className="mt-10 divide-y divide-[#E4DFD8] border-y border-[#E4DFD8]">
          {faqs.map((faq) => {
            const isOpen = openFaq === faq.id;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : faq.id)}
                  className="flex w-full items-center justify-between gap-4 py-5 text-left"
                >
                  <span className="text-base font-medium text-[#1C1B19]">{faq.question}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#6A645B] transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <p className="pb-5 pr-8 text-sm leading-relaxed text-[#5A544C]">{faq.answer}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="border-t border-[#E4DFD8] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-[1320px] flex-col items-start justify-between gap-8 px-6 py-16 md:flex-row md:items-center lg:px-10">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-medium tracking-tight text-[#1C1B19]">
              Planning a new build or complete renovation?
            </h2>
            <p className="mt-2 text-sm text-[#5A544C]">
              Share your property details and floor plans for an engineer-reviewed, itemised quotation.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/quote"
              className="rounded-md bg-[#1C1B19] px-6 py-3.5 text-sm font-medium text-white transition-colors hover:bg-[#B85C38] whitespace-nowrap"
            >
              Start Quotation Request
            </Link>
            <Link
              to="/contact"
              className="rounded-md border border-[#D4CEC4] px-6 py-3.5 text-sm font-medium text-[#1C1B19] transition-colors hover:border-[#1C1B19] whitespace-nowrap"
            >
              Schedule Office Visit
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
