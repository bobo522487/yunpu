import { canLocateSelfInLineage as coreCanLocateSelfInLineage } from '@yunpu/genealogy-core';
import type { PersonDto } from '../api';
import type { BindPersonSmsTarget } from '../../person-binding/BindPersonSmsModal';
import { computeKinshipTitle, type KinshipPersonInfo } from './kinship';
import type { LineageGraphIndex } from './lineageGraphIndex';

export interface BoundPersonSummary {
  personId: string;
  lineageId: string;
  displayName?: string;
}

export interface SuggestedBindPersonSummary {
  personId: string;
  displayName: string;
}

export interface SelfBindingTarget {
  id: string;
  displayName: string;
}

export type SelfBindingPlan =
  | { kind: 'blocked' }
  | { kind: 'direct'; personId: string; displayName: string }
  | { kind: 'sms'; target: BindPersonSmsTarget };

export interface PersonSelfBindingState {
  kinshipTitle: string | null;
  isSelfBound: boolean;
  hasSelfBinding: boolean;
  canDirectBind: boolean;
  busy: boolean;
  onBindSelf: (person: SelfBindingTarget) => void;
  onUnbindSelf: () => void;
}

export function makeSuggestionDismissKey(
  projectId: string,
  personId: string,
): string {
  return `${projectId}:${personId}`;
}

export function shouldShowSelfBindingSuggestion(params: {
  projectId: string | null | undefined;
  myBoundPerson: BoundPersonSummary | null;
  suggestedBindPerson: SuggestedBindPersonSummary | null;
  dismissedSuggestionKey: string | null;
}): boolean {
  const { projectId, myBoundPerson, suggestedBindPerson, dismissedSuggestionKey } =
    params;
  if (!projectId || myBoundPerson || !suggestedBindPerson) {
    return false;
  }
  return (
    dismissedSuggestionKey !==
    makeSuggestionDismissKey(projectId, suggestedBindPerson.personId)
  );
}

export function canBindPersonAsSelf(params: {
  hasSelfBinding: boolean;
  isSelfBound: boolean;
  isLiving: boolean;
}): boolean {
  return !params.hasSelfBinding && !params.isSelfBound && params.isLiving;
}

export function canLocateSelfInLineage(params: {
  myBoundPerson: BoundPersonSummary | null | undefined;
  currentLineageId: string | null | undefined;
}): boolean {
  return coreCanLocateSelfInLineage(
    params.myBoundPerson,
    params.currentLineageId,
  );
}

export function resolveSelfBindingPlan(params: {
  projectId: string | null | undefined;
  myBoundPerson: BoundPersonSummary | null;
  canDirectBind: boolean;
  targetPerson: SelfBindingTarget;
  suggestedBindPerson: SuggestedBindPersonSummary | null;
  accountPhone: string | null | undefined;
}): SelfBindingPlan {
  const {
    projectId,
    myBoundPerson,
    canDirectBind,
    targetPerson,
    suggestedBindPerson,
    accountPhone,
  } = params;

  if (!projectId || myBoundPerson) {
    return { kind: 'blocked' };
  }

  if (canDirectBind) {
    return {
      kind: 'direct',
      personId: targetPerson.id,
      displayName: targetPerson.displayName,
    };
  }

  return {
    kind: 'sms',
    target: {
      personId: targetPerson.id,
      displayName: targetPerson.displayName,
      usesAccountPhone:
        suggestedBindPerson?.personId === targetPerson.id &&
        Boolean(accountPhone),
    },
  };
}

export function buildKinshipPersonsMap(
  persons: readonly Pick<PersonDto, 'id' | 'sex' | 'birthYear'>[],
): Map<string, KinshipPersonInfo> {
  const map = new Map<string, KinshipPersonInfo>();
  for (const item of persons) {
    map.set(item.id, {
      id: item.id,
      sex:
        item.sex === 'male'
          ? 'male'
          : item.sex === 'female'
            ? 'female'
            : 'unknown',
      birthYear: item.birthYear ?? null,
      siblingOrder: null,
    });
  }
  return map;
}

export function resolveSelectedKinshipTitle(params: {
  myBoundPersonId: string | null | undefined;
  selectedPersonId: string | null | undefined;
  graphIndex: LineageGraphIndex | null | undefined;
  kinshipPersonsById: ReadonlyMap<string, KinshipPersonInfo>;
}): string | null {
  const { myBoundPersonId, selectedPersonId, graphIndex, kinshipPersonsById } =
    params;
  if (!myBoundPersonId || !selectedPersonId || !graphIndex) {
    return null;
  }
  return (
    computeKinshipTitle({
      graphIndex,
      personsById: kinshipPersonsById,
      selfPersonId: myBoundPersonId,
      targetPersonId: selectedPersonId,
    })?.title ?? null
  );
}
