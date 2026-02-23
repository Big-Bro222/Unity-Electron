# Unity-Electron
Exploration project to combine Unity with electron

## Phase 1 Unity 独立窗口 + Electron(React) 单窗口 Dock Panels
Goals
- 产品能跑、能打包（Win+Linux）
- UI 面板系统稳定（移动/缩放/关闭/恢复/布局持久化）
- UI ↔ Unity 的 WebSocket 协议跑通
Key implementation
- Electron renderer：Golden Layout（或同类）实现 dock panels
- Unity：独立窗口渲染
- 通信：localhost WebSocket（握手、cmd/state/log）
DoD
- Win+Linux：一键启动（Electron 拉起 Unity），退出时 Unity 正确关闭
- Panel：拖拽/resize/tab/close + layout 持久化（重启后恢复）
- UI 可以发指令（比如切场景/改参数），Unity 能回状态（fps/scene/selection/log）
- 端口不写死：支持自动端口或冲突处理
- 只监听 127.0.0.1 + session token（防本机乱连）

## Phase 2：窗口贴合（Attached / Follow viewport rectangle）
Goals
- 视觉上更像“viewport 在 panel 里”，但仍不做真嵌入
- 不依赖 reparent（尽量不 SetParent / XReparentWindow）
Key implementation
- UI 获取 viewport panel 的屏幕坐标矩形（x,y,w,h）
- 通过 WebSocket 发给 Unity（或主进程直接用原生 API move/resize Unity 窗口）
- Unity 窗口跟随移动/缩放（节流，避免抖动）
DoD
- 拖动/缩放 viewport panel 时，Unity 窗口在 100ms 内跟随到位（可配置阈值）
- 多显示器 + DPI 缩放下位置正确（至少覆盖你们目标环境）
- 最小化/最大化/全屏时行为可预测（定义清楚并一致）
建议：Phase 2 先做“贴合”，不要做 reparent。这样 Wayland 风险最低。

## Phase 3：WebRTC 真嵌入 Viewport（Video + Input backchannel）
Goals
- 单窗口内真正显示 Unity 画面（viewport panel 内 <video>）
- 输入从 UI 回传 Unity（鼠标/键盘/滚轮等）
Key implementation
- Unity：采集渲染输出 → WebRTC 视频轨
- Electron：播放 <video>（Chromium 原生强项）
- 控制/输入：WebRTC DataChannel 或继续 WebSocket（都行，建议统一一条消息层）
- 低延迟策略：帧率/分辨率自适应、关键帧策略、编码参数调优
DoD
- 画面稳定（30/60fps 目标你们自己定）
- 本机端到端延迟在可接受范围（定义一个数字阈值，例如 < 80ms）
- 输入映射正确（坐标、DPI、拖拽、快捷键）
- CPU/GPU 占用可接受（定义上限）

## Phase 4：DMA-BUF/零拷贝研发
Goals
- 降低拷贝、降低延迟、降低 CPU，占用更优
- 作为可选优化层，不影响 Phase 3 的产品可用性
Key implementation
- 把它当“优化模块/实验分支”，用 feature flag 控制
- 先跑 benchmark：同分辨率/帧率下延迟、CPU、GPU、掉帧对比
DoD
- 明确量化收益（例如：CPU 降 30%、延迟降 20ms、掉帧率降低等）
- 在目标驱动/桌面环境上稳定（你们至少要定义一套官方支持矩阵）
