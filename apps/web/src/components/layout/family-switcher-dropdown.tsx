import { useState } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { resolveProjectCapabilities } from '@yunpu/shared'
import {
  Check,
  ChevronDown,
  Copy,
  FolderKanban,
  Globe,
  Pencil,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { FamilyIcon } from '@/components/common/FamilyIcon'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FamilySwitcherModal } from '@/features/dashboard/components/FamilySwitcherModal'
import {
  useFamilyLayoutConfigQuery,
  useProjectQuery,
  useVisibleProjectsQuery,
} from '@/features/dashboard/queries'
import { cn } from '@/lib/utils'

export interface FamilySwitcherDropdownProps {
  projectId: string
  className?: string
}

/**
 * NocoDB 风格家族项目切换下拉菜单（ADR-0197 增补）：
 * - 置于左侧 56px 品牌 Logo 右侧（二级侧栏顶栏 / 家族首页顶栏），全路由统一家族上下文入口；
 * - 支持一键复制家族 ID、多家族快速切换（保留当前业务模块）以及家族常用操作。
 */
export function FamilySwitcherDropdown({
  projectId,
  className,
}: FamilySwitcherDropdownProps) {
  const navigate = useNavigate()
  const pathname = useLocation({ select: (location) => location.pathname })
  const [copied, setCopied] = useState(false)
  const [switcherModalOpen, setSwitcherModalOpen] = useState(false)

  const { data: activeProject } = useProjectQuery(projectId || null)
  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(
    projectId || null
  )
  const { data: visibleProjectsData } = useVisibleProjectsQuery()
  const visibleProjects = visibleProjectsData?.items ?? []

  const iconProject = activeProject
    ? {
        ...activeProject,
        ...(familyLayoutRecord?.layoutConfig
          ? { defaultLayoutConfig: familyLayoutRecord.layoutConfig }
          : {}),
      }
    : null

  const capabilities = resolveProjectCapabilities(activeProject?.myRole)

  const segments = pathname.split('/').filter(Boolean)
  const currentSection =
    segments[0] === 'projects' && segments[1] && segments[2]
      ? segments[2]
      : ''

  const familyList =
    visibleProjects.length > 0
      ? visibleProjects
      : activeProject
        ? [activeProject]
        : []

  const handleCopyProjectId = async () => {
    if (!projectId) return
    try {
      await navigator.clipboard.writeText(projectId)
      setCopied(true)
      toast.success('已复制家族 ID')
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error('复制失败，请手动复制')
    }
  }

  const handleSwitchFamily = (targetProjectId: string) => {
    if (!targetProjectId || targetProjectId === projectId) return
    if (currentSection === 'lineage') {
      void navigate({
        to: '/projects/$projectId/lineage',
        params: { projectId: targetProjectId },
      })
    } else if (currentSection === 'articles') {
      void navigate({
        to: '/projects/$projectId/articles',
        params: { projectId: targetProjectId },
      })
    } else if (currentSection === 'books') {
      void navigate({
        to: '/projects/$projectId/books',
        params: { projectId: targetProjectId },
      })
    } else if (currentSection === 'settings') {
      void navigate({
        to: '/projects/$projectId/settings',
        params: { projectId: targetProjectId },
      })
    } else {
      void navigate({
        to: '/projects/$projectId',
        params: { projectId: targetProjectId },
      })
    }
  }

  const shortProjectId = projectId ? projectId.slice(0, 12) : ''

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type='button'
          data-testid='nc-family-switcher-trigger'
          aria-label={
            activeProject?.name
              ? `当前家族：${activeProject.name}，点击切换家族或打开家族操作`
              : '切换家族'
          }
          className={cn(
            'flex min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors duration-150 hover:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            className
          )}
        >
          <FamilyIcon project={iconProject} size='sm' />
          <span className='truncate text-[13.5px] font-semibold text-foreground'>
            {activeProject?.name ?? '选择家族'}
          </span>
          <ChevronDown
            size={14}
            className='shrink-0 text-muted-foreground'
            aria-hidden='true'
          />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align='start'
        sideOffset={6}
        data-testid='nc-family-switcher-menu'
        className='w-[244px] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-popover)]'
      >
        {projectId && (
          <>
            <div className='flex items-center justify-between gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-[var(--surface-hover)]'>
              <span
                className='truncate font-mono text-[12px] font-semibold text-muted-foreground tabular-nums'
                title={projectId}
              >
                家族 ID：{shortProjectId}
              </span>
              <button
                type='button'
                data-testid='nc-family-switcher-copy-id'
                aria-label='复制家族 ID'
                title='复制完整家族 ID'
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  void handleCopyProjectId()
                }}
                className='inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border border-border bg-background text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground'
              >
                {copied ? (
                  <Check size={12} className='text-primary' aria-hidden='true' />
                ) : (
                  <Copy size={12} aria-hidden='true' />
                )}
              </button>
            </div>
            <DropdownMenuSeparator className='my-1' />
          </>
        )}

        <DropdownMenuGroup>
          <DropdownMenuLabel className='px-2 py-1 text-[11px] font-medium text-muted-foreground'>
            切换家族
          </DropdownMenuLabel>
          <div className='max-h-[188px] overflow-y-auto'>
            {familyList.map((item) => {
              const isActive = item.id === projectId
              return (
                <DropdownMenuItem
                  key={item.id}
                  data-testid={`nc-family-switcher-option-${item.id}`}
                  onSelect={() => handleSwitchFamily(item.id)}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px]',
                    isActive && 'bg-[var(--surface-active)] font-semibold'
                  )}
                >
                  <FamilyIcon project={item} size='xs' />
                  <span className='min-w-0 flex-1 truncate'>{item.name}</span>
                  {isActive && (
                    <Check
                      size={14}
                      className='shrink-0 text-primary'
                      aria-hidden='true'
                    />
                  )}
                </DropdownMenuItem>
              )
            })}
          </div>
          <DropdownMenuItem
            data-testid='nc-family-switcher-manage-all'
            onSelect={() => setSwitcherModalOpen(true)}
            className='mt-0.5 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-muted-foreground'
          >
            <FolderKanban size={14} aria-hidden='true' />
            <span>管理 / 新建家族</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        {projectId &&
          (capabilities.canEditFamilyInfo || capabilities.canManageMembers) && (
            <>
              <DropdownMenuSeparator className='my-1' />
              <DropdownMenuGroup>
                <DropdownMenuLabel className='px-2 py-1 text-[11px] font-medium text-muted-foreground'>
                  家族
                </DropdownMenuLabel>
                {capabilities.canEditFamilyInfo && (
                  <DropdownMenuItem
                    data-testid='nc-family-switcher-rename'
                    onSelect={() =>
                      void navigate({
                        to: '/projects/$projectId/settings',
                        params: { projectId },
                        search: { section: 'info' },
                      })
                    }
                    className='flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px]'
                  >
                    <Pencil size={14} aria-hidden='true' />
                    <span>重命名家族</span>
                  </DropdownMenuItem>
                )}
                {capabilities.canManageMembers && (
                  <DropdownMenuItem
                    data-testid='nc-family-switcher-share'
                    onSelect={() =>
                      void navigate({
                        to: '/projects/$projectId/settings',
                        params: { projectId },
                        search: { section: 'requests', tab: 'invites' },
                      })
                    }
                    className='flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px]'
                  >
                    <Globe size={14} aria-hidden='true' />
                    <span>分享与邀请</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </>
          )}

        {projectId && capabilities.canWrite && (
          <>
            <DropdownMenuSeparator className='my-1' />
            <DropdownMenuGroup>
              <DropdownMenuLabel className='px-2 py-1 text-[11px] font-medium text-muted-foreground'>
                数据
              </DropdownMenuLabel>
              <DropdownMenuItem
                data-testid='nc-family-switcher-import'
                onSelect={() =>
                  void navigate({
                    to: '/projects/$projectId/lineage',
                    params: { projectId },
                  })
                }
                className='flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px]'
              >
                <Upload size={14} aria-hidden='true' />
                <span>导入数据</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}

        {projectId &&
          (capabilities.canAccessSettings || capabilities.canDeleteProject) && (
            <>
              <DropdownMenuSeparator className='my-1' />
              <DropdownMenuGroup>
                {capabilities.canAccessSettings && (
                  <DropdownMenuItem
                    data-testid='nc-family-switcher-settings'
                    onSelect={() =>
                      void navigate({
                        to: '/projects/$projectId/settings',
                        params: { projectId },
                      })
                    }
                    className='flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px]'
                  >
                    <Settings size={14} aria-hidden='true' />
                    <span>家族设置</span>
                  </DropdownMenuItem>
                )}
                {capabilities.canDeleteProject && (
                  <DropdownMenuItem
                    variant='destructive'
                    data-testid='nc-family-switcher-delete'
                    onSelect={() =>
                      void navigate({
                        to: '/projects/$projectId/settings',
                        params: { projectId },
                        search: { section: 'danger' },
                      })
                    }
                    className='flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px]'
                  >
                    <Trash2 size={14} aria-hidden='true' />
                    <span>删除家族</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </>
          )}
      </DropdownMenuContent>
    </DropdownMenu>
    <FamilySwitcherModal
      open={switcherModalOpen}
      onClose={() => setSwitcherModalOpen(false)}
      currentProjectId={projectId}
    />
    </>
  )
}
