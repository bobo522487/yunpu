import * as React from 'react'
import { cn } from '@/lib/utils'
import { FIELD_CONTROL_CLASS } from './field-styles'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot='textarea'
      className={cn(
        'flex field-sizing-content min-h-16 w-full px-3 py-2 text-base md:text-sm',
        FIELD_CONTROL_CLASS,
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
