"use client";

import { maomiStrings } from "@/lib/maomi-ui";
import { useLocale } from "@/lib/i18n-context";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Download, Search } from "lucide-react";

const symbols = [
  ["操作", "✓ 确认 check", "✕ 关闭 close", "＋ 新增 plus", "− 减少 minus", "↻ 刷新 refresh", "↶ 撤销 undo", "↷ 重做 redo", "✎ 编辑 edit", "✂ 剪切 cut", "⚙ 设置 settings", "⌕ 查找 search", "✉ 邮件 mail"],
  ["方向", "← 左 left", "→ 右 right", "↑ 上 up", "↓ 下 down", "↗ 外链 external", "↘ 右下 southeast", "↔ 水平 horizontal", "↕ 垂直 vertical", "⇄ 切换 swap", "⇧ 上移 shift", "⇩ 下载 download", "↵ 返回 return"],
  ["状态", "★ 收藏 star", "☆ 未收藏 outline", "♥ 喜欢 heart", "♡ 关注 like", "⚠ 警告 warning", "ⓘ 说明 info", "● 在线 online", "○ 离线 offline", "◉ 选中 selected", "◎ 目标 target", "✔ 完成 done", "✗ 失败 failed"],
  ["导航", "⌂ 首页 home", "☰ 菜单 menu", "⋮ 更多 more", "… 省略 ellipsis", "‹ 上一页 previous", "› 下一页 next", "« 首项 first", "» 末页 last", "▾ 展开 expand", "▸ 折叠 collapse", "☷ 列表 list", "▦ 网格 grid"],
  ["媒体", "▶ 播放 play", "◀ 倒退 back", "Ⅱ 暂停 pause", "■ 停止 stop", "♪ 音符 note", "♫ 音乐 music", "◐ 对比 contrast", "☀ 浅色 sun", "☾ 深色 moon", "⚡ 闪电 zap", "◷ 时间 time", "∞ 循环 loop"],
  ["标记", "◆ 菱形 diamond", "◇ 轮廓 outline", "▲ 升序 ascending", "▼ 降序 descending", "✦ 高亮 sparkle", "☑ 已勾选 checked", "☐ 待选 box", "☒ 排除 exclude", "⌘ 命令 command", "⌥ 选项 option", "⌫ 退格 delete", "⏎ 回车 enter"],
];

const keywords: Record<string, string> = {
  search: "搜索查找放大镜", user: "用户成员个人头像", settings: "设置齿轮", house: "首页主页房子",
  star: "收藏星标", heart: "喜欢爱心心形", mail: "邮件信封", folder: "文件夹目录", file: "文件文档",
  image: "图像图片相册", camera: "相机拍照", bell: "消息通知铃铛", calendar: "日历日期",
  clock: "时间时钟", alarm: "闹钟", cloud: "云存储", download: "下载导出", upload: "上传导入",
  arrow: "箭头方向", chevron: "展开折叠箭头", left: "左返回", right: "右前进", up: "上", down: "下",
  plus: "加号新增添加", minus: "减号移除", trash: "删除回收站", check: "确认成功完成勾选",
  circle: "圆形", square: "方形", x: "关闭取消错误", info: "信息说明", triangle: "三角形",
  alert: "警告提醒异常", menu: "菜单导航", ellipsis: "更多", link: "链接", external: "外部",
  eye: "可见显示查看预览", off: "隐藏关闭", play: "播放", pause: "暂停", music: "音乐",
  lock: "锁定安全", key: "钥匙密码", log: "登录退出", shield: "安全防护", pencil: "编辑修改",
  pen: "笔书写", copy: "复制", clipboard: "剪贴板", save: "保存", send: "发送", refresh: "刷新",
  undo: "撤销", redo: "重做", rotate: "旋转", filter: "筛选过滤", list: "列表", grid: "网格",
  table: "表格", chart: "图表统计", layout: "布局", panel: "面板", code: "代码", terminal: "终端",
  database: "数据库", server: "服务器", monitor: "显示器桌面", smartphone: "手机", globe: "全球地球",
  bot: "机器人", message: "消息对话", sun: "太阳浅色", moon: "月亮深色", shopping: "购物商城",
  printer: "打印", map: "地图", pin: "定位固定", loader: "加载中", palette: "颜色调色板",
};

interface IconItem {
  name: string;
  search: string;
  glyph?: string;
  shape?: string;
}

const glyphItems = (lang: string): IconItem[] => symbols.flatMap(([group, ...entries]) => entries.map(entry => {
  const [glyph, zh, en] = entry.split(" ");
  const name = lang === "en" ? en : zh;
  return { name, glyph, search: group + " " + entry };
}));

interface IconPack {
  shapes: Record<string, string>;
  license: string;
}

const featured = ["Search", "House", "Settings", "User", "Bell", "Star", "Heart", "Mail", "Calendar",
  "Folder", "FileText", "Image", "Download", "Upload", "Plus", "Check", "Pencil", "Trash2",
  "Copy", "Share2", "Eye", "Lock", "CircleHelp", "Ellipsis"];
const pageSize = 36;

function vectors(pack: IconPack): IconItem[] {
  const names = new Set([...featured, ...Object.keys(pack.shapes)]);
  return Array.from(names).filter(name => pack.shapes[name]).map(name => {
    const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(" ");
    const aliases = words.map(word => keywords[word.replace(/\d+$/, "")] ?? "").join(" ");
    return { name, search: name.toLowerCase() + " " + aliases, shape: pack.shapes[name] };
  });
}

function svg(item: IconItem, size: number, color: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${item.shape}</svg>`;
}

function dataUri(markup: string) {
  return "data:image/svg+xml," + encodeURIComponent(markup);
}

export function ComponentIcons() {
  const locale = useLocale();
  const m = maomiStrings[locale];
  const glyphs = glyphItems(locale);
  const [items, setItems] = useState<IconItem[]>([]);
  const [license, setLicense] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [isGlyph, setIsGlyph] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(24);
  const [color, setColor] = useState("#2563eb");
  const [selected, setSelected] = useState<IconItem>();
  const [status, setStatus] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const [manual, setManual] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/nsh__maomiui/lucide.json", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("图标加载失败");
        return response.json();
      })
      .then((pack: IconPack) => {
        setItems(vectors(pack));
        setLicense(pack.license);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  const term = query.trim().toLowerCase().replace(/[-_ ]/g, "");
  const matches = (isGlyph ? glyphs : items).filter(item => item.search.includes(term));
  const pages = Math.ceil(matches.length / pageSize);
  const visible = matches.slice(page * pageSize, (page + 1) * pageSize);
  const active = selected ?? visible[0];

  function changePage(next: number) {
    list.current?.scrollTo(0, 0);
    setPage(next);
    setSelected(undefined);
    setStatus("");
  }

  function snippet(item: IconItem) {
    if (item.glyph) {
      return `<Icon glyph="${item.glyph}" size={${size}} color="${color}" accessibilityLabel="${item.name}" />`;
    }
    return `<Image alt="${item.name}" style={{ width: ${size}, height: ${size}, backgroundColor: "transparent", borderRadius: 0 }} src="${dataUri(svg(item, size, color))}" />`;
  }

  async function copy(text: string, kind: "glyph" | "TSX") {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(kind);
    } catch {
      setManual(text);
      setStatus("manual");
    }
  }

  return (
    <div className="nsh-icons">
      <div className="nsh-icon-filters">
        <div className="nsh-icon-types">
          {[false, true].map(glyph => (
            <button key={String(glyph)} type="button" aria-pressed={isGlyph === glyph}
              onClick={() => { setIsGlyph(glyph); changePage(0); }}>
              {glyph ? `${m.glyphs} ${glyphs.length}` : `Lucide ${items.length || ""}`}
            </button>
          ))}
        </div>
        <label>
          <Search size={16} />
          <input type="search" aria-label={m.searchIcon} placeholder={m.iconHint}
            value={query} onChange={event => { setQuery(event.target.value); changePage(0); }} />
        </label>
      </div>
      {active ? <>
        <div className="nsh-icon-settings">
          <strong>{active.name}</strong>
          <label>{m.size}
            <select aria-label={m.iconSize} value={size} onChange={event => { setSize(Number(event.target.value)); setStatus(""); }}>
              {[16, 20, 24, 32, 40].map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label>{m.color}
            <input type="color" aria-label={m.iconColor} value={color} onChange={event => { setColor(event.target.value); setStatus(""); }} />
          </label>
          <button type="button" onClick={() => copy(snippet(active), "TSX")}>
            {status === "TSX" ? <Check size={15} /> : <Copy size={15} />}
            <span aria-live="polite">{status === "TSX" ? m.copyTsxDone : m.copyTsx}</span>
          </button>
          {active.glyph ? (
            <button type="button" onClick={() => copy(active.glyph!, "glyph")}>
              <span aria-live="polite">{status === "glyph" ? m.copyGlyphDone : m.copyGlyph}</span>
            </button>
          ) : (
            <a download={active.name + ".svg"} href={dataUri(svg(active, size, color).replace("</svg>",
              "<metadata>" + license.replaceAll("&", "&amp;").replaceAll("<", "&lt;") + "</metadata></svg>"))}>
              <Download size={15} /> SVG
            </a>
          )}
        </div>
        {status === "manual" && <label>{m.manual}<textarea readOnly value={manual} onFocus={e => e.target.select()} /></label>}
        <div className="nsh-icon-list" ref={list}>
          {visible.map(item => (
            <button type="button" key={item.name} aria-label={item.name} title={item.name}
              aria-pressed={item.name === active.name} onClick={() => { setSelected(item); setStatus(""); }}>
              {item.glyph ? <span style={{ fontSize: size, color }}>{item.glyph}</span>
                : <Image src={dataUri(svg(item, size, color))} alt="" width={size} height={size} unoptimized />}
              <small>{item.name}</small>
            </button>
          ))}
        </div>
        <div className="nsh-icon-pages">
          <span>{m.iconCount(matches.length)}</span>
          <button type="button" aria-label={m.prev} disabled={!page} onClick={() => changePage(page - 1)}><ChevronLeft size={16} /></button>
          {page + 1} / {pages}
          <button type="button" aria-label={m.next} disabled={page + 1 >= pages} onClick={() => changePage(page + 1)}><ChevronRight size={16} /></button>
        </div>
      </> : !isGlyph && !items.length ? (
        failed ? <button type="button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>{m.retryIcons}</button> : m.loading
      ) : <p>{m.noIcons}<button type="button" onClick={() => setQuery("")}>{m.clear}</button></p>}
      {!isGlyph && license && <details><summary>{m.license}</summary><pre>{license}</pre></details>}
    </div>
  );
}
