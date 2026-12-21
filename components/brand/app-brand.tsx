import { cn } from '@/lib/cn';

type AppBrandProps = {
  className?: string;
  kind?: 'mark' | 'wordmark';
};

export function AppBrand({ className, kind = 'wordmark' }: AppBrandProps) {
  const mark = (
    <svg
      viewBox="0 0 64 64"
      width="36"
      aria-hidden={kind === 'wordmark'}
      className={cn('app-brand-mark', kind === 'mark' && className)}
      role={kind === 'mark' ? 'img' : undefined}
      aria-label={kind === 'mark' ? 'Daniel Trindade' : undefined}
    >
      <rect width="64" height="64" rx="15" fill="#2556D8" />
      <g transform="matrix(1 0 -.14 1 4.48 0)">
        <path fill="#fff" fillRule="evenodd" d="M8 16h12a16 16 0 0 1 0 32H8zm8 8v16h4a8 8 0 1 0 0-16z" />
        <path fill="#AFD9FF" d="M32 16h24v8h-7v24h-8V24h-3a20 20 0 0 0-6-8Z" />
      </g>
    </svg>
  );

  if (kind === 'mark') return mark;

  return (
    <span className={cn('app-brand-wordmark', className)}>
      {mark}
      <span className="app-brand-name">Daniel Trindade</span>
    </span>
  );
}
