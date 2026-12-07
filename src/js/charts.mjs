/**
 * @fileoverview Accessible, zero-dependency SVG chart renderers for CampusUrja OS.
 * Uses SVG DOM primitives (no inline CSS or third-party chart libraries).
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

/**
 * Renders the Hourly Campus Demand vs. Optimized Load vs. Rooftop Solar curve.
 * @param {SVGElement} svg
 * @param {Array<{ hour: string, demandKw: number, optimizedKw: number, solarKw: number }>} series
 */
export function renderHourlyChart(svg, series) {
  if (!svg || !Array.isArray(series) || series.length === 0) return;
  svg.replaceChildren();

  const width = 640;
  const height = 240;
  const pad = { top: 20, right: 20, bottom: 34, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    60,
    ...series.flatMap((d) => [d.demandKw, d.optimizedKw, d.solarKw])
  );
  const yMax = Math.ceil(maxVal / 20) * 20;

  // Horizontal grid lines + labels
  for (let i = 0; i <= 4; i += 1) {
    const val = Math.round((yMax / 4) * i);
    const y = pad.top + plotH - (plotH * i) / 4;
    svg.appendChild(
      createSvgEl('line', {
        x1: pad.left,
        y1: y,
        x2: width - pad.right,
        y2: y,
        class: 'chart-grid',
      })
    );
    const label = createSvgEl('text', {
      x: pad.left - 8,
      y: y + 4,
      'text-anchor': 'end',
      class: 'chart-axis-text',
    });
    label.textContent = String(val);
    svg.appendChild(label);
  }

  const xStep = plotW / Math.max(1, series.length - 1);
  const toPoint = (idx, val) => {
    const x = pad.left + idx * xStep;
    const y = pad.top + plotH - (val / yMax) * plotH;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  };

  // Solar area fill
  const solarPts = series.map((d, i) => toPoint(i, d.solarKw));
  const areaPath = [
    `M ${pad.left} ${pad.top + plotH}`,
    ...solarPts.map(([x, y]) => `L ${x} ${y}`),
    `L ${pad.left + (series.length - 1) * xStep} ${pad.top + plotH}`,
    'Z',
  ].join(' ');
  svg.appendChild(createSvgEl('path', { d: areaPath, class: 'chart-area-solar' }));

  const buildLine = (key, cls) => {
    const pts = series.map((d, i) => toPoint(i, d[key]).join(',')).join(' ');
    svg.appendChild(createSvgEl('polyline', { points: pts, class: cls, fill: 'none' }));
  };

  buildLine('demandKw', 'chart-line-baseline');
  buildLine('optimizedKw', 'chart-line-optimized');
  buildLine('solarKw', 'chart-line-solar');

  // X-axis hour labels (every 2 hours for readability)
  series.forEach((d, i) => {
    if (i % 2 === 0 || i === series.length - 1) {
      const x = pad.left + i * xStep;
      const label = createSvgEl('text', {
        x,
        y: height - 10,
        'text-anchor': 'middle',
        class: 'chart-axis-text',
      });
      label.textContent = d.hour.slice(0, 2) + 'h';
      svg.appendChild(label);
    }
  });
}

/**
 * Renders the Block-Wise Baseline vs. Optimized Load horizontal/vertical bar chart.
 * @param {SVGElement} svg
 * @param {Array<{ block: string, baselineKw: number, optimizedKw: number }>} blocks
 */
export function renderBlockChart(svg, blocks) {
  if (!svg || !Array.isArray(blocks) || blocks.length === 0) return;
  svg.replaceChildren();

  const width = 520;
  const height = 240;
  const pad = { top: 20, right: 16, bottom: 44, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxKw = Math.max(20, ...blocks.map((b) => b.baselineKw));
  const yMax = Math.ceil(maxKw / 10) * 10;

  for (let i = 0; i <= 4; i += 1) {
    const val = Math.round((yMax / 4) * i);
    const y = pad.top + plotH - (plotH * i) / 4;
    svg.appendChild(
      createSvgEl('line', {
        x1: pad.left,
        y1: y,
        x2: width - pad.right,
        y2: y,
        class: 'chart-grid',
      })
    );
    const label = createSvgEl('text', {
      x: pad.left - 8,
      y: y + 4,
      'text-anchor': 'end',
      class: 'chart-axis-text',
    });
    label.textContent = String(val);
    svg.appendChild(label);
  }

  const groupW = plotW / blocks.length;
  const barW = Math.min(28, groupW * 0.28);

  blocks.forEach((b, idx) => {
    const center = pad.left + idx * groupW + groupW / 2;
    const baseH = (b.baselineKw / yMax) * plotH;
    const optH = (b.optimizedKw / yMax) * plotH;

    svg.appendChild(
      createSvgEl('rect', {
        x: center - barW - 3,
        y: pad.top + plotH - baseH,
        width: barW,
        height: baseH,
        rx: 4,
        class: 'chart-bar-baseline',
      })
    );

    svg.appendChild(
      createSvgEl('rect', {
        x: center + 3,
        y: pad.top + plotH - optH,
        width: barW,
        height: optH,
        rx: 4,
        class: 'chart-bar-optimized',
      })
    );

    const text = createSvgEl('text', {
      x: center,
      y: height - 12,
      'text-anchor': 'middle',
      class: 'chart-axis-text',
    });
    text.textContent = b.block.split(' ')[0];
    svg.appendChild(text);
  });
}
