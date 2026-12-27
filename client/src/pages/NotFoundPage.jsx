import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="max-w-lg mx-auto px-4 sm:px-6 py-16 sm:py-20">
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-8 sm:p-10 text-center">
        <span className="inline-flex items-center rounded-full border border-neutral-200 bg-accent-subtle px-3 py-0.5 font-mono-tabular text-[0.75rem] font-semibold tracking-[0.06em] text-accent">
          404
        </span>
        <h1 className="mt-4 text-[2rem] font-bold tracking-[-0.03em] text-neutral-900">
          Page not found
        </h1>
        <p className="mt-2 text-[0.9375rem] text-neutral-600">
          The page you requested does not exist on FindIt.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors"
        >
          Return to browse
        </Link>
      </div>
    </main>
  );
}
