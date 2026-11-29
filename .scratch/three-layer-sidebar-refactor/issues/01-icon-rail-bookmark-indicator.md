# 01: 图标导航条滑动书签指示器

**What to build:** 当前入口在 75px 图标导航条上显示随入口移动的 2.5px 书签指示器，与胶囊底色共同表达当前所在分区；视觉层不承载点击，可访问状态仍由链接表达。

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] 当前入口显示 2.5px 书签指示器，切换入口时指示器平滑移动。
- [ ] 指示器视觉层 `aria-hidden`，入口的可访问状态仍由 `aria-current="page"` 表达。
- [ ] 首屏测量完成前不播放过渡；`prefers-reduced-motion` 下指示器直接到位。
- [ ] Default / Solar Dusk × 浅/深四主题下，指示器与相邻表面对比度 ≥ 3:1、文本对比度 ≥ 4.5:1，并有测试锁定。
