import { createFileRoute } from '@tanstack/react-router'
import {
  parseFamilyManagementSearch,
  type FamilyManagementSearch,
} from '@/features/project/familyManagementSection'
import ProjectSettingsPage from '@/features/project/pages/ProjectSettingsPage'

export const Route = createFileRoute('/_authenticated/projects/$projectId/settings')({
  validateSearch: (search: Record<string, unknown>): FamilyManagementSearch =>
    parseFamilyManagementSearch(search),
  component: ProjectSettingsPage,
})
