import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ConfirmDialog from './ConfirmDialog';

describe('ConfirmDialog 名称确认扩展', () => {
  it('未传 confirmTextMatch 时保持向后兼容：不渲染输入框，确认按钮可直接点击', async () => {
    const onConfirm = vi.fn();
    await render(
      <ConfirmDialog
        open
        title="归档组织"
        description="确认归档？"
        confirmLabel="确认归档"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    await expect.element(page.getByRole('textbox')).not.toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: '确认归档' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('传入 confirmTextMatch 后名称不匹配时确认按钮保持禁用', async () => {
    const onConfirm = vi.fn();
    await render(
      <ConfirmDialog
        open
        title="删除家族项目"
        description="永久删除"
        confirmLabel="确认删除"
        confirmTextMatch="清河张氏"
        confirmInputLabel="输入家族名称"
        confirmInputPlaceholder="请输入家族名称"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    const confirm = page.getByRole('button', { name: '确认删除' });
    await expect.element(confirm).toBeDisabled();
    await userEvent.fill(
      page.getByRole('textbox', { name: '输入家族名称' }),
      '清河张',
    );
    await expect.element(confirm).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('trim 后与 confirmTextMatch 完全一致时启用确认并触发 onConfirm', async () => {
    const onConfirm = vi.fn();
    await render(
      <ConfirmDialog
        open
        title="删除家族项目"
        description="永久删除"
        confirmLabel="确认删除"
        confirmTextMatch="清河张氏"
        confirmInputLabel="输入家族名称"
        confirmInputPlaceholder="请输入家族名称"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    const confirm = page.getByRole('button', { name: '确认删除' });
    await userEvent.fill(
      page.getByRole('textbox', { name: '输入家族名称' }),
      '  清河张氏  ',
    );
    await expect.element(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('pending 时取消与确认都禁用，确认显示加载文案', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    await render(
      <ConfirmDialog
        open
        pending
        title="删除家族项目"
        description="永久删除"
        confirmLabel="确认删除"
        confirmTextMatch="清河张氏"
        confirmInputLabel="输入家族名称"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await expect.element(page.getByRole('button', { name: '取消' })).toBeDisabled();
    const confirm = page.getByRole('button', { name: '处理中...' });
    await expect.element(confirm).toBeDisabled();
    // 原生 click 绕过 Playwright 的可点击性等待，验证禁用按钮确实不会触发回调
    const confirmElement = await confirm.element();
    (confirmElement as HTMLElement).click();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('关闭弹窗后焦点返回触发按钮', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            打开确认弹窗
          </button>
          <ConfirmDialog
            open={open}
            title="删除家族项目"
            description="永久删除"
            confirmLabel="确认删除"
            onConfirm={vi.fn()}
            onCancel={() => setOpen(false)}
          />
        </>
      );
    }

    await render(<Harness />);
    const trigger = page.getByRole('button', { name: '打开确认弹窗' });
    trigger.element().focus();
    await userEvent.click(trigger);
    await expect.element(page.getByRole('button', { name: '确认删除' })).toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: '取消' }));
    await expect.element(page.getByRole('button', { name: '确认删除' })).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
  });
});
