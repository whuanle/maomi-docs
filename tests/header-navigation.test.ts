import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHeaderNavigation } from "../src/lib/header-navigation";

const modules = ["kafka", "threads", "moai", "reflect", "agent"].map((id) => ({ id, title: id }));
const [kafka, threads, moai, reflect, agent] = modules;

test("子菜单可单独设置短名称，保留模块原名、链接和介绍", () => {
  const project = { id: "maomi_runtime", title: "Maomi.LLM.Runtime", description: "CPU 推理" };
  const [menu] = buildHeaderNavigation([project, agent], [{
    label: "Maomi LLM",
    modules: [project.id, agent.id],
    labels: { maomi_runtime: "模型运行时", agent: " " },
  }]);
  assert.ok("children" in menu);
  assert.deepEqual(menu.children, [{ ...project, title: "模型运行时" }, agent]);
  assert.equal(project.title, "Maomi.LLM.Runtime");
});

test("未配置或有效成员不足两个时保留原有链接", () => {
  assert.deepEqual(buildHeaderNavigation(modules, []), modules);
  assert.deepEqual(buildHeaderNavigation(modules, [
    { label: "C#", modules: ["threads", "missing", "threads"] },
  ]), modules);
});

test("分组保留首个模块位置，子链接使用配置顺序，重叠分组不重复展示", () => {
  assert.deepEqual(buildHeaderNavigation(modules, [
    { label: "C#", modules: ["reflect", "threads", "threads"] },
    { label: "AI", description: "  AI 开发教程  ", modules: ["threads", "moai", "agent"] },
  ]), [
    kafka,
    { label: "C#", description: "reflect、threads", children: [reflect, threads] },
    { label: "AI", description: "AI 开发教程", children: [moai, agent] },
  ]);
});

test("保留普通模块和分组子项的介绍，空白分组介绍只列出有效成员", () => {
  const entries = [kafka, threads, reflect].map((item) => ({ ...item, description: item.id + " 教程" }));
  assert.deepEqual(buildHeaderNavigation(entries, [
    { label: "C#", description: "  ", modules: ["threads", "missing", "reflect"] },
  ]), [
    entries[0],
    { label: "C#", description: "threads、reflect", children: entries.slice(1) },
  ]);
});
