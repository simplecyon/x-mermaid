import assert from "node:assert/strict";
import test from "node:test";
import { getMessages, resolveLocale, setHostLocaleDetector } from "../src/i18n/index.ts";

test("resolveLocale honors explicit settings", () => {
  setHostLocaleDetector(() => "zh-CN");
  assert.equal(resolveLocale("en"), "en");

  setHostLocaleDetector(() => "en-US");
  assert.equal(resolveLocale("zh"), "zh");

  setHostLocaleDetector(null);
});

test("resolveLocale auto detects zh vs en via host locale detector", () => {
  setHostLocaleDetector(() => "zh-CN");
  assert.equal(resolveLocale("auto"), "zh");

  setHostLocaleDetector(() => "zh-TW");
  assert.equal(resolveLocale("auto"), "zh");

  setHostLocaleDetector(() => "en-GB");
  assert.equal(resolveLocale("auto"), "en");

  setHostLocaleDetector(() => "ja");
  assert.equal(resolveLocale("auto"), "en");

  setHostLocaleDetector(null);
});

test("getMessages returns localized strings with X-Mermaid branding", () => {
  const en = getMessages("en");
  const zh = getMessages("zh");

  assert.match(en.notices.motionState(true), /^X-Mermaid:/);
  assert.match(zh.notices.motionState(true), /^X-Mermaid：/);
  assert.equal(en.toolbar.fitDiagram, "Fit diagram");
  assert.equal(zh.toolbar.fitDiagram, "适配画布");
  assert.equal(en.inlineEdit.save, "Save");
  assert.equal(zh.inlineEdit.save, "保存");
  assert.ok(en.settings.plugins.viewport.name.length > 0);
  assert.ok(zh.settings.plugins.viewport.name.length > 0);
});
