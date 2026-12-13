import { createFileRoute } from '@tanstack/react-router';
import { H5CensusPage } from '@/features/census/h5/H5CensusPage';

export const Route = createFileRoute('/c/$code')({
  component: ShortCensusRoute,
});

function ShortCensusRoute() {
  const { code } = Route.useParams();
  return <H5CensusPage code={code} />;
}
