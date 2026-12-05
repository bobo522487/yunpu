import { createContext, useContext } from 'react'

export const SelfBoundPersonContext = createContext<string | null>(null)

export function useSelfBoundPersonId(): string | null {
  return useContext(SelfBoundPersonContext)
}
