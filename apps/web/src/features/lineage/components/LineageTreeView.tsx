import React from 'react'
import { GenealogyCanvas } from '../canvas/GenealogyCanvas'
import { type LineageGraphIndex } from '../domain/lineageGraphIndex'
import { type PersonRecord } from '../types'

interface LineageTreeViewProps {
  index: LineageGraphIndex
  selectedPersonId: string | null
  branchTitle?: string
  clanSurname?: string
  onSelectPerson: (id: string | null) => void
  onAddChild: (fatherId: string, gender?: 'male' | 'female') => void
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void
  onAddSpouse: (personId: string) => void
  onAddParent?: (personId: string) => void
  onDeletePerson: (id: string) => void
  onAddPersonDirectly?: (
    person: Partial<PersonRecord>,
    position?: { x: number; y: number }
  ) => void
  onUpdatePersonFather?: (childId: string, fatherId: string | null) => void
  maxGenerationFilter?: number
}

export const LineageTreeView: React.FC<LineageTreeViewProps> = ({
  index,
  selectedPersonId,
  branchTitle,
  clanSurname = '',
  onSelectPerson,
  onAddChild,
  onAddSibling,
  onAddSpouse,
  onAddParent,
  onDeletePerson,
  onAddPersonDirectly,
  onUpdatePersonFather,
  maxGenerationFilter = 20,
}) => {
  return (
    <div className='relative h-full min-h-0 w-full flex-1 overflow-hidden bg-background'>
      <GenealogyCanvas
        index={index}
        selectedPersonId={selectedPersonId}
        branchTitle={branchTitle}
        clanSurname={clanSurname}
        onSelectPerson={onSelectPerson}
        onAddChild={onAddChild}
        onAddSibling={onAddSibling}
        onAddSpouse={onAddSpouse}
        onAddParent={onAddParent}
        onDeletePerson={onDeletePerson}
        onAddPersonDirectly={onAddPersonDirectly}
        onUpdatePersonFather={onUpdatePersonFather}
        maxGenerationFilter={maxGenerationFilter}
      />
    </div>
  )
}

export default LineageTreeView
