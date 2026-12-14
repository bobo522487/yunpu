import { describe, expect, it } from 'vitest';
import { resolveInitialViewportAction } from './initialViewport';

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
