import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

/**
 * Clean 404 fallback page for unknown routes.
 */
export function NotFoundPage() {
  return (
    <main className="relative z-10 max-w-[720px] mx-auto px-4 sm:px-6 pt-10 pb-32">
      <section className="liquid-glass rounded-xl p-6 sm:p-8 flex flex-col items-start gap-4 fade-slide-up">
        <span className="px-3 py-1 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
          404 &middot; PAGE_NOT_FOUND
        </span>
        <div className="flex items-start gap-4">
          <span className="w-11 h-11 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
            <Compass className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface mb-1">
              This page doesn&apos;t exist
            </h1>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              The link may have moved, or the brief ID is invalid. You can start a fresh audit or
              inspect the interactive Sweet Crumbs workspace.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/"
            className="liquid-glass-primary min-h-[44px] px-6 py-2 rounded-full text-light-on-primary dark:text-dark-on-primary text-label-lg inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to New Brief
          </Link>
          <Link
            to="/workspace/demo"
            className="liquid-glass min-h-[44px] px-6 py-2 rounded-full text-light-on-surface dark:text-dark-on-surface text-label-lg inline-flex items-center"
          >
            Open Demo Workspace
          </Link>
        </div>
      </section>
    </main>
  );
}
