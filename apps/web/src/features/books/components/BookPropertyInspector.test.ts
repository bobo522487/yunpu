import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relPath: string) =>
  readFileSync(resolve(__dirname, relPath), 'utf-8');

describe('Book property inspector NocoDB refactor (ADR-0199)', () => {
  it('shares inspector primitives across lineage and books via components/ui/inspector-primitives', () => {
    const sharedSrc = read('../../../components/ui/inspector-primitives.tsx');
    expect(sharedSrc).toContain('export const InspectorHeaderBar');
    expect(sharedSrc).toContain('export const InspectorSection');
    expect(sharedSrc).toContain('export const InspectorPropertyRow');
    expect(sharedSrc).toContain('export const InspectorSwitchRow');
    expect(sharedSrc).toContain('export function InspectorSegmentedControl');
    expect(sharedSrc).toContain('export const InspectorDrillButton');

    const lineagePrimitives = read(
      '../../lineage/components/PersonInspectorPrimitives.tsx',
    );
    expect(lineagePrimitives).toContain('@/components/ui/inspector-primitives');
  });

  it('uses 40px InspectorHeaderBar, BookInspectorDrillProvider, and borderless sections in BookContextualEditPane', () => {
    const paneSrc = read('./BookContextualEditPane.tsx');
    expect(paneSrc).toContain('InspectorHeaderBar');
    expect(paneSrc).toContain('BookInspectorDrillProvider');
    expect(paneSrc).toContain('InspectorSection');
    expect(paneSrc).not.toContain('rounded-xl border border-border/70 bg-card');
  });

  it('replaces pill walls in BookInlineFamilyLayoutInspector with segmented controls and drill-down selectors', () => {
    const inlineSrc = read('./BookInlineFamilyLayoutInspector.tsx');
    expect(inlineSrc).toContain('InspectorSegmentedControl');
    expect(inlineSrc).toContain('InspectorDrillButton');
    expect(inlineSrc).toContain('BookInspectorChoiceSubView');
    expect(inlineSrc).not.toContain('CompactPill');
    expect(inlineSrc).not.toContain('CompactOptionGroup');
    expect(inlineSrc).not.toContain('rounded-xl border border-border/70 bg-card');
  });

  it('flattens SettingsFieldDialog, FrontMatterSettingsForm, and wires embedded drill-down in BookLayoutSettingsPanel', () => {
    const dialogSrc = read('./SettingsFieldDialog.tsx');
    expect(dialogSrc).toContain('InspectorSection');
    expect(dialogSrc).toContain('InspectorDrillButton');
    expect(dialogSrc).not.toContain('rounded-xl border border-border/70 bg-card');

    const frontMatterSrc = read('../workbench/FrontMatterSettingsForm.tsx');
    expect(frontMatterSrc).toContain('InspectorSection');
    expect(frontMatterSrc).toContain('InspectorSegmentedControl');
    expect(frontMatterSrc).toContain('InspectorSwitchRow');
    expect(frontMatterSrc).not.toContain(
      'rounded-xl border border-border/70 bg-card',
    );

    const layoutPanelSrc = read('./BookLayoutSettingsPanel.tsx');
    expect(layoutPanelSrc).toContain('useBookInspectorDrill');
    expect(layoutPanelSrc).toContain('BookInspectorChoiceSubView');
    expect(layoutPanelSrc).toContain('BookInspectorInputSubView');
    expect(layoutPanelSrc).toContain('BookInspectorProseStyleSubView');
  });
});
