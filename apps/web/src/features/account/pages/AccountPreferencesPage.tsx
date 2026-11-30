import { Root as Radio, Item } from '@radix-ui/react-radio-group'
import { RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useSidebar } from '@/components/ui/sidebar'
import {
  type Collapsible,
  useLayout,
} from '@/context/layout-provider'
import { useTheme, type Theme, type ThemePreset } from '@/context/theme-provider'
import { cn } from '@/lib/utils'
import {
  BUSINESS_SIDEBAR_DEFAULT_WIDTH,
  usePreferencesStore,
} from '@/store/usePreferencesStore'

/** 单个单选项：可访问的中文名称 + 选中态样式。 */
function RadioOption({
  value,
  label,
  groupLabel,
}: {
  value: string
  label: string
  groupLabel: string
}) {
  return (
    <Item
      value={value}
      aria-label={`${groupLabel}：${label}`}
      className={cn(
        'flex min-h-11 flex-1 items-center justify-center rounded-md border border-border px-2 text-[13px] text-muted-foreground outline-none transition-colors',
        'hover:bg-accent hover:text-foreground',
        'focus-visible:ring-2 focus-visible:ring-ring/50',
        'data-[state=checked]:border-primary data-[state=checked]:bg-primary/5 data-[state=checked]:text-foreground'
      )}
    >
      {label}
    </Item>
  )
}

/**
 * 外观与偏好页：迁移自配置抽屉的四组单选，并补齐账号级页面的中文语义。
 */
export function AccountPreferencesPage() {
  const { open, setOpen } = useSidebar()
  const {
    theme,
    setTheme,
    resetTheme,
    defaultTheme,
    preset,
    setPreset,
    resetPreset,
    defaultPreset,
  } = useTheme()
  const {
    variant,
    setVariant,
    defaultVariant,
    collapsible,
    setCollapsible,
    defaultCollapsible,
    sidebarWidth,
    defaultSidebarWidth,
    resetLayout,
  } = useLayout()
  const businessSidebarWidth = usePreferencesStore(
    (state) => state.businessSidebarWidth
  )

  const layoutChoice: 'default' | Collapsible =
    open && collapsible === defaultCollapsible ? 'default' : collapsible

  const handleLayoutChange = (value: string) => {
    if (value === 'default') {
      setOpen(true)
      return
    }
    setOpen(false)
    setCollapsible(value as Collapsible)
  }

  const handleReset = () => {
    setOpen(true)
    resetTheme()
    resetPreset()
    resetLayout()
    toast.success('已重置外观与布局偏好')
  }

  const isDefault =
    theme === defaultTheme &&
    preset === defaultPreset &&
    variant === defaultVariant &&
    open === true &&
    collapsible === defaultCollapsible &&
    sidebarWidth === defaultSidebarWidth &&
    businessSidebarWidth === BUSINESS_SIDEBAR_DEFAULT_WIDTH

  return (
    <section className='space-y-6 border-t border-border pt-6'>
      <div className='space-y-1.5'>
        <h2 className='yp-h3 text-foreground'>外观与偏好</h2>
        <p className='text-[12px] text-muted-foreground'>
          这里的设置保存在当前浏览器中，与你的账号一起跨设备同步。
        </p>
      </div>

      <div className='space-y-1.5'>
        <p className='text-[14px] font-medium text-foreground'>主题模式</p>
        <p className='text-[12px] text-muted-foreground'>
          选择跟随系统，或固定使用浅色 / 深色外观。
        </p>
        <Radio
          value={theme}
          onValueChange={(value) => setTheme(value as Theme)}
          aria-label='主题模式'
          className='flex flex-wrap gap-2'
        >
          <RadioOption value='system' label='跟随系统' groupLabel='主题模式' />
          <RadioOption value='light' label='浅色' groupLabel='主题模式' />
          <RadioOption value='dark' label='深色' groupLabel='主题模式' />
        </Radio>
      </div>

      <div className='space-y-1.5'>
        <p className='text-[14px] font-medium text-foreground'>配色预设</p>
        <p className='text-[12px] text-muted-foreground'>
          预设决定界面的基础色板。
        </p>
        <Radio
          value={preset}
          onValueChange={(value) => setPreset(value as ThemePreset)}
          aria-label='配色预设'
          className='flex flex-wrap gap-2'
        >
          <RadioOption value='default' label='默认冷色' groupLabel='配色预设' />
          <RadioOption
            value='solar-dusk'
            label='暖阳暮色'
            groupLabel='配色预设'
          />
        </Radio>
      </div>

      <div className='max-md:hidden space-y-1.5'>
        <p className='text-[14px] font-medium text-foreground'>组织侧栏样式</p>
        <p className='text-[12px] text-muted-foreground'>
          控制组织侧栏在主区域中的呈现方式。
        </p>
        <Radio
          value={variant}
          onValueChange={(value) =>
            setVariant(value as typeof variant)
          }
          aria-label='组织侧栏样式'
          className='flex flex-wrap gap-2'
        >
          <RadioOption value='sidebar' label='标准' groupLabel='组织侧栏样式' />
          <RadioOption
            value='floating'
            label='悬浮'
            groupLabel='组织侧栏样式'
          />
          <RadioOption value='inset' label='内嵌' groupLabel='组织侧栏样式' />
        </Radio>
      </div>

      <div className='max-md:hidden space-y-1.5'>
        <p className='text-[14px] font-medium text-foreground'>组织侧栏布局</p>
        <p className='text-[12px] text-muted-foreground'>
          选择默认展开、图标折叠，或完全隐藏为抽屉。
        </p>
        <Radio
          value={layoutChoice}
          onValueChange={handleLayoutChange}
          aria-label='组织侧栏布局'
          className='flex flex-wrap gap-2'
        >
          <RadioOption
            value='default'
            label='默认展开'
            groupLabel='组织侧栏布局'
          />
          <RadioOption
            value='icon'
            label='图标折叠'
            groupLabel='组织侧栏布局'
          />
          <RadioOption
            value='offcanvas'
            label='抽屉隐藏'
            groupLabel='组织侧栏布局'
          />
        </Radio>
      </div>

      <div className='border-t border-border pt-6'>
        <Button variant='outline' onClick={handleReset} disabled={isDefault}>
          <RotateCcw aria-hidden='true' className='mr-1.5 size-3.5' />
          重置外观与布局
        </Button>
        <p className='mt-2 text-[12px] text-muted-foreground'>
          会将主题、配色、组织侧栏样式与布局一并恢复为默认值。
        </p>
      </div>
    </section>
  )
}
