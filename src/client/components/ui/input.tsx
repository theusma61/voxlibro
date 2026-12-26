import * as React from 'react';
import { cn } from '@/lib/utils';

const fieldBaseClasses =
  'w-full rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--fg)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--accent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50';

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = 'text', ...props }, ref) => (
    <input ref={ref} type={type} className={cn(fieldBaseClasses, 'h-10', className)} {...props} />
  )
);
Input.displayName = 'Input';

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(fieldBaseClasses, 'min-h-[76px] resize-y', className)} {...props} />
));
Textarea.displayName = 'Textarea';

const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select ref={ref} className={cn(fieldBaseClasses, 'h-10 pr-8 cursor-pointer', className)} {...props}>
    {children}
  </select>
));
NativeSelect.displayName = 'NativeSelect';

const FieldLabel = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn('text-[13px] font-medium text-[var(--fg)] leading-tight', className)}
    {...props}
  />
));
FieldLabel.displayName = 'FieldLabel';

export { Input, Textarea, NativeSelect, FieldLabel };
