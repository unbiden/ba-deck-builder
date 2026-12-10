# 断箭配卡台前端

在浏览器中打开 [index.html](index.html) 即可使用。配卡器支持按国家、专精与分区组建卡组，查看单位兵牌、比较改装点数，以及通过 BA3 口令分享和导入卡组。兵器库中的改装可单独预览。

## 离线运行

前端使用原生 JavaScript，页面、数值、图片与字体均在本地加载。需要固定浏览器存储来源或调试资源请求时，在仓库根目录启动静态服务器，再访问 [本地配卡器](http://127.0.0.1:8080/)。

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory demo
```

同一浏览器使用相同地址和端口即可继续编辑原卡组。Android 壳将这套前端打包进 APK。[Android 构建说明](../_android/README.md)

## 代码与资源

| 路径 | 用途 |
| --- | --- |
| `app.js`、`ui.css`、`loadout.css` | 页面、触控交互与改装界面 |
| `core/` | 卡组规则、存储、分享编码与装备图标映射 |
| `data.js` | 单位、专精、改装和武器的离线数据 |
| `imgart/`、`imgart/thumb/` | 兵牌详情图与列表缩略图 |
| `modicons/`、`wepicons/` | 改装与武器图标 |
| `fonts/` | 随包提供的 Inter 和 Sora 字体 |

摄影来源与许可见[图片署名](photo_credits.json)。两款字体使用 SIL Open Font License 1.1。[Inter 许可](fonts/Inter-OFL.txt) · [Sora 许可](fonts/Sora-OFL.txt)

## 验证更改

在仓库根目录运行以下 Node.js 检查。改装检查会核对每个选项的图标路径及其大小写。

```sh
node demo/_test/core.js
node demo/_test/rules.js
node demo/_test/smoke.js
node demo/_test/transport.js
node demo/_test/native-storage.js
node demo/_test/assets.js
node demo/_test/mod-visuals.js
```

Windows 上安装 Edge 或 Chrome 后，可运行移动宽度下的浏览器回归，检查选装、点数变化、保存和返回操作。

```powershell
powershell -ExecutionPolicy Bypass -File demo/_test/run-browser.ps1
```
