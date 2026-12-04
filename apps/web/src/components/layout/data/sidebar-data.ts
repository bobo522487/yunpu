import { FolderKanban } from 'lucide-react'
import { type SidebarData } from '../types'

export const sidebarData: SidebarData = {
  user: {
    name: '',
    email: '',
    avatar: '',
  },
  teams: [],
  navGroups: [
    {
      title: '工作台',
      items: [{ title: '家族', url: '/projects', icon: FolderKanban }],
    },
  ],
}
