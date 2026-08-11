'use client';

import * as React from 'react';
import { cn } from '../cn';

interface LogoProps {
  /** Width in pixels (height auto-scales) */
  width?: number;
  /** Alt text for screen readers */
  alt?: string;
  /** Additional CSS classes */
  className?: string;
  /** Render text wordmark instead of image (e.g., when logo unavailable) */
  textFallback?: boolean;
}

/**
 * Logo — renders the Rapid Circuitry wordmark.
 *
 * In production, serve /public/logo.png (copy from company.json → branding.logoFile
 * via a build/setup script). Falls back to a styled text wordmark if the image fails
 * to load or textFallback is true.
 *
 * @example
 * <Logo width={180} />
 * <Logo textFallback />
 */
export function Logo({
  width = 180,
  alt = 'Rapid Circuitry',
  className,
  textFallback = false,
}: LogoProps) {
  const [imgFailed, setImgFailed] = React.useState(false);

  if (textFallback || imgFailed) {
    return (
      <span
        className={cn('inline-flex flex-col leading-none select-none', className)}
        aria-label={alt}
      >
        <span
          className="font-bold tracking-widest text-[--color-brand-primary] uppercase"
          style={{ fontSize: Math.round(width / 10) }}
        >
          RAPID CIRCUITRY
        </span>
        <span
          className="text-[--color-brand-secondary] font-normal"
          style={{ fontSize: Math.round(width / 22) }}
        >
          Caropet Technologies Private Limited
        </span>
      </span>
    );
  }

  return (
    <img
      src="/logo.png"
      alt={alt}
      width={width}
      className={cn('object-contain', className)}
      onError={() => setImgFailed(true)}
      loading="eager"
      decoding="async"
    />
  );
}
