import type { EditorView } from "@codemirror/view";
import { TFile, type App, type MarkdownPostProcessorContext } from "obsidian";
import {
  findEnclosingMermaidFence,
  matchMermaidFenceBySignature,
  replaceFencedMermaidBody,
  type MermaidFenceMatch
} from "./fence-utils.ts";
import type { SourceLocator } from "./types.ts";

export {
  findEnclosingMermaidFence,
  matchMermaidFenceBySignature,
  replaceFencedMermaidBody,
  type MermaidFenceMatch
};

export function createReadingViewLocator(
  app: App,
  sourcePath: string,
  el: HTMLElement,
  mermaidEl: HTMLElement,
  ctx: MarkdownPostProcessorContext
): SourceLocator {
  const getSection = () => ctx.getSectionInfo(el) ?? ctx.getSectionInfo(mermaidEl);

  return {
    getScopeKey() {
      return sourcePath || "reading";
    },
    canWriteBack() {
      const section = getSection();
      return Boolean(section && sourcePath);
    },
    async readSource() {
      const section = getSection();
      if (!section) return null;
      const lines = section.text.split(/\r?\n/);
      const block = findEnclosingMermaidFence(lines, section.lineStart);
      return block ? block.source : null;
    },
    async writeBack(nextSource: string) {
      const section = getSection();
      if (!section) return false;

      const file = app.vault.getAbstractFileByPath(sourcePath);
      if (!(file instanceof TFile)) return false;

      let updated = false;
      await app.vault.process(file, (data) => {
        const lines = data.split(/\r?\n/);
        const match = findEnclosingMermaidFence(lines, section.lineStart);
        if (!match) return data;
        const replaced = replaceFencedMermaidBody(data, match.lineStart, match.lineEnd, nextSource);
        if (replaced === null) return data;
        updated = true;
        return replaced;
      });
      return updated;
    }
  };
}

export function createLivePreviewLocator(
  view: EditorView,
  blockEl: HTMLElement,
  scopeKey: string
): SourceLocator {
  const resolveMatch = (): { match: MermaidFenceMatch; docText: string } | null => {
    const docText = view.state.doc.toString();
    const lines = docText.split(/\r?\n/);

    const candidateTargets: Node[] = [blockEl];
    if (blockEl.firstElementChild) {
      candidateTargets.push(blockEl.firstElementChild);
    }

    for (const target of candidateTargets) {
      let pos: number;
      try {
        pos = view.posAtDOM(target);
      } catch {
        continue;
      }

      const lineObj = view.state.doc.lineAt(Math.max(0, Math.min(pos, view.state.doc.length)));
      const anchor = lineObj.number - 1;
      for (const probe of [anchor, anchor + 1, Math.max(0, anchor - 1)]) {
        const match = findEnclosingMermaidFence(lines, probe);
        if (match) {
          return { match, docText };
        }
      }
    }

    // Scroll-invariant signature fallback: match by node IDs & label texts rendered inside blockEl
    const nodeEls = Array.from(blockEl.querySelectorAll(".pele-node, .node"));
    const nodeIds: string[] = [];
    const nodeTexts: string[] = [];
    for (const nodeEl of nodeEls) {
      const dataId = nodeEl.getAttribute("data-id") ?? nodeEl.getAttribute("data-node-id");
      if (dataId) nodeIds.push(dataId);
      const txt = nodeEl.textContent?.trim();
      if (txt) nodeTexts.push(txt);
    }

    const sigMatch = matchMermaidFenceBySignature(lines, nodeIds, nodeTexts);
    if (sigMatch) {
      return { match: sigMatch, docText };
    }

    return null;
  };

  return {
    getScopeKey() {
      return scopeKey || "live-preview";
    },
    canWriteBack() {
      return resolveMatch() !== null;
    },
    async readSource() {
      return resolveMatch()?.match.source ?? null;
    },
    async writeBack(nextSource: string) {
      const resolved = resolveMatch();
      if (!resolved) return false;
      const { match } = resolved;
      const doc = view.state.doc;
      if (match.lineStart + 1 > doc.lines || match.lineEnd + 1 > doc.lines) {
        return false;
      }

      const startLine = doc.line(match.lineStart + 1);
      const endLine = doc.line(match.lineEnd + 1);
      const from = startLine.to + 1;
      const to = Math.max(from, endLine.from - 1);

      const normalizedBody = nextSource.replace(/\r\n/g, "\n").replace(/\n$/, "");
      if (from > endLine.from) {
        view.dispatch({
          changes: { from: endLine.from, to: endLine.from, insert: normalizedBody + "\n" }
        });
      } else {
        view.dispatch({
          changes: { from, to, insert: normalizedBody }
        });
      }
      return true;
    }
  };
}
