/**
 * Reusable pill/rounded button with BriefReady glass, primary, WhatsApp, and danger variants.
 * Props: variant ('glass'|'primary'|'whatsapp'|'ghost'|'danger'), size ('sm'|'md'|'lg'),
 * className, children, ...rest native button props.
 */
export function Button({
  variant = 'glass',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...rest
}) {
  const variantClasses = {
    glass:
      'liquid-glass text-light-on-surface dark:text-dark-on-surface hover:scale-[1.02] active:scale-95',
    primary:
      'liquid-glass-primary text-light-on-primary dark:text-dark-on-primary hover:scale-[1.02] active:scale-95',
    whatsapp:
      'liquid-glass-whatsapp text-white hover:scale-[1.02] active:scale-95',
    ghost:
      'bg-transparent text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-muted/70 dark:hover:bg-dark-surface-muted/70 active:scale-95',
    danger:
      'bg-missing text-white hover:opacity-95 active:scale-95 shadow-sm',
  };

  const sizeClasses = {
    sm: 'min-h-[36px] px-3 py-1 text-label-sm',
    md: 'min-h-[44px] px-4 py-2 text-label-lg',
    lg: 'min-h-[48px] px-8 py-3 text-label-lg',
  };

  return (
    <button
      type={type}
      className={`rounded-full font-headline inline-flex items-center justify-center gap-2 transition-all duration-micro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary disabled:opacity-50 disabled:pointer-events-none cursor-pointer whitespace-nowrap ${
        variantClasses[variant] || variantClasses.glass
      } ${sizeClasses[size] || sizeClasses.md} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
