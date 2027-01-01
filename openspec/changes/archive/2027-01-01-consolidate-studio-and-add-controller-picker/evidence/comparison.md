# 原型对照索引

共 45 对全视口截图。逐像素比较原始 RGB 值，不裁剪、不遮盖。边界列给出任一通道绝对差值大于 10 的最小外接矩形，帮助定位变化。差值为 1～10 的像素同样计入总数。坐标从左上角开始，右、下边界不含在内。最终判定见[验收记录](results.md)。

| 视口与状态 | 基线 | 实施后 | 不同像素数 | 最大通道差 | 变化边界 |
|---|---|---|---:|---:|---|
| 1366x768-03-help | [前](before/1366x768-03-help.png) | [后](after/1366x768-03-help.png) | 4550 | 76 | (384, 411, 453, 435) |
| 1366x768-03-history | [前](before/1366x768-03-history.png) | [后](after/1366x768-03-history.png) | 137612 | 255 | (384, 267, 913, 501) |
| 1366x768-03-home | [前](before/1366x768-03-home.png) | [后](after/1366x768-03-home.png) | 10816 | 214 | (384, 414, 849, 431) |
| 1366x768-03-settings | [前](before/1366x768-03-settings.png) | [后](after/1366x768-03-settings.png) | 3960 | 76 | (384, 411, 453, 435) |
| 1366x768-04-detail | [前](before/1366x768-04-detail.png) | [后](after/1366x768-04-detail.png) | 122 | 1 | 无 |
| 1366x768-05-edit | [前](before/1366x768-05-edit.png) | [后](after/1366x768-05-edit.png) | 232 | 1 | 无 |
| 1366x768-05-image | [前](before/1366x768-05-image.png) | [后](after/1366x768-05-image.png) | 0 | 0 | 无 |
| 1366x768-05-video | [前](before/1366x768-05-video.png) | [后](after/1366x768-05-video.png) | 0 | 0 | 无 |
| 1366x768-08-board | [前](before/1366x768-08-board.png) | [后](after/1366x768-08-board.png) | 399 | 212 | (255, 713, 332, 726) |
| 1366x768-11-approval | [前](before/1366x768-11-approval.png) | [后](after/1366x768-11-approval.png) | 10820 | 214 | (398, 230, 863, 247) |
| 1366x768-12-done | [前](before/1366x768-12-done.png) | [后](after/1366x768-12-done.png) | 10816 | 214 | (384, 230, 849, 247) |
| 1366x768-12-error | [前](before/1366x768-12-error.png) | [后](after/1366x768-12-error.png) | 10816 | 214 | (384, 230, 849, 247) |
| 1366x768-12-running | [前](before/1366x768-12-running.png) | [后](after/1366x768-12-running.png) | 10816 | 214 | (384, 230, 849, 247) |
| 1366x768-15-paused | [前](before/1366x768-15-paused.png) | [后](after/1366x768-15-paused.png) | 10816 | 214 | (384, 230, 849, 247) |
| 1366x768-15-trace | [前](before/1366x768-15-trace.png) | [后](after/1366x768-15-trace.png) | 60461 | 223 | (384, 172, 1331, 551) |
| 1440x900-03-help | [前](before/1440x900-03-help.png) | [后](after/1440x900-03-help.png) | 5246 | 80 | (420, 422, 490, 447) |
| 1440x900-03-history | [前](before/1440x900-03-history.png) | [后](after/1440x900-03-history.png) | 134051 | 255 | (420, 333, 950, 567) |
| 1440x900-03-home | [前](before/1440x900-03-home.png) | [后](after/1440x900-03-home.png) | 10663 | 211 | (421, 426, 886, 443) |
| 1440x900-03-settings | [前](before/1440x900-03-settings.png) | [后](after/1440x900-03-settings.png) | 4046 | 80 | (420, 422, 490, 447) |
| 1440x900-04-detail | [前](before/1440x900-04-detail.png) | [后](after/1440x900-04-detail.png) | 0 | 0 | 无 |
| 1440x900-05-edit | [前](before/1440x900-05-edit.png) | [后](after/1440x900-05-edit.png) | 114 | 1 | 无 |
| 1440x900-05-image | [前](before/1440x900-05-image.png) | [后](after/1440x900-05-image.png) | 0 | 0 | 无 |
| 1440x900-05-video | [前](before/1440x900-05-video.png) | [后](after/1440x900-05-video.png) | 0 | 0 | 无 |
| 1440x900-08-board | [前](before/1440x900-08-board.png) | [后](after/1440x900-08-board.png) | 399 | 212 | (255, 838, 332, 851) |
| 1440x900-11-approval | [前](before/1440x900-11-approval.png) | [后](after/1440x900-11-approval.png) | 10663 | 212 | (435, 230, 900, 247) |
| 1440x900-12-done | [前](before/1440x900-12-done.png) | [后](after/1440x900-12-done.png) | 10663 | 211 | (421, 230, 886, 247) |
| 1440x900-12-error | [前](before/1440x900-12-error.png) | [后](after/1440x900-12-error.png) | 10663 | 211 | (421, 230, 886, 247) |
| 1440x900-12-running | [前](before/1440x900-12-running.png) | [后](after/1440x900-12-running.png) | 10663 | 211 | (421, 230, 886, 247) |
| 1440x900-15-paused | [前](before/1440x900-15-paused.png) | [后](after/1440x900-15-paused.png) | 10663 | 211 | (421, 230, 886, 247) |
| 1440x900-15-trace | [前](before/1440x900-15-trace.png) | [后](after/1440x900-15-trace.png) | 60376 | 223 | (420, 172, 1405, 551) |
| 360x800-03-home | [前](before/360x800-03-home.png) | [后](after/360x800-03-home.png) | 5837 | 187 | (34, 329, 299, 346) |
| 360x800-04-detail | [前](before/360x800-04-detail.png) | [后](after/360x800-04-detail.png) | 27 | 1 | 无 |
| 360x800-08-board | [前](before/360x800-08-board.png) | [后](after/360x800-08-board.png) | 0 | 0 | 无 |
| 360x800-08-chat | [前](before/360x800-08-chat.png) | [后](after/360x800-08-chat.png) | 952 | 181 | (115, 747, 266, 763) |
| 390x844-03-home | [前](before/390x844-03-home.png) | [后](after/390x844-03-home.png) | 5767 | 187 | (36, 333, 300, 350) |
| 390x844-04-detail | [前](before/390x844-04-detail.png) | [后](after/390x844-04-detail.png) | 369 | 1 | 无 |
| 390x844-08-board | [前](before/390x844-08-board.png) | [后](after/390x844-08-board.png) | 0 | 0 | 无 |
| 390x844-08-chat | [前](before/390x844-08-chat.png) | [后](after/390x844-08-chat.png) | 952 | 181 | (115, 791, 266, 807) |
| 760x900-03-home | [前](before/760x900-03-home.png) | [后](after/760x900-03-home.png) | 8937 | 214 | (184, 397, 511, 414) |
| 760x900-08-board | [前](before/760x900-08-board.png) | [后](after/760x900-08-board.png) | 0 | 0 | 无 |
| 760x900-08-chat | [前](before/760x900-08-chat.png) | [后](after/760x900-08-chat.png) | 399 | 213 | (226, 848, 303, 861) |
| 761x900-03-home | [前](before/761x900-03-home.png) | [后](after/761x900-03-home.png) | 8937 | 214 | (184, 397, 511, 414) |
| 761x900-08-board | [前](before/761x900-08-board.png) | [后](after/761x900-08-board.png) | 952 | 180 | (144, 837, 295, 853) |
| 768x1024-03-home | [前](before/768x1024-03-home.png) | [后](after/768x1024-03-home.png) | 9053 | 214 | (184, 397, 512, 414) |
| 768x1024-08-board | [前](before/768x1024-08-board.png) | [后](after/768x1024-08-board.png) | 952 | 180 | (144, 961, 295, 977) |

## 新菜单与轮次样例

- [1440x900-09-chat-menu](after/1440x900-09-chat-menu.png)
- [1440x900-09-menu](after/1440x900-09-menu.png)
- [1440x900-09-selected-b](after/1440x900-09-selected-b.png)
- [1440x900-11-locked-a](after/1440x900-11-locked-a.png)
- [1440x900-11-preference-b](after/1440x900-11-preference-b.png)
- [360x800-09-chat-menu](after/360x800-09-chat-menu.png)
- [360x800-09-menu](after/360x800-09-menu.png)
- [390x844-09-chat-menu](after/390x844-09-chat-menu.png)
- [390x844-09-menu](after/390x844-09-menu.png)
