import { resolveProjectCapabilities } from '@yunpu/shared';
import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '../../../lib/api';
import { useAuthStore } from '../../auth/useAuthStore';
import type { BindPersonSmsTarget } from '../../person-binding/BindPersonSmsModal';
import {
  useMyPersonBinding,
  usePersonBindingMutations,
} from '../../person-binding/useMyPersonBinding';
import type { PersonDto } from '../api';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import {
  type BoundPersonSummary,
  buildKinshipPersonsMap,
  canLocateSelfInLineage,
  makeSuggestionDismissKey,
  type PersonSelfBindingState,
  resolveSelectedKinshipTitle,
  resolveSelfBindingPlan,
  type SelfBindingTarget,
  shouldShowSelfBindingSuggestion,
  type SuggestedBindPersonSummary,
} from '../domain/lineageSelfBinding';

export interface ResolvedSelfBinding {
  myBoundPerson: BoundPersonSummary | null;
  suggestedBindPerson: SuggestedBindPersonSummary | null;
  canLocateMe: boolean;
  wufuRootPersonId: string | null;
}

export function useResolvedSelfBinding({
  projectId,
  chartId,
  fallbackBoundPerson,
  fallbackSuggestedPerson,
}: {
  projectId: string;
  chartId: string;
  fallbackBoundPerson: BoundPersonSummary | null | undefined;
  fallbackSuggestedPerson: SuggestedBindPersonSummary | null | undefined;
}): ResolvedSelfBinding {
  const bindingQuery = useMyPersonBinding(projectId);
  const myBoundPerson: BoundPersonSummary | null =
    bindingQuery.data?.boundPerson ?? fallbackBoundPerson ?? null;
  const suggestedBindPerson: SuggestedBindPersonSummary | null =
    bindingQuery.data?.suggestedBindPerson ?? fallbackSuggestedPerson ?? null;
  const canLocateMe = canLocateSelfInLineage({
    myBoundPerson,
    currentLineageId: chartId,
  });
  return {
    myBoundPerson,
    suggestedBindPerson,
    canLocateMe,
    wufuRootPersonId: canLocateMe ? myBoundPerson?.personId ?? null : null,
  };
}

interface UseLineageSelfBindingParams {
  projectId: string;
  myRole: string | null | undefined;
  resolvedBinding: ResolvedSelfBinding;
  chartPersons: readonly PersonDto[];
  selectedPersonId: string | null;
  graphIndex: LineageGraphIndex | undefined;
  onSelectPerson: (personId: string) => void;
  onFocusPerson: (personId: string) => void;
}

export interface LineageSelfBindingSuggestionBanner {
  personId: string;
  displayName: string;
  onAccept: () => void;
  onDismiss: () => void;
}

export interface LineageSelfBindingSmsModalProps {
  projectId: string;
  target: BindPersonSmsTarget | null;
  accountPhone: string | null;
  onClose: () => void;
  onBound: (boundPersonId: string) => void;
}

export interface UseLineageSelfBindingResult {
  selfBoundPersonId: string | null;
  onLocateMe: (() => void) | undefined;
  panelBinding: PersonSelfBindingState;
  suggestion: LineageSelfBindingSuggestionBanner | null;
  smsModal: LineageSelfBindingSmsModalProps;
}

export function useLineageSelfBinding({
  projectId,
  myRole,
  resolvedBinding,
  chartPersons,
  selectedPersonId,
  graphIndex,
  onSelectPerson,
  onFocusPerson,
}: UseLineageSelfBindingParams): UseLineageSelfBindingResult {
  const authUser = useAuthStore((s) => s.user);
  const { bindSelfDirectMutation, unbindSelfMutation } =
    usePersonBindingMutations(projectId);

  const [smsBindTarget, setSmsBindTarget] =
    useState<BindPersonSmsTarget | null>(null);
  const [dismissedSuggestionKey, setDismissedSuggestionKey] = useState<
    string | null
  >(null);

  const { myBoundPerson, suggestedBindPerson, canLocateMe } = resolvedBinding;
  const { canDirectBind } = resolveProjectCapabilities(myRole);

  const kinshipPersonsById = useMemo(
    () => buildKinshipPersonsMap(chartPersons),
    [chartPersons],
  );

  const kinshipTitle = useMemo(
    () =>
      resolveSelectedKinshipTitle({
        myBoundPersonId: myBoundPerson?.personId,
        selectedPersonId,
        graphIndex,
        kinshipPersonsById,
      }),
    [myBoundPerson?.personId, selectedPersonId, graphIndex, kinshipPersonsById],
  );

  const handleLocateMe = useCallback(() => {
    if (!myBoundPerson || !projectId || !canLocateMe) return;
    onSelectPerson(myBoundPerson.personId);
    onFocusPerson(myBoundPerson.personId);
  }, [
    myBoundPerson,
    projectId,
    canLocateMe,
    onSelectPerson,
    onFocusPerson,
  ]);

  const handleBindSelf = useCallback(
    async (targetPerson: SelfBindingTarget) => {
      const plan = resolveSelfBindingPlan({
        projectId,
        myBoundPerson,
        canDirectBind,
        targetPerson,
        suggestedBindPerson,
        accountPhone: authUser?.phoneNumber,
      });

      if (plan.kind === 'blocked') return;

      if (plan.kind === 'direct') {
        try {
          await bindSelfDirectMutation.mutateAsync(plan.personId);
          toast.success(`已将「${plan.displayName}」绑定为我`);
        } catch (err) {
          toast.error(errorMessage(err));
        }
        return;
      }

      setSmsBindTarget(plan.target);
    },
    [
      projectId,
      myBoundPerson,
      canDirectBind,
      suggestedBindPerson,
      authUser?.phoneNumber,
      bindSelfDirectMutation,
    ],
  );

  const handleUnbindSelf = useCallback(async () => {
    if (!projectId) return;
    try {
      await unbindSelfMutation.mutateAsync();
      setDismissedSuggestionKey(null);
      toast.success('已解除本人绑定');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }, [projectId, unbindSelfMutation]);

  const showSuggestion = shouldShowSelfBindingSuggestion({
    projectId,
    myBoundPerson,
    suggestedBindPerson,
    dismissedSuggestionKey,
  });

  const suggestion = useMemo<LineageSelfBindingSuggestionBanner | null>(() => {
    if (!showSuggestion || !suggestedBindPerson) return null;
    return {
      personId: suggestedBindPerson.personId,
      displayName: suggestedBindPerson.displayName,
      onAccept: () =>
        setSmsBindTarget({
          personId: suggestedBindPerson.personId,
          displayName: suggestedBindPerson.displayName,
          usesAccountPhone: true,
        }),
      onDismiss: () =>
        setDismissedSuggestionKey(
          makeSuggestionDismissKey(projectId, suggestedBindPerson.personId),
        ),
    };
  }, [showSuggestion, suggestedBindPerson, projectId]);

  const panelBinding = useMemo<PersonSelfBindingState>(
    () => ({
      kinshipTitle,
      isSelfBound:
        Boolean(myBoundPerson) &&
        Boolean(selectedPersonId) &&
        myBoundPerson?.personId === selectedPersonId,
      hasSelfBinding: Boolean(myBoundPerson),
      canDirectBind,
      busy: bindSelfDirectMutation.isPending || unbindSelfMutation.isPending,
      onBindSelf: (personItem) => void handleBindSelf(personItem),
      onUnbindSelf: () => void handleUnbindSelf(),
    }),
    [
      kinshipTitle,
      myBoundPerson,
      selectedPersonId,
      canDirectBind,
      bindSelfDirectMutation.isPending,
      unbindSelfMutation.isPending,
      handleBindSelf,
      handleUnbindSelf,
    ],
  );

  const smsModal = useMemo<LineageSelfBindingSmsModalProps>(
    () => ({
      projectId,
      target: smsBindTarget,
      accountPhone: authUser?.phoneNumber ?? null,
      onClose: () => setSmsBindTarget(null),
      onBound: (boundId) => {
        toast.success('已验证手机号并绑定为我');
        onFocusPerson(boundId);
      },
    }),
    [projectId, smsBindTarget, authUser?.phoneNumber, onFocusPerson],
  );

  return {
    selfBoundPersonId: myBoundPerson?.personId ?? null,
    onLocateMe: canLocateMe ? handleLocateMe : undefined,
    panelBinding,
    suggestion,
    smsModal,
  };
}
