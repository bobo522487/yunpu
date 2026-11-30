import React, { useMemo, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ListTree,
  Palette,
  Plus,
  Save,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useActiveProject } from '../../../hooks/useActiveProject'
import { errorMessage } from '../../../lib/api'
import { useBookStore } from '../../../store/useBookStore'
import { useProjectArticlesSnapshot } from '../../articles/queries'
import { buildLineageGraphIndex } from '../../lineage/domain/lineageGraphIndex'
import { useProjectLineageSnapshot } from '../../lineage/queries'
import { auditBookArticles } from '../domain/bookArticleAudit'
import { useBookActions, useBooksQuery } from '../queries'
import type { BookStep } from '../types'
import { BookCatalogStep } from './BookCatalogStep'
import { BookEditionsStep } from './BookEditionsStep'
import { BookLayoutStep } from './BookLayoutStep'
import { BookMetaModal } from './BookMetaModal'
import { HelpTipButton, type HelpTipKey } from './HelpTipButton'

const STEPS: Array<{
  id: BookStep
  stepNum: string
  label: string
  tipKey: HelpTipKey
  icon: React.FC<{ size?: number; className?: string }>
}> = [
  {
    id: 'catalog',
    stepNum: '第一步',
    label: '目录编排',
    tipKey: 'book-catalog',
    icon: ListTree,
  },
  {
    id: 'layout',
    stepNum: '第二步',
    label: '设置版式',
    tipKey: 'book-layout',
    icon: Palette,
  },
  {
    id: 'editions',
    stepNum: '第三步',
    label: '查看谱例',
    tipKey: 'book-editions',
    icon: BookOpen,
  },
]

export const BookWorkspace: React.FC = () => {
  const {
    projectId: activeProjectId,
    project: activeProject,
    surname: projectSurname,
  } = useActiveProject()

  const { articlesByKey } = useProjectArticlesSnapshot(activeProjectId)
  const { lineageTree, personsByChart, graphPayloads } =
    useProjectLineageSnapshot(activeProjectId)

  const lineageIndex = useMemo(
    () =>
      buildLineageGraphIndex({
        persons: graphPayloads.flatMap((payload) => payload?.persons ?? []),
        relations: graphPayloads.flatMap((payload) => payload?.relations ?? []),
        projections: graphPayloads.flatMap(
          (payload) => payload?.projections ?? []
        ),
      }),
    [graphPayloads]
  )

  const { data: books = [], isPending: booksLoading } =
    useBooksQuery(activeProjectId)
  const selectedBookIdByProject = useBookStore((s) => s.selectedBookIdByProject)
  const activeStepByBook = useBookStore((s) => s.activeStepByBook)
  const setActiveStep = useBookStore((s) => s.setActiveStep)
  const { touchBookSaved, generateEdition, createBook } =
    useBookActions(activeProjectId)

  const [savedFeedback, setSavedFeedback] = useState(false)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)

  const selectedBookId =
    selectedBookIdByProject[activeProjectId] || books[0]?.id || ''

  const activeBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) || books[0] || null,
    [books, selectedBookId]
  )

  const activeStep: BookStep = activeBook
    ? activeStepByBook[activeBook.id] || 'catalog'
    : 'catalog'

  const catalogAuditIssues = useMemo(() => {
    if (!activeBook) return []
    return auditBookArticles(activeProjectId, activeBook, articlesByKey)
  }, [activeProjectId, activeBook, articlesByKey])

  const handleSave = async () => {
    if (!activeBook) return
    try {
      await touchBookSaved(activeBook.id)
      setSavedFeedback(true)
      setTimeout(() => setSavedFeedback(false), 2000)
    } catch (err) {
      toast.error(`保存谱书失败：${errorMessage(err)}`)
    }
  }

  const handleGenerateEdition = async () => {
    if (!activeBook) return
    try {
      const created = await generateEdition(activeBook.id, {
        articlesByKey,
        lineageTree,
        personsByChart,
        index: lineageIndex,
        projectSurname: projectSurname || undefined,
      })
      if (created) {
        setActiveStep(activeBook.id, 'editions')
      }
    } catch (err) {
      toast.error(`生成谱例失败：${errorMessage(err)}`)
    }
  }

  if (booksLoading && !activeBook) {
    return (
      <div className='flex flex-1 items-center justify-center bg-background p-6 text-[13px] text-muted-foreground'>
        正在加载谱书...
      </div>
    )
  }

  if (!activeBook) {
    return (
      <div className='flex flex-1 items-center justify-center bg-background p-6'>
        <div className='w-full max-w-md space-y-4 rounded-xl border border-dashed border-border bg-card p-8 text-center'>
          <div className='mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-[var(--surface-subtle)] text-primary'>
            <BookOpen size={22} />
          </div>
          <div className='space-y-1.5'>
            <h2 className='yp-h2 text-foreground'>暂无谱书项目</h2>
            <p className='text-[13px] leading-relaxed text-muted-foreground'>
              创建一部谱书后，即可按「目录编排 → 设置版式 →
              查看谱例」三步流程汇编家族谱系与谱文。
            </p>
          </div>
          <Button
            type='button'
            onClick={() => setIsCreateModalOpen(true)}
            className='gap-1.5'
          >
            <Plus size={14} />
            <span>创建首部谱书</span>
          </Button>
        </div>

        <BookMetaModal
          open={isCreateModalOpen}
          mode='create'
          initialValue={{
            bookName: activeProject?.name
              ? `${activeProject.name}族谱`
              : '家族宗谱',
            headerName: projectSurname ? `${projectSurname}氏宗谱` : '家族宗谱',
            hallName: activeProject?.hallName || '敦睦堂',
            volumeNo: '卷一',
            editor: '家族编委会',
            compilationDate: new Date().toISOString().slice(0, 10),
          }}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={(values) => {
            void createBook(values).catch((err) =>
              toast.error(`创建谱书失败：${errorMessage(err)}`)
            )
            setIsCreateModalOpen(false)
          }}
        />
      </div>
    )
  }

  return (
    <div className='flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background'>
      {/* Top Stepper & Action Toolbar */}
      <div className='flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-2.5 md:px-5'>
        {/* Three-step Stepper */}
        <nav
          aria-label='三步成书流程'
          className='flex flex-wrap items-center gap-1.5'
        >
          {STEPS.map((step, idx) => {
            const Icon = step.icon
            const isActive = activeStep === step.id
            return (
              <React.Fragment key={step.id}>
                <div className='inline-flex items-center gap-1'>
                  <button
                    type='button'
                    onClick={() => setActiveStep(activeBook.id, step.id)}
                    className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-[13px] whitespace-nowrap transition-colors ${
                      isActive
                        ? 'border border-primary/30 bg-primary/[0.1] font-semibold text-primary'
                        : 'border border-transparent font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                    }`}
                  >
                    <Icon size={14} className='shrink-0' />
                    <span>
                      {step.stepNum} {step.label}
                    </span>
                  </button>
                  <HelpTipButton tipKey={step.tipKey} />
                </div>
                {idx < STEPS.length - 1 && (
                  <ArrowRight
                    size={13}
                    className='mx-0.5 hidden shrink-0 text-muted-foreground/50 sm:inline'
                  />
                )}
              </React.Fragment>
            )
          })}
        </nav>

        {/* Contextual Actions */}
        <div className='flex shrink-0 items-center gap-2'>
          {activeStep !== 'editions' && (
            <>
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={handleSave}
                className='h-8 gap-1.5 text-[12px] whitespace-nowrap'
              >
                {savedFeedback ? (
                  <>
                    <Check size={13} className='text-emerald-600' />
                    <span>已保存</span>
                  </>
                ) : (
                  <>
                    <Save size={13} />
                    <span>保存</span>
                  </>
                )}
              </Button>
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={handleGenerateEdition}
                className='h-8 gap-1.5 text-[12px] whitespace-nowrap'
              >
                <Sparkles size={13} />
                <span>生成谱例</span>
              </Button>
              <Button
                type='button'
                size='sm'
                onClick={() => setActiveStep(activeBook.id, 'editions')}
                className='h-8 gap-1.5 text-[12px] whitespace-nowrap'
              >
                <BookOpen size={13} />
                <span>返回谱例列表</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Step Body */}
      {activeStep === 'catalog' && (
        <BookCatalogStep book={activeBook} auditIssues={catalogAuditIssues} />
      )}
      {activeStep === 'layout' && (
        <BookLayoutStep
          book={activeBook}
          onSaveAndGenerate={handleGenerateEdition}
        />
      )}
      {activeStep === 'editions' && (
        <BookEditionsStep
          book={activeBook}
          auditIssues={catalogAuditIssues}
          onGenerateNewEdition={handleGenerateEdition}
        />
      )}
    </div>
  )
}
