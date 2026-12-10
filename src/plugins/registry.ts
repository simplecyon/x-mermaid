import type { App } from "obsidian";
import type { DiagramPlugin } from "../core/types.ts";
import type { StyleRegistry } from "../styles/composer.ts";
import { InlineEditPlugin } from "./inline-edit/inline-edit-plugin.ts";
import { InteractionPlugin } from "./interaction/interaction-plugin.ts";
import { MotionPlugin } from "./motion/motion-plugin.ts";
import { ThemePlugin } from "./theme/theme-plugin.ts";
import { ViewportPlugin } from "./viewport/viewport-plugin.ts";

export function createDefaultPlugins(
  app: App,
  styleRegistry: StyleRegistry
): DiagramPlugin[] {
  return [
    new ThemePlugin(styleRegistry),
    new MotionPlugin(),
    new ViewportPlugin(app),
    new InteractionPlugin(),
    new InlineEditPlugin()
  ];
}
