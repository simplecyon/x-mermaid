import { getDiagramCapabilities } from "../../core/capabilities.ts";
import type { DiagramContext, DiagramPlugin, MotionMode } from "../../core/types.ts";
import { getMessages } from "../../i18n/index.ts";
import { createUiIcon } from "../../ui/icons.ts";

const EDGE_SELECTORS =
  ".pele-edge path, .pele-edge line, .edgePaths path, .edgePath path, path.flowchart-link, path[data-edge='true'], path[class*='edge-thickness'], path.transition, path.relation, line.messageLine0, line.messageLine1, path.messageLine0, path.messageLine1, .pele-message path, .pele-message line";

function getFlowEdgeElements(svgEl: SVGSVGElement): Element[] {
  return Array.from(svgEl.querySelectorAll(EDGE_SELECTORS)).filter(
    (el) =>
      !el.closest("marker, defs") &&
      !el.classList.contains("arrowMarkerPath") &&
      !el.classList.contains("pele-marker") &&
      !el.classList.contains("xmr-edge-hit-target") &&
      !el.classList.contains("actor-line") &&
      !el.classList.contains("pele-lifeline") &&
      !el.classList.contains("loopLine") &&
      el.getAttribute("data-xmr-seq") !== "lifeline"
  );
}

interface MotionState {
  btnEl: HTMLButtonElement | null;
}

const STATE_KEY = "motion:state";

export function resolveEffectiveMotionEnabled(ctx: DiagramContext): boolean {
  if (!getDiagramCapabilities(ctx.diagramType).supportsFlowMotion) {
    return false;
  }
  if (ctx.motionOverride !== null) {
    return ctx.motionOverride !== "off";
  }
  if (ctx.resolvedStyle && !ctx.resolvedStyle.motion.enabledByDefault) {
    return false;
  }
  return ctx.settings.motionEnabled;
}

export function resolveEffectiveMotionMode(ctx: DiagramContext): MotionMode {
  return resolveEffectiveMotionEnabled(ctx) ? "all" : "off";
}

export class MotionPlugin implements DiagramPlugin {
  readonly id = "motion";
  readonly name = "Flowing edge motion";
  readonly description = "Toggle flowing dashed animation along diagram edges.";

  onTransform(ctx: DiagramContext): void {
    const state = this.ensureState(ctx);
    if (!getDiagramCapabilities(ctx.diagramType).supportsFlowMotion) {
      state.btnEl = null;
      this.applyMotionUi(ctx, false);
      return;
    }

    const enabled = resolveEffectiveMotionEnabled(ctx);
    this.applyMotionUi(ctx, enabled);

    const edges = getFlowEdgeElements(ctx.svgEl);
    edges.forEach((edge) => {
      edge.classList.add("xmr-flow-edge");
    });

    ctx.registerToolbarItem({
      id: "motion-toggle",
      order: 20,
      render: (container) => {
        const btn = container.createEl("button", {
          cls: "xmr-toolbar-btn xmr-btn-icon-only",
          attr: { type: "button" }
        });
        btn.appendChild(createUiIcon("flow"));
        this.applyMotionUi(ctx, resolveEffectiveMotionEnabled(ctx), btn);

        btn.addEventListener("click", (evt) => {
          evt.stopPropagation();
          const nextEnabled = !resolveEffectiveMotionEnabled(ctx);
          const nextMode: MotionMode = nextEnabled ? "all" : "off";
          ctx.motionOverride = nextMode;
          ctx.savePersistedState({
            motionOverride: nextEnabled,
            motionModeOverride: nextMode
          });
          this.applyMotionUi(ctx, nextEnabled, btn);
        });

        state.btnEl = btn;
      }
    });
  }

  onInteract(ctx: DiagramContext): void {
    const state = this.ensureState(ctx);
    const onSettingsChanged = (): void => {
      this.applyMotionUi(
        ctx,
        resolveEffectiveMotionEnabled(ctx),
        state.btnEl?.isConnected ? state.btnEl : null
      );
    };
    ctx.hostEl.addEventListener("xmr:settings-changed", onSettingsChanged);
    ctx.addCleanup(() => {
      ctx.hostEl.removeEventListener("xmr:settings-changed", onSettingsChanged);
      state.btnEl = null;
    });
  }

  onDestroy(ctx: DiagramContext): void {
    const state = ctx.getPluginState<MotionState>(STATE_KEY);
    if (state) {
      state.btnEl = null;
    }
    ctx.hostEl.classList.remove(
      "xmr-motion-on",
      "xmr-motion-all",
      "xmr-motion-active",
      "xmr-motion-focus"
    );
    delete ctx.hostEl.dataset.xmrMotion;
    ctx.svgEl
      .querySelectorAll(".xmr-flow-edge")
      .forEach((el) => el.classList.remove("xmr-flow-edge"));
  }

  private ensureState(ctx: DiagramContext): MotionState {
    let state = ctx.getPluginState<MotionState>(STATE_KEY);
    if (!state) {
      state = { btnEl: null };
      ctx.setPluginState(STATE_KEY, state);
    }
    return state;
  }

  private applyMotionUi(
    ctx: DiagramContext,
    enabled: boolean,
    btnEl?: HTMLButtonElement | null
  ): void {
    ctx.hostEl.classList.remove("xmr-motion-all", "xmr-motion-focus");
    ctx.hostEl.classList.toggle("xmr-motion-on", enabled);
    ctx.hostEl.classList.toggle("xmr-motion-active", enabled);
    ctx.hostEl.dataset.xmrMotion = enabled ? "on" : "off";
    if (btnEl) {
      const tb = getMessages(ctx.settings.uiLanguage).toolbar;
      const label = enabled ? tb.flowOn : tb.flowOff;
      btnEl.classList.toggle("is-active", enabled);
      btnEl.title = label;
      btnEl.setAttribute("aria-label", label);
      btnEl.setAttribute("aria-pressed", String(enabled));
    }
  }
}
