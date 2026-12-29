import { ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { GenerationRuler } from './GenerationRuler';

describe('GenerationRuler', () => {
  it('renders compact X世 labels in horizontal mode without person counts and highlights active generation', async () => {
    const { getByTestId } = await render(
      <div style={{ position: 'relative', width: 960, height: 480 }}>
        <ReactFlowProvider>
          <GenerationRuler
            direction="horizontal"
            minGeneration={1}
            maxGeneration={3}
            activeGeneration={2}
          />
        </ReactFlowProvider>
      </div>,
    );

    const ruler = getByTestId('generation-ruler');
    await expect.element(ruler).toBeVisible();
    await expect.element(ruler).toHaveAttribute('data-direction', 'horizontal');

    const gen1 = getByTestId('generation-ruler-item-1');
    const gen2 = getByTestId('generation-ruler-item-2');
    const gen3 = getByTestId('generation-ruler-item-3');
    await expect.element(gen1).toHaveTextContent('1世');
    await expect.element(gen2).toHaveTextContent('2世');
    await expect.element(gen3).toHaveTextContent('3世');
    await expect.element(gen2).toHaveAttribute('data-active', 'true');

    const text = ruler.element().textContent ?? '';
    expect(text).not.toContain('第');
    expect(text).not.toContain('人');
  });

  it('renders vertical upright X世 labels with translate3d positioning', async () => {
    const { getByTestId } = await render(
      <div style={{ position: 'relative', width: 640, height: 960 }}>
        <ReactFlowProvider>
          <GenerationRuler
            direction="vertical"
            minGeneration={1}
            maxGeneration={2}
            activeGeneration={1}
          />
        </ReactFlowProvider>
      </div>,
    );

    const ruler = getByTestId('generation-ruler');
    await expect.element(ruler).toHaveAttribute('data-direction', 'vertical');

    const gen1 = getByTestId('generation-ruler-item-1');
    await expect.element(gen1).toHaveAttribute('data-active', 'true');
    expect(gen1.element().textContent).toBe('1世');
    expect(
      (gen1.element() as HTMLElement).style.transform,
    ).toMatch(/^translate3d\(0px, /);
  });
});
