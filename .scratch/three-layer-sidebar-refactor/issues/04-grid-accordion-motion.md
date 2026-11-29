# 04: 全站折叠动画统一为 Grid

**What to build:** 所有 Collapsible 折叠内容改用 0fr→1fr 的 Grid 动画，旧 height 关键帧移除；折叠状态语义、键盘焦点与 reduced-motion 降级保持正确。

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] 所有 Radix Collapsible 内容统一使用 Grid 0fr→1fr 动画。
- [ ] 旧 slideDown / slideUp 关键帧与旧类名删除，无双轨回退。
- [ ] `aria-expanded` 语义与键盘焦点在开合过程中保持。
- [ ] `prefers-reduced-motion` 下动画降级为 0.01ms。
- [ ] 开合过程中内容不裁切、不跳动，四主题下视觉稳定。
