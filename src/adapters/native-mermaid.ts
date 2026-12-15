import type { DiagramType, RendererAdapter, SvgMetrics } from "../core/types.ts";

function stripLeadingDirectives(source: string): string {
  const lines = source.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("%%")) {
      i++;
      continue;
    }
    if (trimmed === "---") {
      i++;
      while (i < lines.length && lines[i].trim() !== "---") {
        i++;
      }
      if (i < lines.length && lines[i].trim() === "---") {
        i++;
      }
      continue;
    }
    break;
  }

  return lines.slice(i).join("\n").trimStart();
}

export class NativeMermaidAdapter implements RendererAdapter {
  readonly id = "native-mermaid";

  detectDiagramType(source: string, svgEl?: SVGSVGElement): DiagramType {
    const cleaned = stripLeadingDirectives(source).toLowerCase();
    if (/^(flowchart|graph)\b/.test(cleaned)) return "flowchart";
    if (/^sequencediagram\b/.test(cleaned)) return "sequence";
    if (/^statediagram(?:-v2)?\b/.test(cleaned)) return "state";
    if (/^classdiagram\b/.test(cleaned)) return "class";
    if (/^erdiagram\b/.test(cleaned)) return "er";
    if (/^mindmap\b/.test(cleaned)) return "mindmap";
    if (/^gantt\b/.test(cleaned)) return "gantt";
    if (/^pie\b/.test(cleaned)) return "pie";
    if (/^gitgraph\b/.test(cleaned)) return "gitGraph";
    if (/^journey\b/.test(cleaned)) return "journey";
    if (/^timeline\b/.test(cleaned)) return "timeline";
    if (/^quadrantchart\b/.test(cleaned)) return "quadrant";

    if (svgEl) {
      if (svgEl.classList.contains("pele-flowchart")) return "flowchart";
      if (svgEl.classList.contains("pele-sequence")) return "sequence";
      if (svgEl.classList.contains("pele-state")) return "state";
      if (svgEl.classList.contains("pele-class")) return "class";
      if (svgEl.classList.contains("pele-er")) return "er";
      if (svgEl.classList.contains("pele-mindmap")) return "mindmap";
      if (svgEl.classList.contains("pele-gantt")) return "gantt";
      if (svgEl.classList.contains("pele-pie")) return "pie";
      if (svgEl.classList.contains("pele-gitgraph")) return "gitGraph";
      if (svgEl.classList.contains("pele-journey")) return "journey";
      if (svgEl.classList.contains("pele-timeline")) return "timeline";
      if (svgEl.classList.contains("pele-quadrant")) return "quadrant";

      const ariaRole = svgEl.getAttribute("aria-roledescription")?.toLowerCase() ?? "";
      if (ariaRole.includes("flowchart")) return "flowchart";
      if (ariaRole.includes("sequence")) return "sequence";
      if (ariaRole.includes("state")) return "state";
      if (ariaRole.includes("class")) return "class";
      if (/^(?:er|erdiagram|entity-relationship)(?:$|[-\s])/.test(ariaRole.trim())) return "er";
      if (ariaRole.includes("mindmap")) return "mindmap";
      if (ariaRole.includes("gantt")) return "gantt";
      if (ariaRole.includes("pie")) return "pie";
      if (ariaRole.includes("gitgraph")) return "gitGraph";
      if (ariaRole.includes("journey")) return "journey";
      if (ariaRole.includes("timeline")) return "timeline";
      if (ariaRole.includes("quadrant")) return "quadrant";
    }

    return "unknown";
  }

  extractSvgMetrics(svgEl: SVGSVGElement): SvgMetrics {
    const viewBoxAttr = svgEl.getAttribute("viewBox");
    if (viewBoxAttr) {
      const parts = viewBoxAttr
        .trim()
        .split(/[\s,]+/)
        .map((n) => Number.parseFloat(n));
      if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2] > 0 && parts[3] > 0) {
        return {
          viewBoxMinX: parts[0],
          viewBoxMinY: parts[1],
          width: parts[2],
          height: parts[3]
        };
      }
    }

    const rawAttrWidth = svgEl.getAttribute("width")?.trim() ?? "";
    const rawAttrHeight = svgEl.getAttribute("height")?.trim() ?? "";
    const attrWidth =
      rawAttrWidth && !rawAttrWidth.endsWith("%") ? Number.parseFloat(rawAttrWidth) : NaN;
    const attrHeight =
      rawAttrHeight && !rawAttrHeight.endsWith("%") ? Number.parseFloat(rawAttrHeight) : NaN;
    if (Number.isFinite(attrWidth) && attrWidth > 0 && Number.isFinite(attrHeight) && attrHeight > 0) {
      return {
        viewBoxMinX: 0,
        viewBoxMinY: 0,
        width: attrWidth,
        height: attrHeight
      };
    }

    const rect = svgEl.getBoundingClientRect();
    return {
      viewBoxMinX: 0,
      viewBoxMinY: 0,
      width: rect.width > 0 ? rect.width : 640,
      height: rect.height > 0 ? rect.height : 320
    };
  }
}
