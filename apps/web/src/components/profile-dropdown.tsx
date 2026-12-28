import { Link } from '@tanstack/react-router'
import { useAuthStore } from '@/features/auth/useAuthStore'
import useDialogState from '@/hooks/use-dialog-state'
import { cn } from '@/lib/utils'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SignOutDialog } from '@/components/sign-out-dialog'

type ProfileDropdownProps = {
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  triggerClassName?: string
}

function maskPhone(phone: string): string {
  if (/^1\d{10}$/.test(phone)) {
    return `${phone.slice(0, 3)}****${phone.slice(-4)}`
  }
  return phone
}

export function ProfileDropdown({
  side = 'bottom',
  align = 'end',
  sideOffset = 4,
  triggerClassName,
}: ProfileDropdownProps) {
  const [open, setOpen] = useDialogState()
  const user = useAuthStore((s) => s.user)
  const displayName = user?.name || '天天族谱用户'
  const secondaryIdentity = user?.phoneNumber
    ? maskPhone(user.phoneNumber)
    : user?.email || '微信登录用户'
  const initial = displayName.trim().slice(0, 1).toUpperCase() || '云'

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant='ghost'
            aria-label='用户菜单'
            data-testid='nc-profile-dropdown-trigger'
            className={cn('relative h-8 w-8 rounded-full', triggerClassName)}
          >
            <Avatar className='h-8 w-8'>
              <AvatarFallback>{initial}</AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className='w-56'
          side={side}
          align={align}
          sideOffset={sideOffset}
          forceMount
        >
          <DropdownMenuLabel className='font-normal'>
            <div className='flex flex-col gap-1.5'>
              <p className='text-sm leading-none font-medium'>{displayName}</p>
              <p className='text-xs leading-none text-muted-foreground tabular-nums'>
                {secondaryIdentity}
              </p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem asChild>
              <Link to='/account/profile'>我的设置</Link>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant='destructive' onClick={() => setOpen(true)}>
            退出登录
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SignOutDialog open={!!open} onOpenChange={setOpen} />
    </>
  )
}
