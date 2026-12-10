const SVG_NS = "http://www.w3.org/2000/svg";

export type UiIconKind =
  | "flow"
  | "center"
  | "zoom-out"
  | "zoom-in"
  | "fit"
  | "wheel"
  | "fullscreen"
  | "edit"
  | "copy"
  | "check"
  | "close";

function createSvgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

/**
 * Create a crisp stroke SVG icon shared across diagram toolbars, selection bars, and modals.
 */
export function createUiIcon(kind: UiIconKind, size = 13): SVGSVGElement {
  const svg = createSvgElement("svg", {
    viewBox: "0 0 16 16",
    width: String(size),
    height: String(size),
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.55",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true"
  });
  svg.classList.add("xmr-micro-icon");

  switch (kind) {
    case "flow":
      svg.appendChild(
        createSvgElement("path", {
          d: "M2 8h1.8M5.6 8h2.2M9.6 8h3.9M11 5.2 13.8 8 11 10.8"
        })
      );
      break;
    case "center":
      svg.appendChild(
        createSvgElement("circle", {
          cx: "8",
          cy: "8",
          r: "3.2"
        })
      );
      svg.appendChild(
        createSvgElement("path", {
          d: "M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2"
        })
      );
      break;
    case "zoom-out":
      svg.appendChild(createSvgElement("path", { d: "M3.5 8h9" }));
      break;
    case "zoom-in":
      svg.appendChild(createSvgElement("path", { d: "M8 3.5v9M3.5 8h9" }));
      break;
    case "fit":
      svg.appendChild(
        createSvgElement("path", {
          d: "M2.5 5.5V3a.5.5 0 0 1 .5-.5h2.5M10.5 2.5H13a.5.5 0 0 1 .5.5v2.5M13.5 10.5V13a.5.5 0 0 1-.5.5h-2.5M5.5 13.5H3a.5.5 0 0 1-.5-.5v-2.5"
        })
      );
      svg.appendChild(
        createSvgElement("rect", {
          x: "5.5",
          y: "5.5",
          width: "5",
          height: "5",
          rx: "1"
        })
      );
      break;
    case "wheel":
      svg.appendChild(
        createSvgElement("rect", {
          x: "4.2",
          y: "2",
          width: "7.6",
          height: "12",
          rx: "3.8"
        })
      );
      svg.appendChild(createSvgElement("path", { d: "M8 4.8v2.4" }));
      break;
    case "fullscreen":
      svg.appendChild(
        createSvgElement("path", {
          d: "M10 2.5h3.5V6M13.5 2.5 9.2 6.8M6 13.5H2.5V10M2.5 13.5 6.8 9.2"
        })
      );
      break;
    case "edit":
      svg.appendChild(
        createSvgElement("path", {
          d: "M11.2 2.5a1.5 1.5 0 0 1 2.1 2.1L5.4 12.5 2.5 13.5l1-2.9 7.7-8.1Z"
        })
      );
      break;
    case "copy":
      svg.appendChild(
        createSvgElement("rect", {
          x: "5",
          y: "5",
          width: "8",
          height: "9",
          rx: "1.5"
        })
      );
      svg.appendChild(
        createSvgElement("path", {
          d: "M3.5 11H3a1.5 1.5 0 0 1-1.5-1.5V3A1.5 1.5 0 0 1 3 1.5h6.5A1.5 1.5 0 0 1 11 3v.5"
        })
      );
      break;
    case "check":
      svg.appendChild(createSvgElement("path", { d: "M3 8.5 6.5 12 13 4.5" }));
      break;
    case "close":
      svg.appendChild(createSvgElement("path", { d: "M4 4l8 8M12 4l-8 8" }));
      break;
  }

  return svg;
}
