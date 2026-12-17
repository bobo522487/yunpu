import {
  BookOpenText,
  FolderKanban,
  GitBranch,
  LibraryBig,
  QrCode,
  Settings2,
} from 'lucide-react';

export const railItems = [
  {
    key: 'projects',
    label: '家族',
    accessibleLabel: '家族',
    to: '/projects',
    icon: FolderKanban,
    requiresProject: false,
  },
  {
    key: 'lineage',
    label: '谱系',
    accessibleLabel: '谱系',
    to: '/projects/:projectId/lineage',
    icon: GitBranch,
    requiresProject: true,
  },
  {
    key: 'articles',
    label: '谱文',
    accessibleLabel: '谱文',
    to: '/projects/:projectId/articles',
    icon: BookOpenText,
    requiresProject: true,
  },
  {
    key: 'books',
    label: '谱书',
    accessibleLabel: '谱书',
    to: '/projects/:projectId/books',
    icon: LibraryBig,
    requiresProject: true,
  },
  {
    key: 'census',
    label: '采丁',
    accessibleLabel: '采丁',
    to: '/projects/:projectId/census',
    icon: QrCode,
    requiresProject: true,
  },
  {
    key: 'settings',
    label: '管理',
    accessibleLabel: '家族管理',
    to: '/projects/:projectId/settings',
    icon: Settings2,
    requiresProject: true,
  },
] as const;
