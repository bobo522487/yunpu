import * as React from 'react'
import { useImeInputProps } from '@/lib/ime'
import { cn } from '@/lib/utils'
import { FIELD_CONTROL_CLASS } from './field-styles'

function Textarea({
  className,
  value,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  onKeyDown,
  onBlur,
  ...props
}: React.ComponentProps<'textarea'>) {
  const imeProps = useImeInputProps<HTMLTextAreaElement>({
    enabled: true,
    value,
    onChange,
    onCompositionStart,
    onCompositionEnd,
    onKeyDown,
    onBlur,
  })

  return (
    <textarea
      data-slot='textarea'
      className={cn(
        'flex field-sizing-content min-h-16 w-full px-3 py-2 text-base md:text-[13px]',
        FIELD_CONTROL_CLASS,
        className
      )}
      {...props}
      {...imeProps}
    />
  )
}

export { Textarea }
