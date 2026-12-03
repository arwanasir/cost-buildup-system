import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom';

/** Friendly page for unknown addresses and unexpected screen errors. */
export function RouteErrorPage() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 p-6 text-center dark:bg-gray-950">
      <div className="max-w-md">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
          {notFound ? 'This page does not exist' : 'Something went wrong'}
        </h1>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
          {notFound
            ? 'The address may be mistyped, or the page may have moved. Use the menu to find what you need.'
            : 'We could not show this screen. Please go back and try again. If it keeps happening, contact your administrator.'}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => window.history.back()}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Go back
          </button>
          <Link
            to="/"
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
