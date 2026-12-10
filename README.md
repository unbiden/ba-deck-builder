# 断箭配卡台

《Broken Arrow》的非官方离线配卡器。可以在浏览器中使用，也可以打包为 Android 应用。当前版本为 **2.2.0**，支持 Android 7.0 及以上。

- 按国家、专精和分区筛选单位，查看点数、数量与运输限制。
- 浏览 395 张高清兵牌，对照图标、型号和点数差选择改装。
- 在本机保存卡组，通过 BA3 分享码导入或导出。

## 运行

直接打开 [demo/index.html](demo/index.html) 即可使用网页版。Android 版需要 JDK 17、Android SDK Platform 34 和 Build-Tools 34.0.0。在 Windows PowerShell 中从仓库根目录运行以下命令。

```powershell
powershell -ExecutionPolicy Bypass -File .\_android\build.ps1
```

默认输出为 `_android/build/BADeck-2.2.0.apk`。首次构建会生成本机调试签名。已有安装的覆盖升级需要使用同一签名。[Android 构建与安装说明](_android/README.md)

## 项目结构

| 目录 | 内容 |
| --- | --- |
| [demo](demo/) | 前端、离线数据、兵牌与装备图标 |
| [demo/core](demo/core/) | 配卡规则、点数、存储和分享码 |
| [demo/_test](demo/_test/) | Node.js 测试与浏览器交互检查 |
| [_android/app](_android/app/) | Android WebView、离线资源服务和桌面图标 |
| [_android/artwork](_android/artwork/) | 图标源稿和导出脚本 |

## 资源署名

游戏名称、单位美术及装备图标的权利归原权利人。摄影来源及许可记录在 [图片署名](demo/photo_credits.json)，字体许可随 [字体文件](demo/fonts/) 提供。
