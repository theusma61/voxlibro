import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  style?: React.CSSProperties;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  fullWidth?: boolean;
  hideCountsOnMobile?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  fullWidth = false,
  hideCountsOnMobile = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex rounded-[9px] bg-[var(--fill)] p-0.5',
        fullWidth && 'flex w-full',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            style={opt.style}
            className={cn(
              'h-7 rounded-[7px] px-3 text-[13px] font-medium whitespace-nowrap transition-[background-color,box-shadow,color] duration-150 cursor-pointer',
              fullWidth && 'flex-1 px-1.5',
              active
                ? 'bg-[var(--seg-active)] text-[var(--fg)] shadow-[0_1px_2px_rgba(0,0,0,0.14),0_0_0_0.5px_var(--line)]'
                : 'text-[color-mix(in_srgb,var(--fg)_72%,transparent)] hover:text-[var(--fg)]'
            )}
          >
            {opt.label}
            {typeof opt.count === 'number' && (
              <span
                className={cn(
                  'ml-1.5 text-xs tabular-nums text-[var(--muted)]',
                  hideCountsOnMobile && 'hidden sm:inline'
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
