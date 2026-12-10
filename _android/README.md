# 断箭配卡台 · Android

应用使用原生 Android WebView 展示离线配卡器。当前版本为 2.2.0，包名为 `com.ba.deckeditor`，支持 Android 7.0（API 24）及以上版本。

## 在 Windows 上构建

准备 JDK 17 和 Android SDK，在 SDK Manager 中安装 Android SDK Platform 34 与 Android SDK Build-Tools 34.0.0。如果需要 USB 安装，再安装 Android SDK Platform-Tools。

设置 `JAVA_HOME` 指向含 `bin\javac.exe` 的 JDK 目录，设置 `ANDROID_HOME` 指向含 `platforms` 和 `build-tools` 的 SDK 目录。也可把便携工具链放在 `_android/tools/jdk` 和 `_android/tools/sdk`，脚本优先使用项目内工具。工具齐全后可离线构建。

在项目根目录运行以下命令。

```powershell
powershell -ExecutionPolicy Bypass -File .\_android\build.ps1
```

脚本将 `demo/` 中的前端、数据和图片打入 APK，再编译 Java、对齐 APK 并验证签名。输出文件名来自 AndroidManifest.xml，本版输出为 `_android/build/BADeck-2.2.0.apk`。

第一次构建时，会在本机生成 `_android/debug.keystore`，此后的构建复用它。备份自己的密钥，以便后续构建能覆盖升级同一签名的安装包。

## 安装与调试

打开手机的 USB 调试并允许电脑连接，在项目根目录运行以下命令即可安装刚构建的 APK。

```powershell
powershell -ExecutionPolicy Bypass -File .\_android\deploy.ps1
```

`-ApkFile` 可指定其他 APK，`-Shot` 会在启动后把应用画面保存到 `_android/build/shot.png`。已有安装与新包签名相同才能覆盖升级。自建 APK 使用首次构建时生成的个人调试密钥。

Java 源码位于 `app/src/com/ba/deckeditor/`。`MainActivity` 管理 WebView，`AssetServer` 通过本地回环地址提供 APK 内的静态资源，`DurableStorage` 把卡组写入应用私有存储。可通过 Chromium 的 `chrome://inspect` 调试已授权连接的设备。
