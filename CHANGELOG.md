# 版本记录 / Changelog

## 0.5.0

- 新增简体中文、繁體中文和 English 三种界面。默认跟随浏览器，也可以点地球图标切换。Choose a language from the globe menu or follow the browser.
- 手册、示例、补白标记、错误提示和双面测试页同步切换，保留原稿和排版设置。Localized guides, samples, blank labels, errors and test sheets preserve the original documents and layout.
- 新增翻译完整性校验和三语言离线回归测试。Check message keys and placeholders during the build and test all three languages offline.

## 0.4.2

- 在打印预览或正反对照中切换分栏时，回到对应的原稿页。Keep the correct source page when switching column counts.
- 整理超过 20 步后，撤销到历史记录上限再应用，仍会保留界面中剩余的操作。Apply the visible draft even after exhausting undo history.
- 兼容模式和去灰底转换期间可取消直接打印。快速切换设置后，只使用最后一次有效排版。Cancel during print conversion and discard superseded results.

## 0.4.1

- 同一窗口可选择复用最近的双面试印结果。纸张尺寸或方向不一致时暂停应用。Reuse the last calibration on matching sheets in this window.
- 自动补白页可印上「此页留白」，原稿空白页保持原样。Optional labels for generated padding only.
- 核对两套八页样卷的导出和浏览器打印版，增加独立 PDFium 检查。Compare trial exports with Chromium print output using PDFium.

## 0.4.0

- 新增「正反对照」，按张跳转，区分分卷补白、末页无背页及跨卷共纸。Compare both sides of a sheet and spot missing or shared backs.
- 双面测试后可根据箭头方向选择是否旋转偶数页，关闭弹窗保留原设置。Apply a duplex correction from a printed test sheet.
- 新增可选 PDF 兼容模式，按打印外观生成静态图片，支持和去灰底一起使用。Optional rasterization includes supported printable annotations and form appearances.
- 增加离线回归用例及虚构试印样卷。Extended offline tests and synthetic trial sheets.

## 0.3.0

- 修复裁切框越界导致的预览与输出尺寸差异。Match visible bounds to the physical page.
- 直接打印先检查纸型和渲染预算，支持取消准备及转为 PDF 导出。Preflight and cancel print preparation.
- 长卷可跳页，旋转页码错误时阻止打印，去灰底改为分条处理。Page navigation, validation and memory improvements.
- 补充 Zlib 声明、依赖锁文件、离线浏览器回归测试和 CI 配置。Additional notices, locked dependencies and browser checks.

## 0.2.0

- 多卷合并与逐卷补白，支持 PDF、JPEG 和 PNG。Batch import and duplex padding after layout.
- 文件及页面整理，支持排序、移除、旋转和应用前撤销。Paper and page organization.
- 两栏或三栏拆分、多种纸型、统一纸张方向及边距。More layouts, paper sizes and margins.
- 可选黑白去灰底、深色模式及班级用纸量估算。Optional grayscale cleanup, dark mode and copy estimates.

## 0.1.0

- 离线 PDF 预览、A3 与 A4 转换、双面纠正、测试页及中文手册。Offline preview, split and merge, duplex correction, calibration and Chinese help.
