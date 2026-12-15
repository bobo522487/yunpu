import { Navigate, createFileRoute } from '@tanstack/react-router';
import { H5CensusPage } from '@/features/census/h5/H5CensusPage';

interface CensusMpSearch {
  code?: string;
}

export const Route = createFileRoute('/census/mp')({
  validateSearch: (search: Record<string, unknown>): CensusMpSearch => ({
    code: typeof search.code === 'string' ? search.code.trim() : undefined,
  }),
  component: CensusMpCompatRoute,
});

function CensusMpCompatRoute() {
  const { code } = Route.useSearch();
  if (code) {
    return <Navigate to='/c/$code' params={{ code }} replace />;
  }
  return <H5CensusPage />;
}
