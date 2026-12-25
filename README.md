# douyin-station-games（抖音小站 9:16 轻互动解压小游戏合集）

基于 **Vite + TypeScript + `zzfx` 程序化音效** 的超轻量竖屏 H5 解压小游戏合集与可复用模板。零重型引擎依赖、单作品打包约 **20 KB**，可在线试玩，也可逐个独立打包提交抖音小站。

## 收录作品

| 作品 | 类型 | 核心亮点 |
| :--- | :--- | :--- |
| **《怨气气泡膜 · 解压诊疗所》**（`bubble`） | 解压模拟器 | 单点/拖滑整排连爆、3 套主题膜、30 秒狂捏/无限禅、稀有黄金泡、红章诊断书 + 9:16 海报 |
| **《一刀切准 · 强迫症甜品师》**（`slice`） | 精准切分测验 | 5 关递增比例切割（Sutherland-Hodgman 精确裁剪至 `0.1%`）、果冻弹性分离、刀工认证书 + 9:16 海报 |
| **《一杆解压局 · 迷你台球馆 v2》**（`pool`） | 技巧/解压台球 | 9:16 子步进圆球物理、母球击点圆盘（高低杆 + 左右库边加塞）、3 档 9 关（自由解压 / 顺序进阶 / 一杆残局）、段位证书 + 9:16 海报 |

## 目录结构

- `src/kit/`：可复用 9:16 竖屏壳子（桌面手机框、抖音安全区遮罩、`zzfx` 音效解锁与静音、防误触保护、安全存储、粒子与飘字、9:16 PNG 海报生成器）
- `src/apps/bubble-detox/`：《怨气气泡膜》
- `src/apps/perfect-slice/`：《一刀切准》
- `src/apps/mini-pool/`：《一杆解压局》

## 本地开发与独立打包

```bash
npm install
npm run dev         # 启动预览台（左上角切换作品，右上角可开关「安全区」遮罩）
npm run typecheck   # TypeScript 类型检查
npm run build:all   # 构建 dist/ 预览台及 dist-bubble / dist-slice / dist-pool 三个独立包
```

> Windows PowerShell 若禁止运行 `npm.ps1`，改用 `npm.cmd` 即可。

## 单独构建某款作品用于抖音小站投稿

```bash
npm run build:bubble   # 输出到 dist-bubble/
npm run build:slice    # 输出到 dist-slice/
npm run build:pool     # 输出到 dist-pool/
```

独立构建产物采用 `./` 相对路径、不包含作品切换栏与开发按钮，可直接打包 ZIP 或交给 `douyin-interact-bridge-cli` 做校验、真机预览与上传。

## 新增第 4 款作品

1. 在 `src/apps/<name>/` 新建 `index.ts` 并实现 `StationApp` 接口。
2. 在 `src/kit/types.ts`、`src/main.ts` 与 `vite.config.ts` 注册对应 id。
3. 在 `package.json` 增加 `"build:<name>": "vite build --mode <name>"` 并加入 `build:all`。

## License

MIT
