import { getCompanyBrand } from '@/lib/company-config';
import { cn } from '@/lib/utils';
import Image from 'next/image';

interface LogoProps {
  className?: string;
  showSubtitle?: boolean;
  variant?: 'horizontal' | 'stacked' | 'wordmark-only';
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Renders the RAPID CIRCUITRY brand block (logo + wordmark + optional subtitle).
 * Image source is /public/branding/logo.png — copied from
 * ~/Documents/Design-Assets/RAPID_CIRCUITRY-removebg-preview.png in week 1.
 */
export async function Logo({
  className,
  showSubtitle = true,
  variant = 'horizontal',
  size = 'md',
}: LogoProps) {
  const brand = await getCompanyBrand();
  const dim = size === 'sm' ? 28 : size === 'lg' ? 56 : 40;

  return (
    <div
      className={cn(
        'flex items-center gap-3',
        variant === 'stacked' && 'flex-col items-start gap-1',
        className,
      )}
    >
      {variant !== 'wordmark-only' && (
        <Image
          src="/branding/logo.png"
          alt={brand.wordmark}
          width={dim}
          height={dim}
          priority
          className="h-auto w-auto"
        />
      )}

      <div className="flex flex-col leading-tight">
        <span className="font-bold uppercase tracking-wide" style={{ color: brand.primary }}>
          {brand.wordmark}
        </span>
        {showSubtitle && <span className="text-xs text-muted-foreground">{brand.subtitle}</span>}
      </div>
    </div>
  );
}
