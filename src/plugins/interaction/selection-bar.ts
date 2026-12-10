import type { DiagramContext } from "../../core/types.ts";
import { createUiIcon } from "../../ui/icons.ts";
import { computeFloatingBarPosition } from "./bar-placement.ts";

export interface SelectionBarModel {
  kind: "node" | "cluster";
  title: string;
  badge?: string;
  focusCenterActive?: boolean;
  editLabel?: string;
  copyText: string;
  onCenterTarget?: () => void;
  onEdit?: () => void;
  onClose: () => void;
}

export class SelectionBarController {
  private barEl: HTMLElement | null = null;
  private centerBtnEl: HTMLButtonElement | null = null;
  private glideTimer: number | null = null;

  show(
    ctx: DiagramContext,
    targetEl: Element,
    model: SelectionBarModel,
    opts?: { animateGlide?: boolean }
  ): void {
    this.centerBtnEl = null;
    const isReused = Boolean(this.barEl && this.barEl.isConnected && this.barEl.parentElement === ctx.hostEl);

    if (!isReused) {
      ctx.hostEl.querySelector(".xmr-selection-bar")?.remove();
      const bar = ctx.hostEl.createDiv({ cls: "xmr-selection-bar" });
      const stopBubble = (evt: Event): void => evt.stopPropagation();
      bar.addEventListener("mousedown", stopBubble);
      bar.addEventListener("click", stopBubble);
      bar.addEventListener("dblclick", stopBubble);
      this.barEl = bar;
    }

    const bar = this.barEl!;
    if (opts?.animateGlide && isReused) {
      this.triggerGlide(bar);
    } else {
      this.cancelGlide();
    }

    bar.replaceChildren();
    bar.setAttribute("aria-label", model.title || "元素操作");

    // 1. Summary badge (for clusters)
    if (model.badge) {
      bar.createSpan({ cls: "xmr-selection-badge", text: model.badge });
      bar.createSpan({ cls: "xmr-selection-divider" });
    }

    // 2. Global focus center mode toggle
    if (model.onCenterTarget) {
      const active = Boolean(model.focusCenterActive);
      const centerLabel = active ? "居中聚焦：开" : "居中聚焦：关";
      const centerBtn = bar.createEl("button", {
        cls: `xmr-toolbar-btn xmr-btn-icon-only${active ? " is-active" : ""}`,
        attr: {
          type: "button",
          title: centerLabel,
          "aria-label": centerLabel,
          "aria-pressed": String(active)
        }
      });
      centerBtn.appendChild(createUiIcon("center", 12));
      centerBtn.addEventListener("click", model.onCenterTarget);
      this.centerBtnEl = centerBtn;
    }

    // 3. Edit button (omitted in read-only views such as fullscreen modal)
    if (model.onEdit) {
      const editLabel = model.editLabel ?? "编辑";
      const editBtn = bar.createEl("button", {
        cls: "xmr-toolbar-btn xmr-btn-icon-only",
        attr: {
          type: "button",
          title: `${editLabel} (E / Enter)`,
          "aria-label": editLabel
        }
      });
      editBtn.appendChild(createUiIcon("edit", 12));
      editBtn.addEventListener("click", model.onEdit);
    }

    // 4. Copy button
    const copyBtn = bar.createEl("button", {
      cls: "xmr-toolbar-btn xmr-btn-icon-only",
      attr: {
        type: "button",
        title: "复制",
        "aria-label": "复制"
      }
    });
    let copyIcon = createUiIcon("copy", 12);
    copyBtn.appendChild(copyIcon);
    copyBtn.addEventListener("click", () => {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(model.copyText).then(() => {
          const checkIcon = createUiIcon("check", 12);
          copyIcon.replaceWith(checkIcon);
          copyIcon = checkIcon;
          copyBtn.title = "已复制";
          copyBtn.setAttribute("aria-label", "已复制");
          copyBtn.classList.add("is-active");
          window.setTimeout(() => {
            if (!copyBtn.isConnected) return;
            const origIcon = createUiIcon("copy", 12);
            copyIcon.replaceWith(origIcon);
            copyIcon = origIcon;
            copyBtn.title = "复制";
            copyBtn.setAttribute("aria-label", "复制");
            copyBtn.classList.remove("is-active");
          }, 1200);
        });
      }
    });

    // 5. Close button
    const closeBtn = bar.createEl("button", {
      cls: "xmr-toolbar-btn xmr-btn-icon-only",
      attr: {
        type: "button",
        title: "取消选中 (Esc)",
        "aria-label": "取消选中"
      }
    });
    closeBtn.appendChild(createUiIcon("close", 12));
    closeBtn.addEventListener("click", model.onClose);

    this.positionBar(ctx, bar, targetEl);
  }

  reposition(ctx: DiagramContext, targetEl: Element): void {
    if (!this.barEl || !this.barEl.isConnected) return;
    this.cancelGlide();
    this.positionBar(ctx, this.barEl, targetEl);
  }

  setFocusCenterActive(active: boolean): void {
    if (!this.centerBtnEl || !this.centerBtnEl.isConnected) return;
    const label = active ? "居中聚焦：开" : "居中聚焦：关";
    this.centerBtnEl.classList.toggle("is-active", active);
    this.centerBtnEl.title = label;
    this.centerBtnEl.setAttribute("aria-label", label);
    this.centerBtnEl.setAttribute("aria-pressed", String(active));
  }

  hide(): void {
    this.cancelGlide();
    this.centerBtnEl = null;
    if (this.barEl) {
      this.barEl.remove();
      this.barEl = null;
    }
  }

  destroy(): void {
    this.hide();
  }

  private positionBar(ctx: DiagramContext, bar: HTMLElement, targetEl: Element): void {
    const hostRect = ctx.hostEl.getBoundingClientRect();
    const stageRect = ctx.stageEl.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    const barRect = bar.getBoundingClientRect();

    const toolbarEl = ctx.hostEl.querySelector<HTMLElement>(".xmr-toolbar");
    let toolbarRect = null;
    if (toolbarEl) {
      const opacity = Number.parseFloat(window.getComputedStyle(toolbarEl).opacity || "0");
      if (opacity > 0.1) {
        toolbarRect = toolbarEl.getBoundingClientRect();
      }
    }

    const pos = computeFloatingBarPosition({
      hostRect,
      stageRect,
      targetRect,
      barWidth: barRect.width || 136,
      barHeight: barRect.height || 30,
      toolbarRect
    });

    bar.classList.toggle("is-offstage", pos.offstage);
    if (pos.offstage) return;

    bar.dataset.placement = pos.placement;
    bar.setCssProps({
      left: `${pos.left}px`,
      top: `${pos.top}px`,
      "--xmr-caret-x": `${pos.caretX}px`
    });
  }

  private triggerGlide(bar: HTMLElement): void {
    if (this.glideTimer !== null) {
      window.clearTimeout(this.glideTimer);
    }
    bar.classList.add("is-gliding");
    this.glideTimer = window.setTimeout(() => {
      this.glideTimer = null;
      bar.classList.remove("is-gliding");
    }, 170);
  }

  private cancelGlide(): void {
    if (this.glideTimer !== null) {
      window.clearTimeout(this.glideTimer);
      this.glideTimer = null;
    }
    this.barEl?.classList.remove("is-gliding");
  }
}
