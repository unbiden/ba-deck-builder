# 前端回归

`browser-v2.html` 是 2.1 版的浏览器回归入口。它在同源 iframe 中载入产品的 `ui.css`、`loadout.css` 和脚本，以真实 DOM 事件检查各页，并以 320、390、450 CSS 像素宽度检查布局。可以直接打开文件，也可以通过本地静态服务访问。

测试覆盖页面标语与展示统计清理、卡组新建、单位加减、筛选、排序、抽屉、草稿保存与放弃、BA3 分享、删除确认、弹层返回和焦点归还。改装专项检查逐槽选择、恢复默认、长型号与价格排列、窄屏滚动、卡面摘要、保存详情、运输换装与兵器库预览。测试只清理本轮创建的卡组。

运行结束后，页面标题为 `BROWSER-V2-PASS` 或 `BROWSER-V2-FAIL`，`#result` 显示逐项结果；自动化可读取 `window.BA_BROWSER_QA.done/passed/failed/log/errors`。

本机已有 Edge/Chrome 时可运行 `powershell -ExecutionPolicy Bypass -File demo/_test/run-browser.ps1`，默认执行 v2。执行器为浏览器创建独立临时配置目录，检查边界后再清理。

`browser.html` 是 v0.7 的历史交互用例，其中“图片点击加卡”等约定已被 v2 界面替代，保留作历史参考，不能用它判断当前界面。

Node 检查继续从开发目录运行：

```powershell
node demo/_test/core.js
node demo/_test/rules.js
node demo/_test/smoke.js
node demo/_test/transport.js
node demo/_test/load.js
node demo/_test/assets.js
node demo/_test/native-storage.js
```

`smoke.js` 通过无头 DOM 验证渲染与草稿保存语义，其中自绘确认弹层需要显式点击确认/取消/放弃按钮。真实事件绑定、焦点、布局与滚动应以浏览器回归及真机结果为准。
