import { useState } from 'react';
import { Building2 } from 'lucide-react';

interface ArchImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function ArchImage({ src, alt, className = '', fallbackLabel }: ArchImageProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = src.startsWith('/src/assets/')
    ? `${import.meta.env.BASE_URL}${src.slice(1)}`
    : src;

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#ECE8E1] text-[#6A645B] ${className}`}
        role="img"
        aria-label={alt}
      >
        <Building2 className="h-8 w-8 stroke-[1.25] opacity-60" />
        {fallbackLabel && <span className="mt-2 text-xs tracking-wide">{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
