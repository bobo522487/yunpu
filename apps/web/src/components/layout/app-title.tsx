import { useNavigate } from '@tanstack/react-router'
import { LineageTreeIcon } from '@/components/icons/lineage-tree-icon'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'

export function AppTitle() {
  const navigate = useNavigate()

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size='lg'
          data-testid='nc-ws-sidebar-selector'
          onClick={() => void navigate({ to: '/' })}
          className='h-12 text-sm group-data-[collapsible=icon]:p-0!'
        >
          <div className='flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground'>
            <LineageTreeIcon size={18} strokeWidth={2} />
          </div>
          <div className='grid flex-1 text-start text-sm leading-tight'>
            <span className='truncate font-semibold'>云谱</span>
          </div>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
