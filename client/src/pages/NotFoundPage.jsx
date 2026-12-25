import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="max-w-lg mx-auto px-4 sm:px-6 py-20 text-center">
      <h1 className="text-[2rem] font-bold tracking-[-0.03em] text-neutral-900">
        Page not found
      </h1>
      <p className="mt-2 text-[0.9375rem] text-neutral-600">
        The page you requested does not exist on FindIt.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center justify-center bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors"
      >
        Return to browse
      </Link>
    </main>
  );
}
