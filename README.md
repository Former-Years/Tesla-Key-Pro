# Tesla Key Pro 1.0.1

面向 iOS Scripting 的离线蓝牙车钥匙、车辆控制与本机仪表盘。非 Tesla 官方应用，仅用于自己有权控制的车辆。

## 更新记录

- 1.0.1：修复远程安装后缺少调试自检模块导致脚本无法启动的问题；正式运行代码不再依赖 tests 目录。自检使用源项目公开协议测试向量，不包含真实车辆凭据。

## 安装

1. 在 iPhone 安装 [Scripting](https://apps.apple.com/app/id6479691128)，使用支持相应蓝牙、小组件及后台蓝牙 API 的版本。
2. 在 Scripting 的远程脚本导入功能中粘贴本项目地址：
   `https://github.com/Former-Years/Tesla-Key-Pro`
3. 如提示缺少依赖，在 Scripting 内安装 package.json 声明的 npm 依赖。
4. 打开脚本，在设置填写自己的车辆 VIN，按照提示使用实体钥匙卡在车内配对。

也可以下载仓库的 ZIP 文件后导入。仓库根目录即脚本目录。远程更新应使用本项目地址，而非源项目地址。

## 功能

- 蓝牙车身状态、线框车型图与四门俯视图，可点击部件操作。
- 界面统一使用源项目 Model Y 线框素材，不提供车型外观切换。其他车型的实际蓝牙控制兼容性未验证。
- 空调、座椅、充电、门锁、车窗、寻车、胎压、媒体及高级控制。
- 本机行车统计、每日归档、最近 10 条样本、七天前明细归档与全部记录清理。
- 经典线框小组件及仪表盘。后台蓝牙只读车身状态。
- 自动门锁是前台试验功能，默认关闭，需主动启用并确认；不是后台自动门锁，不可替代官方手机钥匙。

## 小组件参数

- 小号：lock、door_fl、door_fr、door_rl、door_rr、frunk、trunk、charge。
- 中号、大号：留空使用线框布局，兼容 classic。
- dashboard：车辆仪表盘。
- 小组件显示最近一次本机缓存；未读取、断连或超时不代表实际车锁状态。

## 隐私

发布包不包含用户车辆 VIN、真实钥匙、会话密钥、用户账号令牌、蓝牙缓存、行车记录或本机日志。安装者自行配置。运行中的车辆资料与历史记录保存在 Scripting 本机存储；私钥保存在系统钥匙串。本脚本不接入 Tesla 云账号、不依赖自建服务器。不要公开包含个人车辆信息的调试日志。

## 安全与兼容性

实车返回的字段、支持的指令因车型、固件及 Scripting 版本而异。本机模拟与语法测试不能替代 iPhone 及实车测试。后台事件由 iOS 调度，不保证持续连接。自动门锁前台试验需要确认 P 挡、车内无人、开合件关闭及稳定信号；请始终实际确认锁车结果。操作前确保车辆及周围环境安全。

## 致谢和许可

特别感谢 [alexcz-a11y / Tesla Key](https://github.com/alexcz-a11y/tesla-key-scripting) 及所有贡献者。本项目基于原项目修改；协议定义参考 [Tesla vehicle-command](https://github.com/teslamotors/vehicle-command)。保留原项目 Apache-2.0 许可证、NOTICE 和源文件署名。参阅 [LICENSE](LICENSE)、[NOTICE](NOTICE)、[原项目文档](UPSTREAM-README.md)。
