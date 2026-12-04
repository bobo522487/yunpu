import type { ReactNode } from 'react'
import Breadcrumb from '@/components/common/Breadcrumb'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'

type AppHeaderProps = {
  leading?: ReactNode
  center?: ReactNode
  actions?: ReactNode
  showGlobalControls?: boolean
}

export function AppHeader({
  leading,
  center,
  actions,
  showGlobalControls = true,
}: AppHeaderProps) {
  return (
    <header
      data-slot='main-content-header'
      className='relative flex h-12 w-full min-w-0 shrink-0 items-center gap-2 bg-background px-3 shadow-[inset_0_-1px_0_var(--border)] md:h-14'
    >
      {leading}
      <div className='min-w-0 flex-1'>
        <Breadcrumb />
      </div>
      {center && (
        <div className='pointer-events-none absolute inset-0 flex items-center justify-center'>
          <div className='pointer-events-auto'>{center}</div>
        </div>
      )}
      <div className='relative z-10 flex shrink-0 items-center justify-end gap-2'>
        {actions}
        {showGlobalControls && (
          <>
            <Search className='hidden sm:flex' />
            <ThemeSwitch />
            <ProfileDropdown />
          </>
        )}
      </div>
    </header>
  )
}
