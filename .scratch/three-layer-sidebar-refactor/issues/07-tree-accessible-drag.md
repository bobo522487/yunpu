# 07: 谱系树可访问拖拽与中文播报

**What to build:** 谱系树拖拽具备 tree / treeitem 语义、中文 announcements 与真实可用的键盘排序；drop 动效受控并在 reduced-motion 下关闭。

**Blocked by:** #05: PR1 集成验收.

**Status:** ready-for-agent

- [ ] 谱系树容器与条目具备 tree / treeitem 语义。
- [ ] 拖拽移动、完成与失败有中文 announcements。
- [ ] 键盘排序不再返回固定 {x:0,y:0}，可实际改变顺序。
- [ ] Drop 动画为 200ms 指定缓动；reduced-motion 下关闭 DragOverlay。
- [ ] Playwright 验证键盘排序与播报，typecheck 通过。
