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

test("英文子菜单优先使用英文名称，未指定时保留原名称和链接", () => {
  const framework = { id: "maomi_framework", title: "Maomi Framework" };
  const mq = { id: "maomi_mq", title: "Maomi.MQ" };
  const groups = [{
    label: "Maomi 框架",
    modules: [framework.id, mq.id],
    labels: { maomi_framework: "Maomi 快速开发框架" },
    labelsEn: { maomi_framework: "Maomi Rapid Development Framework" },
  }];
  for (const [locale, title] of [["zh", "Maomi 快速开发框架"], ["en", "Maomi Rapid Development Framework"]]) {
    const [menu] = buildHeaderNavigation([mq, framework], groups, locale);
    assert.ok("children" in menu);
    assert.deepEqual(menu.children, [{ ...framework, title }, mq]);
  }
});

test("显式配置单个模块时显示中英文下拉菜单，缺少该模块时跳过", () => {
  const tutorial = { id: "learnkafka", title: "Kafka" };
  const groups = [{ label: "中间件", labelEn: "Middleware", modules: [tutorial.id] }];
  for (const [locale, label] of [["zh", "中间件"], ["en", "Middleware"]]) {
    assert.deepEqual(buildHeaderNavigation([agent, tutorial, moai], groups, locale), [
      agent, { label, description: "Kafka", children: [tutorial] }, moai,
    ]);
  }
  assert.deepEqual(buildHeaderNavigation([agent], groups), [agent]);
});

test("未配置或多项分组有效成员不足两个时保留原有链接", () => {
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
