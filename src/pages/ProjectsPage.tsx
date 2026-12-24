import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { ArchImage } from '../components/ArchImage';
import { FirestoreCursor, fetchProjectsPage } from '../services/firestoreData';
import { Project } from '../types';
import { formatSqFt } from '../utils/format';

const CATEGORIES = ['All', 'Residential', 'Commercial', 'Renovation', 'Interior'] as const;
const STATUSES = ['All', 'Completed', 'Ongoing'] as const;
const PROJECTS_PAGE_SIZE = 6;

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [category, setCategory] = useState('All');
  const [status, setStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [cursor, setCursor] = useState<FirestoreCursor>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setCursor(null);
    setHasMore(false);
    fetchProjectsPage({ category, status, pageSize: PROJECTS_PAGE_SIZE, cursor: null })
      .then((res) => {
        if (!active) return;
        setProjects(res.items);
        setCursor(res.lastDoc);
        setHasMore(res.hasMore);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category, status]);

  const handleLoadMore = async () => {
    if (!hasMore || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchProjectsPage({ category, status, pageSize: PROJECTS_PAGE_SIZE, cursor });
      setProjects((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.items.filter((p) => !seen.has(p.id))];
      });
      setCursor(res.lastDoc);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const visibleProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q)
    );
  }, [projects, search]);

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-16 lg:px-10">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Portfolio</p>
        <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19]">
          Completed &amp; ongoing projects
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-[#5A544C]">
          Independent residences, full home renovations, corporate studios, and custom interiors across Chennai.
        </p>
      </div>

      {/* Filters */}
      <div className="mt-10 flex flex-col gap-4 border-b border-[#E4DFD8] pb-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#ECE8E1] p-1">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  category === c ? 'bg-[#FFFFFF] text-[#1C1B19] shadow-xs' : 'text-[#5A544C] hover:text-[#1C1B19]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[#ECE8E1] p-1">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  status === s ? 'bg-[#FFFFFF] text-[#1C1B19] shadow-xs' : 'text-[#5A544C] hover:text-[#1C1B19]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A645B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter loaded projects..."
            className="w-full rounded-md border border-[#D4CEC4] bg-[#FFFFFF] py-2 pl-9 pr-3 text-sm focus:border-[#B85C38] focus:outline-none"
          />
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <div className="mt-10 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-80 animate-pulse rounded-lg bg-[#ECE8E1]" />
          ))}
        </div>
      ) : visibleProjects.length === 0 ? (
        <div className="mt-12 rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-12 text-center">
          <p className="text-sm text-[#5A544C]">No projects match those filters.</p>
        </div>
      ) : (
        <div className="mt-10 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {visibleProjects.map((p) => (
            <Link key={p.id} to={`/projects/${p.slug}`} className="group flex flex-col">
              <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#ECE8E1]">
                <ArchImage
                  src={p.images[0]}
                  alt={p.title}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  fallbackLabel={p.title}
                />
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#6A645B]">
                <span>{p.status}</span>
                <span aria-hidden="true">·</span>
                <span>{p.category}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatSqFt(p.areaSqFt)}</span>
              </div>
              <h2 className="mt-1.5 font-display text-xl font-medium text-[#1C1B19] group-hover:text-[#B85C38]">
                {p.title}
              </h2>
              <p className="mt-1 text-xs text-[#6A645B]">{p.location} · {p.completionYear}</p>
              <p className="mt-2 text-sm leading-relaxed text-[#5A544C]">{p.summary}</p>
            </Link>
          ))}
        </div>
      )}

      {/* Cursor Pagination */}
      {hasMore && (
        <div className="mt-12 flex justify-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={handleLoadMore}
            className="rounded-md border border-[#D4CEC4] bg-white px-6 py-2.5 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38] disabled:opacity-50"
          >
            {loadingMore ? 'Loading more projects...' : 'Load More Projects'}
          </button>
        </div>
      )}
    </div>
  );
}
