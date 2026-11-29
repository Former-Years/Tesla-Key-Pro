<div align="center">

<img src="assets/icon.png" width="88" alt="Tesla Key Pro">

# Tesla Key Pro

**把 iPhone 变成 Tesla 的蓝牙车钥匙，车控、车况与本机统计一处查看。**

运行在 iOS 的 Scripting App 里 · 基于 Tesla vehicle-command 蓝牙协议 · 无需登录 Tesla 账号或部署服务器

![version](https://img.shields.io/badge/version-1.2.1-111111?style=flat-square)
![Scripting](https://img.shields.io/badge/Scripting-script-E31937?style=flat-square)
![license](https://img.shields.io/badge/license-Apache--2.0-1C3FBF?style=flat-square)

<br>

<img src="https://github.com/alexcz-a11y/tesla-key-scripting/raw/readme-assets/widgets-dark.png" alt="原版深色模式小组件" width="100%">

<img src="https://github.com/alexcz-a11y/tesla-key-scripting/raw/readme-assets/widgets-light.png" alt="原版浅色模式小组件" width="100%">

</div>

## 亮点

- **离线蓝牙车钥匙**：手机直接通过蓝牙与车辆通信，不需要 Tesla 账号、OAuth Token 或自建服务器；私钥保存在系统钥匙串。
- **原生风格车辆首页**：集中查看电量、表显续航、车锁与开合件、温度、里程和胎压，标明读取时间及蓝牙 / 缓存来源；支持线框车型图与四门俯视图操作。
- **车辆位置与导航**：首页地图下方可直接刷新位置，或用高德地图、Apple 地图、百度地图规划步行路线。轻点地图可打开支持拖动和缩放的大图。
- **分组车辆控制**：车身与连接、空调与座椅、充电管理、车门与安全、胎压、媒体及高级设置；提供夏日降温、冬日暖车、闪灯寻车和停车检查等快捷场景。
- **本机行车统计**：记录实际读取到的里程、电量和续航，查看今日、近 7 / 30 个自然日的观测里程、每日归档及最近 10 条样本；支持归档旧样本与清理全部记录。
- **主屏幕与控制中心**：保留原版深浅色线框小组件，支持小、中、大尺寸与车辆仪表盘；控制中心提供固定上锁操作。小组件展示本机缓存，显示刷新本身不主动唤醒车辆；点击车控按钮会尝试连接并执行指令。
- **后台只读与前台试验**：后台蓝牙只读取车身状态；靠近解锁 / 离开上锁是默认关闭、每次须手动启动的前台试验功能。

<div align="center">
<img src="https://github.com/alexcz-a11y/tesla-key-scripting/raw/readme-assets/widgets-small.png" alt="原版小号小组件" width="100%">
<br><br>
<img src="readme-assets/app-ui.png" alt="Tesla Key Pro 的车辆首页、功能列表、车辆数据和设置界面" width="100%">
</div>

界面采用 iOS 原生风格，首页用卡片展示车况和常用车控，车辆功能、详细数据和钥匙设置按分组排列。

目前仅提供 **Model Y 线框素材**，不提供车型外观切换。其他车型的实际蓝牙控制兼容性未验证；可读取字段及可执行指令取决于车型、固件与 Scripting 版本。

## 安装

1. 在 iPhone 安装 [Scripting](https://apps.apple.com/app/id6479691128)，使用支持所需蓝牙、小组件及后台蓝牙 API 的版本。
2. 在 Scripting 里添加远程脚本，地址填：

   ```text
   https://github.com/Former-Years/Tesla-Key-Pro
   ```

3. 如依赖未自动安装，在「工具 → npm 包」安装 `package.json` 声明的 `@noble/curves`、`protobufjs`。
4. 如需跟随本项目更新，在脚本设置里启用自动更新。

也可以[下载本项目 ZIP](https://github.com/Former-Years/Tesla-Key-Pro/archive/refs/heads/main.zip) 后导入，仓库根目录即脚本目录。远程安装与更新请使用上面的 **Tesla-Key-Pro** 地址。

## 开始使用

1. 打开脚本 →「设置」→「车辆 VIN」，填写自己的车辆 VIN。
2. 点「配对本机钥匙」：人在车内、实体钥匙卡在手边，按提示刷卡并在车机屏幕上确认。
3. 在脚本中连接一次车辆并读取状态，再添加主屏幕小组件。
4. 日常可用「刷新车身状态」读取车锁、车门与开合件；「刷新蓝牙车况」在车辆休眠时会先询问是否尝试唤醒。
5. 如需后台只读，在设置中注册后台蓝牙任务；实际运行时机由 iOS 决定。
6. 靠近已唤醒的车辆时，点首页地图下方的「刷新位置」读取蓝牙坐标。离开后可查看上次位置，在首页点「导航」选择地图 App。

## 小组件参数

| 尺寸 / 用途 | 参数 |
| --- | --- |
| 小号：车锁、四门、前备箱、后备箱、充电口 | `lock`（默认）、`door_fl`、`door_fr`、`door_rl`、`door_rr`、`frunk`、`trunk`、`charge` |
| 中号、大号：原版线框控车布局 | 留空；兼容 `classic` |
| 中号：四门控制 | `door`，分别弹开左前门、右前门、左后门、右后门 |
| 车辆仪表盘 | `dashboard` |
| 控制中心 | 添加脚本提供的固定上锁按钮 |

小组件显示最近一次本机缓存；未读取、断连或超时不代表车辆实际车锁状态。操作后请确认车辆实际结果。

## 统计与使用边界

- 观测里程来自区间首末有效里程读数，不等于完整行程；未运行脚本或未读取车辆时，不会补造历史数据。
- 满电表显续航换算使用电量 ≥ 70% 的单次样本，不代表电池健康度。车辆充入计数可能来自上次充电会话，不汇总为日充电量。
- 车辆未返回的字段显示 `—`；部分车型的蓝牙接口可能不返回胎压。
- 车辆位置通过近距离蓝牙读取，刷新不主动唤醒车机。首页显示车机提供的定位时间。离车后可查看最近保存的位置。地图预览需要支持 MapKit 的 Scripting 版本。
- 后台蓝牙由 iOS 调度，不保证持续连接，不自动开锁、上锁或唤醒车机。
- 自动门锁仅在脚本前台运行、手动启动试验后尝试，需确认 P 挡、车内无人、开合件关闭及稳定信号；断连或退到后台会暂停。不可替代官方手机钥匙，请始终实际确认锁车结果。

## 隐私

公开发布包不包含用户车辆 VIN、真实钥匙、会话密钥、账号令牌、蓝牙缓存、行车记录或本机日志；安装者自行配置。车辆资料与历史记录保存在 Scripting 本机存储，私钥保存在系统钥匙串。本脚本不接入 Tesla 云账号，不依赖自建服务器。

请勿公开包含个人车辆信息或凭据的截图、调试日志和本机存储。

## 更新记录

- **1.2.1**：首页地图下方新增等宽的「刷新位置」和「导航」按钮，定位时间与状态合为一行。中国区优先使用车机返回的对应地图坐标，刷新时保留较新的定位记录。
- **1.2.0**：中号小组件新增 `door` 参数，分别显示四扇车门的状态和弹开按钮。参数留空使用原布局。
- **1.1.0**：首页新增车辆位置地图，支持蓝牙读取并保存最近一次位置，可通过高德地图、Apple 地图或百度地图步行导航。
- **1.0.2**：完善脚本中英文描述，注明目前仅提供 Model Y 线框图片。
- **1.0.1**：修复远程安装后缺少调试自检模块导致脚本无法启动的问题；正式运行代码不再依赖 tests 目录。自检使用源项目公开协议测试向量，不包含真实车辆凭据。

## 说明与致谢

非 Tesla 官方项目，仅用于自己有权控制的车辆。实车返回的字段、支持的指令因车型、固件及 Scripting 版本而异；本机模拟与语法测试不能替代 iPhone 及实车测试。操作前确保车辆及周围环境安全。

特别感谢 [alexcz-a11y / Tesla Key](https://github.com/alexcz-a11y/tesla-key-scripting) 及所有贡献者。本项目基于原项目修改，保留上游蓝牙钥匙实现、小组件与原始素材的署名；`proto/` 下的协议定义来自 [Tesla vehicle-command](https://github.com/teslamotors/vehicle-command)。

保留原项目 [Apache License 2.0](LICENSE)、[NOTICE](NOTICE) 和源文件署名。
