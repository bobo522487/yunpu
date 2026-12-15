import { describe, expect, it } from 'vitest';
import { buildLineageGraphIndex } from '../../domain/lineageGraphIndex';
import {
  createLineageViewportController,
  resolveInitialViewportAction,
} from './initialViewport';

describe('resolveInitialViewportAction (ADR-0088)', () => {
  const base = {
    hasPersons: true,
    viewportKey: 'chart-1::wufu::vertical',
    initializedViewportKey: null,
    selfFocusAppliedKey: null,
    userInteractedViewportKey: null,
    focusConsumedViewportKey: null,
    pendingFocusNonce: null,
    lastHandledFocusNonce: null,
    selfBoundPersonId: null,
    hasTargetSelfNode: false,
  };

  it('skips when chart has no persons yet', () => {
    expect(
      resolveInitialViewportAction({ ...base, hasPersons: false }),
    ).toEqual({ type: 'skip' });
  });

  it('resets to first ancestor at 100% zoom when no bound self exists in lineage', () => {
    expect(resolveInitialViewportAction(base)).toEqual({
      type: 'reset_ancestor',
    });
  });

  it('focuses bound self at 100% zoom on initial entry in both wufu and full scopes', () => {
    expect(
      resolveInitialViewportAction({
        ...base,
        viewportKey: 'chart-1::wufu::vertical',
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'focus_self', personId: 'p-me', zoom: 1 });

    expect(
      resolveInitialViewportAction({
        ...base,
        viewportKey: 'chart-1::full::horizontal',
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'focus_self', personId: 'p-me', zoom: 1 });
  });

  it('does not re-reset when editing/adding persons inside an already initialized viewportKey (ADR-0072)', () => {
    expect(
      resolveInitialViewportAction({
        ...base,
        initializedViewportKey: base.viewportKey,
        selfFocusAppliedKey: base.viewportKey,
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'skip' });
  });

  it('applies delayed self focus when binding resolves after first frame and user has not interacted', () => {
    expect(
      resolveInitialViewportAction({
        ...base,
        initializedViewportKey: base.viewportKey,
        selfFocusAppliedKey: null,
        userInteractedViewportKey: null,
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'focus_self', personId: 'p-me', zoom: 1 });
  });

  it('skips delayed self focus once the user has manually interacted with the viewport', () => {
    expect(
      resolveInitialViewportAction({
        ...base,
        initializedViewportKey: base.viewportKey,
        selfFocusAppliedKey: null,
        userInteractedViewportKey: base.viewportKey,
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'skip' });
  });

  it('yields to explicit pending focus requests (search / add person)', () => {
    expect(
      resolveInitialViewportAction({
        ...base,
        pendingFocusNonce: 2,
        lastHandledFocusNonce: 1,
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'skip' });
  });

  it('skips initial reset if user already interacted before initial timer fires', () => {
    expect(
      resolveInitialViewportAction({
        ...base,
        initializedViewportKey: null,
        userInteractedViewportKey: base.viewportKey,
        selfBoundPersonId: 'p-self',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'skip' });
  });
});

describe('createLineageViewportController — full stateful lifecycle', () => {
  it('handles initial ancestor reset, delayed self focus, user interaction lockout, and A→B→A reset cleanly', () => {
    const ctrl = createLineageViewportController('chart-A::full::vertical');

    // 1. Initial load before self binding arrives -> reset to ancestor
    const a1 = ctrl.resolveInitialAction({
      hasPersons: true,
      pendingFocusNonce: null,
      selfBoundPersonId: null,
      hasTargetSelfNode: false,
    });
    expect(a1).toEqual({ type: 'reset_ancestor' });
    ctrl.markInitialActionApplied(a1 as { type: 'reset_ancestor' });

    // 2. Self binding resolves asynchronously -> delayed focus_self
    const a2 = ctrl.resolveInitialAction({
      hasPersons: true,
      pendingFocusNonce: null,
      selfBoundPersonId: 'p-me',
      hasTargetSelfNode: true,
    });
    expect(a2).toEqual({ type: 'focus_self', personId: 'p-me', zoom: 1 });
    ctrl.markInitialActionApplied(
      a2 as { type: 'focus_self'; personId: string; zoom: 1 },
    );

    // 3. Subsequent node edits in same viewportKey -> skip
    expect(
      ctrl.resolveInitialAction({
        hasPersons: true,
        pendingFocusNonce: null,
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'skip' });

    // 4. Switch to chart B, user interacts before timer -> skips auto-focus
    ctrl.enterViewport('chart-B::full::vertical');
    ctrl.markUserInteracted();
    expect(
      ctrl.resolveInitialAction({
        hasPersons: true,
        pendingFocusNonce: null,
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'skip' });

    // 5. Switch back to chart A (A→B→A) -> cycle state is cleanly reset
    ctrl.enterViewport('chart-A::full::vertical');
    expect(
      ctrl.resolveInitialAction({
        hasPersons: true,
        pendingFocusNonce: null,
        selfBoundPersonId: 'p-me',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'focus_self', personId: 'p-me', zoom: 1 });
  });

  it('expands collapsed ancestors (including attached spouse anchor) before focusing and deduplicates handled nonce', () => {
    const graphIndex = buildLineageGraphIndex({
      persons: [
        { id: 'p-root', sex: 'male' },
        { id: 'p-child', sex: 'male' },
        { id: 'p-spouse', sex: 'female' },
      ],
      relations: [
        {
          id: 'r1',
          kind: 'biological_parent',
          fromPersonId: 'p-root',
          toPersonId: 'p-child',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
        {
          id: 'r2',
          kind: 'spouse',
          fromPersonId: 'p-child',
          toPersonId: 'p-spouse',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
      ],
    });
    const ctrl = createLineageViewportController('chart-1::full::vertical');

    // Target spouse is hidden because p-root is collapsed -> expand p-root first
    const step1 = ctrl.resolveExplicitFocus({
      focusRequest: { personId: 'p-spouse', nonce: 1 },
      hasTargetNode: false,
      collapsedNodeIds: new Set(['p-root']),
      graphIndex,
    });
    expect(step1).toEqual({
      type: 'expand_ancestors',
      ancestorIds: ['p-root'],
    });

    // Once expanded and rendered -> focus target
    const step2 = ctrl.resolveExplicitFocus({
      focusRequest: { personId: 'p-spouse', nonce: 1 },
      hasTargetNode: true,
      collapsedNodeIds: new Set(),
      graphIndex,
    });
    expect(step2).toEqual({
      type: 'focus_person',
      personId: 'p-spouse',
      nonce: 1,
    });
    ctrl.markExplicitFocusApplied(1);

    // Same nonce is deduplicated & initial auto-focus yields to consumed viewport
    expect(
      ctrl.resolveExplicitFocus({
        focusRequest: { personId: 'p-spouse', nonce: 1 },
        hasTargetNode: true,
        collapsedNodeIds: new Set(),
        graphIndex,
      }),
    ).toEqual({ type: 'skip' });
    expect(
      ctrl.resolveInitialAction({
        hasPersons: true,
        pendingFocusNonce: 1,
        selfBoundPersonId: 'p-root',
        hasTargetSelfNode: true,
      }),
    ).toEqual({ type: 'skip' });
  });
});
