import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Search, X } from 'lucide-react';
import { ArchImage } from '../components/ArchImage';
import { fetchPublicServices } from '../services/firestoreData';
import { Service } from '../types';

const CATEGORIES = ['All', 'Construction', 'Renovation', 'Interiors', 'Maintenance & Repair'] as const;

export function ServicesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [services, setServices] = useState<Service[]>([]);
  const [category, setCategory] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [activeService, setActiveService] = useState<Service | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchPublicServices()
      .then((list) => {
        if (!active) return;
        setServices(list.filter((s) => s.active !== false));
        const preselected = searchParams.get('selected');
        if (preselected) {
          const found = list.find((s) => s.slug === preselected);
          if (found) setActiveService(found);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [searchParams]);

  const filtered = useMemo(() => {
    return services.filter((s) => {
      const catMatch = category === 'All' || s.category === category;
      const q = query.trim().toLowerCase();
      const qMatch =
        !q || s.title.toLowerCase().includes(q) || s.shortDescription.toLowerCase().includes(q);
      return catMatch && qMatch;
    });
  }, [services, category, query]);

  const openModal = (srv: Service) => {
    setActiveService(srv);
    setSearchParams({ selected: srv.slug });
  };

  const closeModal = () => {
    setActiveService(null);
    setSearchParams({});
  };

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-16 lg:px-10">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Capabilities</p>
        <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19]">
          Construction, renovation &amp; maintenance services
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-[#5A544C]">
          Explore all 15 specialised disciplines handled in-house by our civil engineers, interior architects, and
          certified trades.
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="mt-10 flex flex-col gap-4 border-b border-[#E4DFD8] pb-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#ECE8E1] p-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                category === cat ? 'bg-[#FFFFFF] text-[#1C1B19] shadow-xs' : 'text-[#5A544C] hover:text-[#1C1B19]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A645B]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search services..."
            className="w-full rounded-md border border-[#D4CEC4] bg-[#FFFFFF] py-2 pl-9 pr-3 text-sm text-[#1C1B19] focus:border-[#B85C38] focus:outline-none"
          />
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-80 animate-pulse rounded-lg bg-[#ECE8E1]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-12 rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-12 text-center">
          <p className="text-sm text-[#5A544C]">No services match your current filter.</p>
          <button
            type="button"
            onClick={() => {
              setCategory('All');
              setQuery('');
            }}
            className="mt-4 rounded-md bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((srv) => (
            <article
              key={srv.id}
              className="flex flex-col overflow-hidden rounded-lg border border-[#E4DFD8] bg-[#FFFFFF]"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#ECE8E1]">
                <ArchImage
                  src={srv.image}
                  alt={srv.title}
                  className="h-full w-full object-cover"
                  fallbackLabel={srv.title}
                />
              </div>
              <div className="flex flex-1 flex-col p-6">
                <p className="text-xs text-[#6A645B]">{srv.category}</p>
                <h2 className="mt-1.5 font-display text-xl font-medium text-[#1C1B19]">{srv.title}</h2>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-[#5A544C]">{srv.shortDescription}</p>
                <div className="mt-5 flex items-center gap-4 border-t border-[#E4DFD8] pt-4">
                  <button
                    type="button"
                    onClick={() => openModal(srv)}
                    className="text-xs font-semibold text-[#1C1B19] hover:text-[#B85C38]"
                  >
                    View Scope &amp; Process
                  </button>
                  <Link
                    to={`/quote?service=${encodeURIComponent(srv.title)}&category=${encodeURIComponent(srv.category)}`}
                    className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[#B85C38] hover:text-[#944628]"
                  >
                    Get Quotation
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Service Detail Modal */}
      {activeService && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-[#FFFFFF] shadow-xl">
            <div className="relative aspect-[16/9] w-full bg-[#ECE8E1]">
              <ArchImage src={activeService.image} alt={activeService.title} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close service details"
                className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-[#1C1B19] hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-8">
              <p className="text-xs font-medium text-[#B85C38]">{activeService.category}</p>
              <h2 className="mt-1 font-display text-3xl font-medium text-[#1C1B19]">{activeService.title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-[#5A544C]">{activeService.description}</p>

              <div className="mt-6">
                <h3 className="text-sm font-semibold text-[#1C1B19]">Key Engineering Features</h3>
                <ul className="mt-3 space-y-2">
                  {activeService.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5 text-sm text-[#5A544C]">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#B85C38]" />
                      {f}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 border-t border-[#E4DFD8] pt-6">
                <h3 className="text-sm font-semibold text-[#1C1B19]">Execution Process</h3>
                <ol className="mt-3 grid gap-2 sm:grid-cols-2">
                  {activeService.processSteps.map((step, i) => (
                    <li key={step} className="text-sm text-[#5A544C]">
                      <span className="font-mono text-xs text-[#B85C38]">{`0${i + 1}.`}</span> {step}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="mt-8 flex flex-wrap gap-3 border-t border-[#E4DFD8] pt-6">
                <Link
                  to={`/quote?service=${encodeURIComponent(activeService.title)}&category=${encodeURIComponent(activeService.category)}`}
                  className="rounded-md bg-[#1C1B19] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#B85C38]"
                >
                  Get a Quotation
                </Link>
                <Link
                  to="/contact"
                  className="rounded-md border border-[#D4CEC4] px-5 py-2.5 text-sm font-medium text-[#1C1B19] hover:border-[#1C1B19]"
                >
                  Make General Enquiry
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
