import {
  BookOpenText,
  GitBranch,
  Home,
  LibraryBig,
} from 'lucide-react';

export const railItems = [
  {
    key: 'home',
    label: '首页',
    accessibleLabel: '首页',
    to: '/projects/:projectId',
    icon: Home,
    requiresProject: true,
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
] as const;
