import { createFileRoute } from '@tanstack/react-router'
import CensusWorkspacePage from '@/features/census/pages/CensusWorkspacePage'

export const Route = createFileRoute('/_authenticated/projects/$projectId/census')({
  component: CensusWorkspacePage,
})
