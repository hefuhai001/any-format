# 格式支持

## 矩阵

「读」= 可解析，「写」= 可生成。文本/表格族为纯 JS 实现，Office/PDF/图片/音频依赖可选引擎。

| 格式 | 读 | 写 | 依赖 |
| --- | --- | --- | --- |
| `markdown` | ✓ | ✓ | 无 |
| `html` | ✓ | ✓ | 无 |
| `text` | ✓ | ✓ | 无 |
| `csv` / `tsv` | ✓ | ✓ | 无 |
| `json` | ✓ | ✓ | 无 |
| `docx` | ✓ | ✓ | `mammoth` / `docx` |
| `xlsx` | ✓ | ✓ | `xlsx` |
| `xls` | ✓ | ✓ | `xlsx` |
| `pptx` | ✓ | ✓ | `fflate` / `pptxgenjs` |
| `pdf` | ✓（仅文本） | ✓ | `pdf-parse` / `pdfkit` |
| `doc` | ✓（仅文本） | ✗ | `word-extractor` |
| `png` / `jpeg` / `webp` / `avif` / `tiff` / `gif` | ✓ | ✓ | `sharp` |
| `wav` / `mp3` / `flac` / `ogg` / `aac` / `m4a` | ✓ | ✓ | `ffmpeg` |

图片族任意两两互转都是直达转换（6 × 5 = 30 条边），`jpg` / `jpe` 归一为 `jpeg`，`tif` 归一为 `tiff`。音频族同样是 30 条直达边。

常见的两跳链路：

```ts
await convert(docxBuffer, 'docx', 'pdf');        // docx → html → pdf
await convert(xlsxBuffer, 'xlsx', 'markdown');   // 直接命中
await convert(csvText, 'csv', 'xlsx');           // 直接命中
await convert(pptxBuffer, 'pptx', 'docx');       // pptx → markdown → docx
await convert(pdfBuffer, 'pdf', 'markdown');     // pdf → text → markdown
await convert(pngBuffer, 'jpg', 'webp');         // 直接命中
await convert(wavBuffer, 'wav', 'mp3');          // 直接命中
```

`canConvert(from, to, { maxHops: 3 })` 可查询是否可达。

## 可选引擎

核心包零运行时依赖。按需安装所需格式的引擎：

```bash
# Word
npm i mammoth          # docx 读取
npm i docx             # docx 生成
npm i word-extractor   # 老式 .doc 读取

# Excel
npm i xlsx             # xlsx / xls 读写（SheetJS）

# PowerPoint
npm i fflate pptxgenjs # pptx 读取 / 生成

# PDF
npm i pdf-parse        # pdf 文本提取
npm i pdfkit           # pdf 生成

# 图片
npm i sharp            # png / jpeg / webp / avif / tiff / gif 互转

# 音频
npm i ffmpeg-static    # 内置 ffmpeg 二进制；也可改用系统 ffmpeg
```

这些包声明为 `peerDependencies` 且全部 `optional: true`。未安装时只有对应格式的转换会失败，并抛出带安装命令的错误，其他格式不受影响。

## 二进制用法

二进制格式输入 `Buffer`/`Uint8Array`，输出 `Uint8Array`：

```ts
import { readFile, writeFile } from 'node:fs/promises';
import { convert } from '@hefuhai001/any-format';

const docx = await readFile('report.docx');   // 不要传 'utf8'
const { data } = await convert(docx, 'docx', 'markdown');  // string

const pdf = await convert('# 报告', 'markdown', 'pdf');
await writeFile('report.pdf', pdf.data as Uint8Array);
```

传字符串给二进制格式会抛 `InvalidInputError`，提示改用 `fs.readFile()`。

### 中文 PDF

`pdfkit` 内置字体只覆盖拉丁字符，输出中文需指定 TTF/OTF 字体：

```ts
await convert(md, 'markdown', 'pdf', {
  converterOptions: { fontPath: './fonts/SourceHanSans.ttf' },
});
```

## 各格式的转换器选项

### docx

```ts
// 读取
{ styleMap?: string[] }              // mammoth 样式映射
// 写入
{ title?: string; fontSize?: number }
```

### xlsx / xls

```ts
// 读取
{ sheet?: string | number; header?: boolean }   // 工作表名或索引
// 写入
{ sheetName?: string }
```

### pptx

```ts
// 读取
{ slideNumbers?: boolean; notes?: boolean }   // notes 开启后按页归属演讲者备注
// 写入
{ layout?: 'LAYOUT_16x9' | 'LAYOUT_4x3' | 'LAYOUT_WIDE'; titleSize?: number; bodySize?: number; fontFace?: string }
```

写入时按 `#` 一级标题与 `---` 分页，每页首段作为标题。`notes: true` 时备注随所属幻灯片输出（`text` 段为 `[Notes]`，`markdown` 为引用块，`html` 为 `<aside class="notes">`），不会另算一页。

### pdf

```ts
// 读取
{ pages?: number[] }                                  // 1-based 页码
// 写入
{ fontPath?: string; size?: 'A4' | 'A3' | 'LETTER' | 'LEGAL'; margin?: number; fontSize?: number; title?: string }
```

### 图片族

```ts
{
  quality?: number;                 // 1–100，jpeg/webp/avif 默认 82
  lossless?: boolean;               // webp / avif / tiff 无损
  background?: string;              // 目标无 alpha 通道时的底色，默认 '#ffffff'
  animated?: boolean;               // 保留多帧，仅对 gif / webp 目标生效
}
```

```ts
const webp = await convert(pngBuffer, 'png', 'webp', {
  converterOptions: { quality: 75, lossless: false },
});

await writeFile('photo.jpg', webp.data as Uint8Array);
```

透明背景转成 `jpeg` 时会按 `background` 压平；EXIF 方向会在编码前自动摆正。

除 `convert()` 外还有两个直连辅助函数：

```ts
import { convertImage, readImageInfo } from '@hefuhai001/any-format';

const avif = await convertImage(pngBuffer, 'avif', { quality: 60 });
const info = await readImageInfo(avif);
// { format: 'heif', width, height, channels, hasAlpha, space, density, pages? }
```

### 音频族

```ts
{
  bitrate?: number;          // kbps，有损目标默认 192；ogg 会换算成 -q:a
  sampleRate?: number;       // 重采样，例如 44100
  channels?: number;         // 声道数，1 = 单声道
  compressionLevel?: number; // flac 0–12，默认 5
  ffmpegPath?: string;       // 指定 ffmpeg 可执行文件
}
```

```ts
const mp3 = await convert(wavBuffer, 'wav', 'mp3', {
  converterOptions: { bitrate: 128, sampleRate: 44100, channels: 2 },
});

await writeFile('voice.mp3', mp3.data as Uint8Array);
```

解码与编码都通过 stdin/stdout 管道完成，不落临时文件；只有 `m4a` 使用临时文件（ipod/mp4 复用器要求输出可 seek），用完即删。WAV 输出会把 ffmpeg 留下的流式长度占位符补齐，生成标准文件头。

ffmpeg 可执行文件的解析顺序：`converterOptions.ffmpegPath` → 环境变量 `FFMPEG_PATH` → 可选包 `ffmpeg-static` → `PATH` 里的 `ffmpeg`。都没找到时会抛出带安装提示的错误：

```ts
import { convertAudio, resolveFfmpeg } from '@hefuhai001/any-format';

const flac = await convertAudio(wavBuffer, 'flac', { compressionLevel: 9 });
await resolveFfmpeg(); // 当前会使用哪个 ffmpeg
```

### 文本族

```ts
// markdown -> html
{ document?: boolean; title?: string; escapeHtml?: boolean }
// html -> markdown
{ headingStyle?: 'atx' | 'setext'; bullet?: '-' | '*' | '+'; wrap?: number }
// html -> text（纯文本：不含 #、- 等 Markdown 标记，链接为 "label (href)"）
{ preserveLineBreaks?: boolean; collapseWhitespace?: boolean }
// text -> html
{ document?: boolean; paragraphs?: boolean; title?: string }
// csv 解析 / 序列化
{ delimiter?: string; header?: boolean; quote?: string; trim?: boolean }
{ eol?: string; quoteAll?: boolean }
// 表格对齐
{ align?: 'left' | 'center' | 'right' }
```

## 已知限制

- **`.doc` 只读**：OLE2/BIFF 二进制在纯 JS 中没有可靠的写入实现。需要 `.doc` 输出时用 `docx` 或 LibreOffice（`libreoffice --headless --convert-to doc`）
- **`.ppt` 不支持**：请先转为 `.pptx`
- **`.pdf` 只提取文本**：不还原表格、图片与版式；`pdf → xlsx` 这类结构性重建不可达
- **图片只做像素级转码**：不做裁剪、缩放、滤镜；`bmp` / `heic` / `svg` 未登记为格式（`sharp` 未编译对应编码器时不保证可用）。GIF 输出固定走调色板量化，动态图需显式传 `animated: true`
- **音频依赖外部 ffmpeg**：`ogg` 固定为 Vorbis（有损时用 VBR，`bitrate` 会换算成 `-q:a`），需要 Opus 时用 `ffmpeg` 自行转；不处理视频轨，也不提供流式 API。大文件会整体读入内存
- **`markdown → html` 是子集实现**：覆盖标题、列表、引用、栅栏代码块、表格、链接/图片、粗斜体/删除线。需要完整 CommonMark 时用 `registerConverter()` 接入 `marked` / `remark`
- **升级优先级**：同一格式对有多实现时按 `priority` 取最高者，可用 `findAll()` 查看全部
