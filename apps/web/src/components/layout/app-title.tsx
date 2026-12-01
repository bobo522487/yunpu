import { Link } from '@tanstack/react-router'
import { ChevronsUpDown, Command, Home, Settings } from 'lucide-react'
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
import { useCurrentOrganization } from '@/features/dashboard/queries'

export function AppTitle() {
  const { isMobile } = useSidebar()
  const organization = useCurrentOrganization()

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
              {organization?.name ?? '个人空间'}
            </DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link to='/projects'>
                <Home />
                个人空间
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {organization ? (
              <DropdownMenuItem asChild>
                <Link to='/settings'>
                  <Settings />
                  组织设置
                </Link>
              </DropdownMenuItem>
            ) : (
              <div title='请先创建或加入组织后再访问组织设置'>
                <DropdownMenuItem
                  disabled
                  title='请先创建或加入组织后再访问组织设置'
                >
                  <Settings />
                  组织设置
                </DropdownMenuItem>
              </div>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
