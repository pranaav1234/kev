import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import { ArchImage } from '../components/ArchImage';
import { fetchProjectBySlug } from '../services/firestoreData';
import { Project } from '../types';
import { formatSqFt } from '../utils/format';

export function ProjectDetailPage() {
  const { slug } = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [comparePos, setComparePos] = useState(50);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedImage(0);
    if (!slug) {
      setProject(null);
      setLoading(false);
      return () => {
        active = false;
      };
    }
    fetchProjectBySlug(slug)
      .then((found) => {
        if (!active) return;
        setProject(found);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-20">
        <div className="h-96 animate-pulse rounded-lg bg-[#ECE8E1]" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-24 text-center">
        <h1 className="font-display text-3xl text-[#1C1B19]">Project not found</h1>
        <Link to="/projects" className="mt-4 inline-block text-sm font-medium text-[#B85C38] underline">
          Return to gallery
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-14 lg:px-10">
      <Link to="/projects" className="inline-flex items-center gap-1.5 text-sm text-[#5A544C] hover:text-[#1C1B19]">
        <ArrowLeft className="h-4 w-4" />
        Back to Projects
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="aspect-[16/10] w-full overflow-hidden rounded-lg bg-[#ECE8E1]">
            <ArchImage
              src={project.images[selectedImage] || project.images[0]}
              alt={project.title}
              className="h-full w-full object-cover"
            />
          </div>
          {project.images.length > 1 && (
            <div className="mt-4 flex gap-3 overflow-x-auto">
              {project.images.map((img, i) => (
                <button
                  key={img + i}
                  type="button"
                  onClick={() => setSelectedImage(i)}
                  className={`h-20 w-28 shrink-0 overflow-hidden rounded-md border-2 ${
                    i === selectedImage ? 'border-[#B85C38]' : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <ArchImage src={img} alt={`${project.title} view ${i + 1}`} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4">
          <p className="text-xs font-medium text-[#B85C38]">
            {project.category} · {project.status}
          </p>
          <h1 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#1C1B19]">
            {project.title}
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#5A544C]">{project.description}</p>

          <dl className="mt-8 divide-y divide-[#E4DFD8] border-y border-[#E4DFD8] text-sm">
            <div className="flex justify-between py-3">
              <dt className="text-[#6A645B]">Location</dt>
              <dd className="font-medium text-[#1C1B19]">{project.location}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-[#6A645B]">Built-Up Area</dt>
              <dd className="font-mono font-medium text-[#1C1B19] tabular-nums">{formatSqFt(project.areaSqFt)}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-[#6A645B]">Duration</dt>
              <dd className="font-medium text-[#1C1B19] tabular-nums">{project.durationMonths} months</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-[#6A645B]">Year</dt>
              <dd className="font-mono font-medium text-[#1C1B19] tabular-nums">{project.completionYear}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-[#6A645B]">Client Type</dt>
              <dd className="font-medium text-[#1C1B19]">{project.clientType}</dd>
            </div>
          </dl>

          <Link
            to={`/quote?service=${encodeURIComponent(project.category === 'Renovation' ? 'Complete House Renovation' : project.category === 'Commercial' ? 'Commercial Construction' : 'New Home Construction')}`}
            className="mt-8 flex w-full items-center justify-center rounded-md bg-[#1C1B19] px-5 py-3 text-sm font-medium text-white hover:bg-[#B85C38]"
          >
            Request Similar Project Quote
          </Link>
        </div>
      </div>

      {/* Scope Highlights */}
      <section className="mt-14 border-t border-[#E4DFD8] pt-10">
        <h2 className="font-display text-2xl font-medium text-[#1C1B19]">Scope &amp; Engineering Highlights</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {project.scopeHighlights.map((item) => (
            <div key={item} className="flex items-start gap-2.5 text-sm text-[#5A544C]">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#B85C38]" />
              {item}
            </div>
          ))}
        </div>
      </section>

      {/* Before / After Comparison */}
      {project.beforeImage && project.afterImage && (
        <section className="mt-14 border-t border-[#E4DFD8] pt-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-medium text-[#1C1B19]">Transformation Comparison</h2>
              <p className="mt-1 text-sm text-[#5A544C]">Drag the slider to compare site stage and finished space.</p>
            </div>
          </div>
          <div className="relative mt-6 aspect-[16/9] w-full max-w-4xl overflow-hidden rounded-lg bg-[#ECE8E1]">
            <ArchImage src={project.afterImage} alt="After renovation" className="h-full w-full object-cover" />
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
            >
              <ArchImage src={project.beforeImage} alt="During execution" className="h-full w-full object-cover" />
            </div>
            <div
              className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-white"
              style={{ left: `${comparePos}%` }}
            />
            <span className="absolute left-3 top-3 rounded bg-[#1C1B19]/75 px-2.5 py-1 text-xs text-white">
              Site Stage
            </span>
            <span className="absolute right-3 top-3 rounded bg-[#1C1B19]/75 px-2.5 py-1 text-xs text-white">
              Completed
            </span>
            <input
              type="range"
              min={5}
              max={95}
              value={comparePos}
              onChange={(e) => setComparePos(Number(e.target.value))}
              aria-label="Before and after slider"
              className="absolute bottom-4 left-1/2 w-64 -translate-x-1/2 accent-[#B85C38]"
            />
          </div>
        </section>
      )}
    </div>
  );
}
