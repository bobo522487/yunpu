import * as React from 'react'
import { isImeTextInputType, useImeInputProps } from '@/lib/ime'
import { cn } from '@/lib/utils'
import { FIELD_CONTROL_CLASS } from './field-styles'

function Input({
  className,
  type,
  value,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  onKeyDown,
  onBlur,
  ...props
}: React.ComponentProps<'input'>) {
  const imeProps = useImeInputProps<HTMLInputElement>({
    enabled: isImeTextInputType(type),
    value,
    onChange,
    onCompositionStart,
    onCompositionEnd,
    onKeyDown,
    onBlur,
  })

  return (
    <input
      type={type}
      data-slot='input'
      className={cn(
        'flex h-8 w-full min-w-0 px-2.5 py-1 text-base md:text-[13px] selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-[13px] file:font-medium file:text-foreground',
        FIELD_CONTROL_CLASS,
        className
      )}
      {...props}
      {...imeProps}
    />
  )
}

export { Input }
