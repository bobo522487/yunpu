import React, { useState } from 'react'
import { WorkspaceLogoIcon } from '@/components/common/YunpuIcons'
import { cn } from '../../../lib/utils'

/**
 * 认证页左侧品牌舞台（ADR-0222 / ADR-0226）：
 * 白色品牌印记 + 主标题 + 三个领域预览胶囊（世系 / 谱文 / 谱书）与真实界面截图窗口。
 * 三张截图由整屏实拍图裁去浏览器外壳与滚动条后生成（见 ADR-0226 的资产规格）。
 */

type PreviewKey = 'lineage' | 'article' | 'book'

const tabIcon = (path: React.ReactNode) =>
  function TabIcon({ className }: { className?: string }) {
    return (
      <svg
        width={16}
        height={16}
        viewBox='0 0 16 16'
        fill='none'
        stroke='currentColor'
        strokeWidth={1.33}
        strokeLinecap='round'
        strokeLinejoin='round'
        className={className}
        aria-hidden='true'
      >
        {path}
      </svg>
    )
  }

const LineageTabIcon = tabIcon(
  <>
    <circle cx='8' cy='3' r='1.6' />
    <circle cx='4' cy='12.6' r='1.6' />
    <circle cx='12' cy='12.6' r='1.6' />
    <path d='M8 4.6v2.2M4 11V9.4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1V11' />
  </>
)

const ArticleTabIcon = tabIcon(
  <>
    <path d='M4 2.5h5.2L12.5 6v7.5H4z' />
    <path d='M9 2.5V6h3.5M6.2 8.4h3.6M6.2 10.8h3.6' />
  </>
)

const BookTabIcon = tabIcon(
  <>
    <path d='M8 4.2C6.8 3.3 5.2 3 3 3.2v9c2.2-.2 3.8.1 5 1 1.2-.9 2.8-1.2 5-1v-9C10.8 3 9.2 3.3 8 4.2z' />
    <path d='M8 4.2v9' />
  </>
)

interface PreviewSlide {
  key: PreviewKey
  label: string
  Icon: React.ComponentType<{ className?: string }>
  image: string
  /** 出血窗口只露出横版截图的一部分宽度，按各图主体位置设定取景锚点。 */
  focus: string
}

const SLIDES: PreviewSlide[] = [
  {
    key: 'lineage',
    label: '世系',
    Icon: LineageTabIcon,
    image: '/images/auth/preview-lineage.webp',
    focus: 'left top',
  },
  {
    key: 'article',
    label: '谱文',
    Icon: ArticleTabIcon,
    image: '/images/auth/preview-article.webp',
    focus: 'left top',
  },
  {
    key: 'book',
    label: '谱书',
    Icon: BookTabIcon,
    image: '/images/auth/preview-book.webp',
    focus: 'left top',
  },
]

const AuthPreviewStage: React.FC = () => {
  const [active, setActive] = useState<PreviewKey>('lineage')

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const delta = e.key === 'ArrowRight' ? 1 : -1
    const next = SLIDES[(idx + delta + SLIDES.length) % SLIDES.length]
    setActive(next.key)
  }

  return (
    <aside className='yp-auth-stage relative hidden w-[48%] max-w-[960px] flex-none flex-col overflow-hidden pt-12 text-white lg:flex'>
      {/* 顶部品牌印记 */}
      <div className='flex items-center gap-2.5 px-12'>
        <span className='inline-flex [--primary-foreground:#2645c8] [--primary:#ffffff]'>
          <WorkspaceLogoIcon size={26} />
        </span>
        <span className='text-[20px] leading-none font-bold tracking-tight text-white select-none'>
          天天族谱
        </span>
      </div>

      {/* 主标题 */}
      <div className='mt-12 max-w-[560px] px-12'>
        <h2 className='yp-auth-stage-heading'>修一部传世的家族谱。</h2>
        <p className='mt-4 mb-0 text-[16px] leading-[28px] font-medium tracking-[-0.02em] text-[#D6E0FF]'>
          面向世系、谱文与谱书成书的宗亲协作平台。
        </p>
      </div>

      {/* 预览胶囊与截图窗口 */}
      <div className='relative mt-10 h-full min-h-0 flex-1'>
        <div className='px-12'>
          <div
            role='tablist'
            aria-label='预览'
            className='yp-auth-tabs inline-flex items-center gap-0.5 rounded-full bg-white/12 p-1 backdrop-blur-sm'
          >
            {SLIDES.map((slide, idx) => {
              const selected = slide.key === active
              const Icon = slide.Icon
              return (
                <button
                  key={slide.key}
                  type='button'
                  role='tab'
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActive(slide.key)}
                  onKeyDown={(e) => handleKeyDown(e, idx)}
                  className={cn(
                    'flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] leading-[18px] font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none',
                    selected
                      ? 'bg-white text-[#16161a]'
                      : 'text-white/85 hover:text-white'
                  )}
                >
                  <Icon className={selected ? 'text-[#3366ff]' : undefined} />
                  {slide.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* 三张截图叠放，仅激活项可见，切换时交叉淡入 */}
        <div
          aria-hidden='true'
          className='yp-auth-window pointer-events-none absolute top-14 right-0 bottom-0 left-12 overflow-hidden rounded-tl-xl bg-white select-none'
        >
          {SLIDES.map((slide) => (
            <img
              key={slide.key}
              src={slide.image}
              alt=''
              draggable={false}
              decoding='async'
              className={cn(
                'absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ease-out',
                slide.key === active ? 'opacity-100' : 'opacity-0'
              )}
              style={{ objectPosition: slide.focus }}
            />
          ))}
        </div>
      </div>
    </aside>
  )
}

export default AuthPreviewStage
