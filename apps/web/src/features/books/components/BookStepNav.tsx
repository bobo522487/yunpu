import React, { useRef } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import {
  BOOK_STEP_META,
  BOOK_WORKSPACE_STEPS,
  type BookWorkspaceStep,
} from '../domain/bookWorkspaceStep';
import { HelpTipButton } from './HelpTipButton';

export interface BookStepNavProps {
  activeStep: BookWorkspaceStep;
  stepCompleted: Record<BookWorkspaceStep, boolean>;
  onSelectStep: (step: BookWorkspaceStep) => void;
  rightSlot?: React.ReactNode;
}

const STEP_HELP_KEYS: Record<
  BookWorkspaceStep,
  'book-catalog' | 'book-layout' | 'book-editions'
> = {
  catalog: 'book-catalog',
  layout: 'book-layout',
  editions: 'book-editions',
};

/**
 * 谱书生成三步导航（ADR-0099 / ADR-0107）：语义化 ol/li、aria-current、
 * 左右方向键/Home/End 切换步骤并移动焦点，右侧可挂载总页数与自动保存状态。
 */
export const BookStepNav: React.FC<BookStepNavProps> = ({
  activeStep,
  stepCompleted,
  onSelectStep,
  rightSlot,
}) => {
  const stepButtonRefs = useRef<
    Partial<Record<BookWorkspaceStep, HTMLButtonElement | null>>
  >({});

  const handleStepKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const key = event.key;
    if (
      key !== 'ArrowRight' &&
      key !== 'ArrowLeft' &&
      key !== 'Home' &&
      key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const currentIndex = BOOK_WORKSPACE_STEPS.indexOf(activeStep);
    let nextIndex = currentIndex;
    if (key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % BOOK_WORKSPACE_STEPS.length;
    } else if (key === 'ArrowLeft') {
      nextIndex =
        (currentIndex - 1 + BOOK_WORKSPACE_STEPS.length) %
        BOOK_WORKSPACE_STEPS.length;
    } else if (key === 'Home') {
      nextIndex = 0;
    } else if (key === 'End') {
      nextIndex = BOOK_WORKSPACE_STEPS.length - 1;
    }
    const nextStep = BOOK_WORKSPACE_STEPS[nextIndex];
    if (!nextStep) return;
    onSelectStep(nextStep);
    stepButtonRefs.current[nextStep]?.focus();
  };

  return (
    <div className="min-h-11 px-4 py-1 border-b border-border bg-card flex flex-wrap items-center justify-between gap-x-3 gap-y-1 shrink-0">
      <nav
        aria-label="谱书生成步骤"
        onKeyDown={handleStepKeyDown}
        className="flex items-center gap-1.5 overflow-x-auto min-w-0"
      >
        <ol className="flex items-center gap-1.5">
          {BOOK_WORKSPACE_STEPS.map((step, index) => {
            const meta = BOOK_STEP_META[step];
            const isActive = step === activeStep;
            const completed = stepCompleted[step];
            const helpKey = STEP_HELP_KEYS[step];
            return (
              <li key={step} className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center gap-1">
                  <button
                    ref={(node) => {
                      stepButtonRefs.current[step] = node;
                    }}
                    type="button"
                    onClick={() => onSelectStep(step)}
                    aria-current={isActive ? 'step' : undefined}
                    aria-label={`第${meta.order}步：${meta.label}${isActive ? '（当前步骤）' : completed ? '（已完成）' : '（未完成）'}`}
                    data-testid={`book-step-${step}`}
                    title={meta.description}
                    className={`yp-touch-target h-8 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[12px] font-bold shrink-0 ${
                        isActive
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : completed
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {completed && !isActive ? <Check size={11} /> : meta.order}
                    </span>
                    <span className="hidden sm:inline">{meta.shortLabel}</span>
                    <span>{meta.label}</span>
                  </button>
                  <HelpTipButton tipKey={helpKey} />
                </div>
                {index < BOOK_WORKSPACE_STEPS.length - 1 && (
                  <ChevronRight
                    size={14}
                    aria-hidden="true"
                    className="text-muted-foreground/50"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      {rightSlot && (
        <div className="flex items-center gap-3 shrink-0 max-w-full">
          {rightSlot}
        </div>
      )}
    </div>
  );
};
