import { createFileRoute } from '@tanstack/react-router'
import { FamilyHomePage } from '@/features/dashboard/pages/FamilyHomePage'

export const Route = createFileRoute('/_authenticated/projects/$projectId/')({
  component: ProjectHomeRoute,
})

function ProjectHomeRoute() {
  const { projectId } = Route.useParams()
  return <FamilyHomePage projectId={projectId} />
}
