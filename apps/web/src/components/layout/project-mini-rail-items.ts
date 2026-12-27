import {
  BookOpenText,
  Home,
  LibraryBig,
  Settings,
} from 'lucide-react';
import { LineageTreeIcon } from '@/components/icons/lineage-tree-icon';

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
    label: '世系',
    accessibleLabel: '世系',
    to: '/projects/:projectId/lineage',
    icon: LineageTreeIcon,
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
    key: 'settings',
    label: '设置',
    accessibleLabel: '设置',
    to: '/projects/:projectId/settings',
    icon: Settings,
    requiresProject: true,
  },
] as const;
