import { Check, FileText, Globe, PenTool, Smartphone } from 'lucide-react';

const PROJECT_OPTIONS = [
  {
    value: 'website',
    label: 'Website',
    subtitle: 'Pages, CMS, domain & launch',
    Icon: Globe,
  },
  {
    value: 'mobile_app',
    label: 'Mobile App',
    subtitle: 'iOS, Android, auth & stores',
    Icon: Smartphone,
  },
  {
    value: 'design',
    label: 'Design',
    subtitle: 'UI/UX, brand, formats & assets',
    Icon: PenTool,
  },
  {
    value: 'general',
    label: 'General',
    subtitle: 'Any freelance or studio scope',
    Icon: FileText,
  },
];

/**
 * 4-tile radio selector for ProjectType ('website' | 'mobile_app' | 'design' | 'general').
 * Props: value (string), onChange ((nextType: string) => void).
 */
export function ProjectTypeSelect({ value, onChange }) {
  return (
    <div>
      <p className="text-label-lg text-light-on-surface dark:text-dark-on-surface mb-3">
        Project type
      </p>
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        role="radiogroup"
        aria-label="Project type"
      >
        {PROJECT_OPTIONS.map(({ value: optionValue, label, subtitle, Icon }) => {
          const selected = value === optionValue;
          return (
            <button
              key={optionValue}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(optionValue)}
              className={`liquid-glass interactive-card rounded-lg p-3 md:p-4 text-left flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer ${
                selected
                  ? 'ring-2 ring-light-primary dark:ring-dark-primary bg-light-primary-tint/55 dark:bg-dark-primary-tint/55'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-9 h-9 rounded-full bg-light-primary-tint/80 dark:bg-dark-primary-tint/80 flex items-center justify-center">
                  <Icon className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                </span>
                {selected && (
                  <span className="flex w-5 h-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary items-center justify-center">
                    <Check className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
                  </span>
                )}
              </div>
              <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                {label}
              </span>
              <span className="hidden sm:block text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {subtitle}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
