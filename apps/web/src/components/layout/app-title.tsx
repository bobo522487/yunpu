import { useNavigate } from '@tanstack/react-router'
import { Check, ChevronsUpDown, Command, Home } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import {
  useCurrentOrganization,
  useOrganizationProjectActions,
  useOrganizationsQuery,
} from '@/features/dashboard/queries'

export function AppTitle() {
  const { isMobile } = useSidebar()
  const navigate = useNavigate()
  const organization = useCurrentOrganization()
  const organizationsQuery = useOrganizationsQuery()
  const { switchOrganization } = useOrganizationProjectActions()

  const organizations = organizationsQuery.data?.organizations ?? []

  const handleSwitchOrg = async (orgId: string) => {
    if (orgId === organization?.id) {
      void navigate({ to: '/projects' })
      return
    }
    await switchOrganization(orgId)
    void navigate({ to: '/projects' })
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size='lg'
              data-testid='nc-ws-sidebar-selector'
              className='h-12 text-sm group-data-[collapsible=icon]:p-0! data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground'
            >
              <div className='flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground'>
                <Command className='size-4' />
              </div>
              <div className='grid flex-1 text-start text-sm leading-tight'>
                <span className='truncate font-semibold'>
                  {organization?.name ?? '个人空间'}
                </span>
              </div>
              <ChevronsUpDown className='ms-auto size-4' />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className='w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg'
            align='start'
            side={isMobile ? 'bottom' : 'right'}
            sideOffset={4}
          >
            <DropdownMenuLabel className='text-xs text-muted-foreground'>
              切换空间
            </DropdownMenuLabel>
            {organizations.length > 0 ? (
              organizations.map((org) => {
                const isCurrent = org.id === organization?.id
                return (
                  <DropdownMenuItem
                    key={org.id}
                    onClick={() => void handleSwitchOrg(org.id)}
                    className='flex items-center justify-between gap-2'
                  >
                    <span className='flex min-w-0 items-center gap-2'>
                      <Home className='size-4 shrink-0 text-muted-foreground' />
                      <span className='truncate'>{org.name}</span>
                      {org.isCollaboratorOnly && (
                        <span className='shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary'>
                          单家族协作
                        </span>
                      )}
                    </span>
                    {isCurrent && (
                      <Check className='size-3.5 shrink-0 text-primary' />
                    )}
                  </DropdownMenuItem>
                )
              })
            ) : (
              <DropdownMenuItem
                onClick={() => void navigate({ to: '/projects' })}
              >
                <Home className='size-4' />
                个人空间
              </DropdownMenuItem>
            )}
            {organizations.length > 1 && <DropdownMenuSeparator />}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
