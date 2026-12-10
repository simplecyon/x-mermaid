import type { DiagramContext, DiagramPlugin } from "./types.ts";

export interface ManagedDiagramContext extends DiagramContext {
  clearToolbarItems(): void;
  flushToolbar(): void;
}

export class DiagramPipeline {
  private readonly plugins: DiagramPlugin[];

  constructor(plugins: DiagramPlugin[]) {
    this.plugins = plugins;
  }

  listPlugins(): DiagramPlugin[] {
    return [...this.plugins];
  }

  private getEnabledPlugins(ctx: DiagramContext): DiagramPlugin[] {
    return this.plugins.filter((plugin) => ctx.settings.enabledPlugins[plugin.id] !== false);
  }

  mount(ctx: ManagedDiagramContext): void {
    ctx.clearToolbarItems();
    const active = this.getEnabledPlugins(ctx);
    for (const plugin of active) {
      plugin.onTransform?.(ctx);
    }
    for (const plugin of active) {
      plugin.onLayout?.(ctx);
    }
    for (const plugin of active) {
      plugin.onInteract?.(ctx);
    }
    ctx.flushToolbar();
  }

  refresh(ctx: ManagedDiagramContext): void {
    ctx.clearToolbarItems();
    const active = this.getEnabledPlugins(ctx);
    for (const plugin of active) {
      plugin.onTransform?.(ctx);
    }
    for (const plugin of active) {
      plugin.onLayout?.(ctx);
    }
    ctx.flushToolbar();
  }

  destroy(ctx: ManagedDiagramContext): void {
    const reversed = [...this.plugins].reverse();
    for (const plugin of reversed) {
      plugin.onDestroy?.(ctx);
    }
  }
}
