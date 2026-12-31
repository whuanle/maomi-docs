export interface HeaderGroup {
  label: string;
  labelEn?: string;
  description?: string;
  modules: string[];
  labels?: Record<string, string>;
  labelsEn?: Record<string, string>;
}

interface HeaderModule {
  id: string;
  title: string;
  description?: string;
}

export interface HeaderDropdownItem {
  label: string;
  description: string;
  children: HeaderModule[];
}

export type HeaderItem = HeaderModule | HeaderDropdownItem;

export function buildHeaderNavigation(modules: HeaderModule[], groups: HeaderGroup[], locale = "zh"): HeaderItem[] {
  const byId = new Map(modules.map((item) => [item.id, item]));
  const grouped = new Map<string, HeaderDropdownItem>();

  for (const group of groups) {
    const children = [...new Set(group.modules)]
      .filter((id) => !grouped.has(id))
      .map((id) => byId.get(id))
      .filter((item): item is HeaderModule => item !== undefined)
      .map((item) => {
        const title = (locale === "en" && group.labelsEn?.[item.id]?.trim()) || group.labels?.[item.id]?.trim();
        return title ? { ...item, title } : item;
      });
    // 允许显式配置单项菜单，多项分组因缺失或重叠只剩一项时仍保留原链接。
    if (!children.length || (children.length === 1 && group.modules.length > 1)) continue;

    const dropdown = {
      label: locale === "en" && group.labelEn ? group.labelEn : group.label,
      description: group.description?.trim() || children.map((item) => item.title).join("、"),
      children,
    };
    for (const child of children) grouped.set(child.id, dropdown);
  }

  // 顶栏沿用原模块位置，组内顺序由 headerGroups 控制。同一分组只渲染一次。
  return [...new Set(modules.map((item) => grouped.get(item.id) ?? item))];
}
