import React, { useEffect, useRef, useState } from 'react';

export function DecisionPill({ decision }: { decision: string }) {
  const norm = decision.toUpperCase();
  if (norm === 'ALLOWED') {
    return (
      <span className="inline-flex items-center gap-space-xxs h-[26px] px-space-sm rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm whitespace-nowrap">
        <span className="material-symbols-outlined text-[15px] icon-filled">verified_user</span>
        <span>Allowed</span>
      </span>
    );
  }
  if (norm === 'BLOCKED') {
    return (
      <span className="inline-flex items-center gap-space-xxs h-[26px] px-space-sm rounded-full bg-status-blocked-bg text-status-blocked font-label-sm text-label-sm whitespace-nowrap">
        <span className="material-symbols-outlined text-[15px] icon-filled">block</span>
        <span>Blocked</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-space-xxs h-[26px] px-space-sm rounded-full bg-status-review-bg text-status-review font-label-sm text-label-sm whitespace-nowrap">
      <span className="material-symbols-outlined text-[15px] icon-filled">hourglass_top</span>
      <span>Review Required</span>
    </span>
  );
}

export function RiskBadge({ risk }: { risk: string }) {
  const norm = risk.toUpperCase();
  if (norm === 'CRITICAL') {
    return (
      <span className="px-space-xs py-space-xxs rounded-md bg-status-blocked text-on-error font-label-sm text-label-sm uppercase whitespace-nowrap">
        Critical
      </span>
    );
  }
  if (norm === 'HIGH') {
    return (
      <span className="px-space-xs py-space-xxs rounded-md bg-status-blocked-bg text-status-blocked font-label-sm text-label-sm uppercase whitespace-nowrap">
        High
      </span>
    );
  }
  if (norm === 'MEDIUM') {
    return (
      <span className="px-space-xs py-space-xxs rounded-md bg-status-review-bg text-status-review font-label-sm text-label-sm uppercase whitespace-nowrap">
        Medium
      </span>
    );
  }
  return (
    <span className="px-space-xs py-space-xxs rounded-md bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm uppercase whitespace-nowrap">
      Low
    </span>
  );
}

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackIcon?: string;
  fallbackLabel?: string;
  fallbackImgSrc?: string;
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackIcon = 'shield',
  fallbackLabel,
  fallbackImgSrc,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    if (!src.startsWith('http')) return;
    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (el && (!el.complete || el.naturalWidth === 0)) {
        setFailed(true);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [src]);

  if (failed && fallbackImgSrc && src !== fallbackImgSrc) {
    return <img src={fallbackImgSrc} alt={alt} className={className} />;
  }

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-wood-medium text-gold-light border border-gold-trim/40 ${className}`}
        aria-label={alt}
      >
        {fallbackLabel ? (
          <span className="font-headline-sm text-headline-sm">{fallbackLabel}</span>
        ) : (
          <span className="material-symbols-outlined text-[24px] icon-filled">{fallbackIcon}</span>
        )}
      </div>
    );
  }

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
