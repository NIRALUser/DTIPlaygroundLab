<template>
  <div class="qc-chart" ref="wrap">
    <div v-if="title" class="text-subtitle2">{{ title }}</div>
    <div v-if="legend.length" class="qc-legend text-caption">
      <span v-for="l in legend" :key="l.name" class="q-mr-md">
        <span class="qc-swatch" :style="{ background: l.color, borderRadius: l.round ? '50%' : '2px', opacity: l.opacity ?? 1 }"></span>{{ l.name }}
      </span>
    </div>
    <svg :width="width" :height="height" class="qc-svg" role="img" :aria-label="title || yLabel">
      <g class="qc-grid">
        <line v-for="t in yTicks.ticks" :key="'gy' + t" :x1="m.l" :x2="width - m.r" :y1="sy(t)" :y2="sy(t)" />
      </g>
      <g class="qc-axis">
        <text v-for="t in yTicks.ticks" :key="'ty' + t" :x="m.l - 6" :y="sy(t) + 4" text-anchor="end">{{ fmt(t) }}</text>
        <text v-for="t in xTicks.ticks" :key="'tx' + t" :x="sx(t)" :y="height - m.b + 16" text-anchor="middle">{{ fmt(t) }}</text>
        <text :x="(m.l + width - m.r) / 2" :y="height - 4" text-anchor="middle">{{ xLabel }}</text>
        <text :transform="`translate(12,${(m.t + height - m.b) / 2}) rotate(-90)`" text-anchor="middle">{{ yLabel }}</text>
        <line :x1="m.l" :x2="width - m.r" :y1="height - m.b" :y2="height - m.b" class="qc-baseline" />
      </g>
      <path v-for="(b, bi) in bandPaths" :key="'b' + bi" :d="b.d" :fill="b.color" :fill-opacity="b.opacity" stroke="none" />
      <g v-for="(s, si) in drawn" :key="'s' + si">
        <template v-if="s.bars">
          <rect v-for="b in s.barRects" :key="b.i" :x="b.x" :y="b.y" :width="b.w" :height="b.h" rx="1.5"
                :fill="b.flag ? flagColor : s.color" />
        </template>
        <path v-else :d="s.path" fill="none" :stroke="s.color" :stroke-width="s.strokeWidth" :stroke-opacity="s.opacity"
              :stroke-dasharray="s.dashed ? '5 4' : undefined" stroke-linejoin="round" stroke-linecap="round" />
      </g>
      <g>
        <template v-for="(s, si) in drawn" :key="'m' + si">
          <circle v-for="p in s.markPoints" :key="p.i" :cx="p.x" :cy="p.y" r="4" :fill="flagColor" stroke="#fff" stroke-width="2" />
        </template>
      </g>
      <g v-if="hover !== null">
        <line :x1="sx(x[hover])" :x2="sx(x[hover])" :y1="m.t" :y2="height - m.b" class="qc-crosshair" />
        <template v-for="(s, si) in tipSeries" :key="'h' + si">
          <circle v-if="s.value !== null && !s.bars" :cx="sx(x[hover])" :cy="sy(s.value)" r="4" :fill="s.color" stroke="#fff" stroke-width="2" />
        </template>
      </g>
      <rect :x="m.l" :y="m.t" :width="Math.max(0, width - m.l - m.r)" :height="Math.max(0, height - m.t - m.b)" fill="transparent"
            @mousemove="onMove" @mouseleave="hover = null; nearSeries = -1" />
    </svg>
    <div v-if="hover !== null" class="qc-tooltip text-caption" :style="tipStyle">
      <div class="text-weight-bold">{{ xLabel }} {{ fmt(x[hover]) }}<span v-if="xInfo && xInfo[hover]"> · {{ xInfo[hover] }}</span></div>
      <div v-for="(s, si) in tipSeries" :key="'t' + si">
        <span class="qc-swatch" :style="{ background: s.color }"></span>{{ s.name }}: <b>{{ s.value === null ? '–' : fmtValue(s.value) }}</b>
        <span v-if="s.flag" class="text-negative"> (flagged)</span>
      </div>
      <div v-for="(b, bi) in tipBands" :key="'tb' + bi" class="text-grey-8">
        <span class="qc-swatch" :style="{ background: b.color, opacity: b.opacity }"></span>{{ b.name }}: {{ b.text }}
      </div>
      <div v-if="hiddenCount > 0" class="text-grey-7">{{ hiddenCount }} more series (move vertically to pick one)</div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { Num } from 'src/qc/parsers';
import { SERIES_COLORS, FLAG_COLOR, MUTED_COLOR, extent, niceTicks, linePath, nearestIndex, formatTick, areaPath } from 'src/qc/chart';
import { formatValue } from 'src/qc/parsers';

export interface ChartSeries {
  name: string;
  values: Num[];
  marks?: number[];
  bars?: boolean;
  color?: string;
  emphasis?: boolean; // drawn on top, always in the tooltip (e.g. the mean of many profiles)
  dashed?: boolean;
}

// Shaded range between two curves (e.g. mean -/+ 2 SD), drawn under the series
export interface ChartBand {
  name: string;
  lower: Num[];
  upper: Num[];
  color?: string;
  opacity?: number;
}

// Line / bar chart with one y axis, flagged points, crosshair and tooltip. With many series (profiles) the lines are
// thin and faint, and the tooltip shows the emphasized series and the one closest to the pointer.
export default defineComponent({
  name: 'LineChart',
  props: {
    x: { type: Array as PropType<number[]>, required: true },
    series: { type: Array as PropType<ChartSeries[]>, required: true },
    xInfo: { type: Array as PropType<string[] | null>, default: null }, // extra text per x position in the tooltip
    title: { type: String, default: '' },
    xLabel: { type: String, default: '' },
    yLabel: { type: String, default: '' },
    height: { type: Number, default: 200 },
    bands: { type: Array as PropType<ChartBand[]>, default: () => [] },
  },
  setup(props) {
    const wrap = ref<HTMLElement | null>(null);
    const width = ref(600);
    const hover = ref<number | null>(null);
    const nearSeries = ref(-1);
    const mouse = ref({ x: 0, y: 0 });
    const m = { l: 60, r: 16, t: 10, b: 36 };
    const many = computed(() => props.series.length > 8);
    let observer: ResizeObserver | null = null;

    onMounted(() => {
      if (!wrap.value) return;
      width.value = Math.max(240, wrap.value.clientWidth || 600);
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => { if (wrap.value) width.value = Math.max(240, wrap.value.clientWidth); });
        observer.observe(wrap.value);
      }
    });
    onBeforeUnmount(() => observer?.disconnect());

    const colorOf = (s: ChartSeries, i: number) => s.color
      || (many.value ? (s.emphasis ? '#191919' : MUTED_COLOR) : SERIES_COLORS[i % SERIES_COLORS.length]);
    const hasBars = computed(() => props.series.some((s) => s.bars));
    const xTicks = computed(() => {
      const [lo, hi] = extent([props.x]);
      const t = niceTicks(lo, hi, Math.max(2, Math.floor(width.value / 90)));
      return { ticks: t.ticks.filter((v) => v >= lo && v <= hi), lo, hi };
    });
    const yTicks = computed(() => {
      const [lo, hi] = extent([...props.series.map((s) => s.values), ...props.bands.flatMap((b) => [b.lower, b.upper])], hasBars.value);
      return niceTicks(lo, hi, Math.max(2, Math.floor(props.height / 45)));
    });
    const sx = (v: number) => {
      const { lo, hi } = xTicks.value;
      const pad = hasBars.value ? (width.value - m.l - m.r) / Math.max(props.x.length, 1) / 2 : 0;
      return m.l + pad + ((v - lo) / (hi - lo || 1)) * (width.value - m.l - m.r - 2 * pad);
    };
    const sy = (v: number) => {
      const { lo, hi } = yTicks.value;
      return props.height - m.b - ((v - lo) / (hi - lo || 1)) * (props.height - m.t - m.b);
    };
    const drawn = computed(() => {
      const order = props.series.map((s, i) => ({ s, i })).sort((a, b) => Number(!!a.s.emphasis) - Number(!!b.s.emphasis)
        || Number(a.i === nearSeries.value) - Number(b.i === nearSeries.value));
      const barW = Math.max(1, ((width.value - m.l - m.r) / Math.max(props.x.length, 1)) * 0.7);
      return order.map(({ s, i }) => {
        const color = i === nearSeries.value && many.value ? SERIES_COLORS[0] : colorOf(s, i);
        const marks = new Set(s.marks || []);
        return {
          color,
          dashed: !!s.dashed,
          bars: !!s.bars,
          path: s.bars ? '' : linePath(props.x, s.values, sx, sy),
          strokeWidth: many.value && !s.emphasis && i !== nearSeries.value ? 1 : 2,
          opacity: many.value && !s.emphasis && i !== nearSeries.value ? 0.35 : 1,
          barRects: s.bars ? s.values.map((v, k) => {
            if (v === null) return null;
            const y0 = sy(Math.max(yTicks.value.lo, 0));
            const y1 = sy(v);
            return { i: k, x: sx(props.x[k]) - barW / 2, y: Math.min(y0, y1), w: barW, h: Math.max(Math.abs(y0 - y1), v ? 1 : 0), flag: marks.has(k) };
          }).filter((b) => b !== null) as { i: number; x: number; y: number; w: number; h: number; flag: boolean }[] : [],
          markPoints: s.bars ? [] : (s.marks || []).filter((k) => s.values[k] !== null && s.values[k] !== undefined)
            .map((k) => ({ i: k, x: sx(props.x[k]), y: sy(s.values[k] as number) })),
        };
      });
    });

    const bandColor = (b: ChartBand) => b.color || SERIES_COLORS[0];
    const bandPaths = computed(() => props.bands.map((b) => ({
      d: areaPath(props.x, b.lower, b.upper, sx, sy), color: bandColor(b), opacity: b.opacity ?? 0.15,
    })));
    const tipBands = computed(() => {
      const h = hover.value;
      if (h === null) return [];
      return props.bands.map((b) => ({ name: b.name, color: bandColor(b), opacity: b.opacity ?? 0.15,
        text: b.lower[h] === null || b.upper[h] === null || b.lower[h] === undefined ? '–'
          : `${formatValue(b.lower[h])} – ${formatValue(b.upper[h])}` }));
    });

    function onMove(ev: MouseEvent) {
      const svg = (ev.currentTarget as SVGElement).ownerSVGElement as SVGSVGElement;
      const r = svg.getBoundingClientRect();
      const px = ev.clientX - r.left;
      const py = ev.clientY - r.top;
      const wr = wrap.value ? wrap.value.getBoundingClientRect() : r; // the tooltip is placed in the wrapper
      mouse.value = { x: ev.clientX - wr.left, y: ev.clientY - wr.top };
      const { lo, hi } = xTicks.value;
      const xv = lo + ((px - m.l) / (width.value - m.l - m.r)) * (hi - lo);
      hover.value = nearestIndex(props.x, xv);
      if (many.value && hover.value !== null && hover.value >= 0) {
        let best = -1;
        let dist = Infinity;
        props.series.forEach((s, i) => {
          const v = s.values[hover.value as number];
          if (v === null || v === undefined || s.emphasis) return;
          const d = Math.abs(sy(v) - py);
          if (d < dist) { dist = d; best = i; }
        });
        nearSeries.value = best;
      }
      if (hover.value !== null && hover.value < 0) hover.value = null;
    }

    const tipSeries = computed(() => {
      if (hover.value === null) return [];
      const h = hover.value;
      const all = props.series.map((s, i) => ({ s, i }));
      const shown = many.value ? all.filter(({ s, i }) => s.emphasis || i === nearSeries.value) : all;
      return shown.map(({ s, i }) => ({ name: s.name, value: s.values[h] ?? null, bars: !!s.bars,
        color: i === nearSeries.value && many.value ? SERIES_COLORS[0] : colorOf(s, i), flag: (s.marks || []).includes(h) }));
    });
    const hiddenCount = computed(() => (many.value ? props.series.length - tipSeries.value.length : 0));
    const tipStyle = computed(() => {
      const left = mouse.value.x + 14;
      const flip = left + 240 > width.value;
      return { left: flip ? `${Math.max(0, mouse.value.x - 254)}px` : `${left}px`, top: `${Math.max(0, mouse.value.y - 10)}px` };
    });
    const legend = computed(() => {
      if (many.value) {
        const out: { name: string; color: string; round: boolean; opacity?: number }[] = props.series.filter((s) => s.emphasis).map((s) => ({ name: s.name, color: '#191919', round: false }));
        out.push({ name: `${props.series.filter((s) => !s.emphasis).length} profiles`, color: MUTED_COLOR, round: false });
        return out;
      }
      const out: { name: string; color: string; round: boolean; opacity?: number }[] = props.series.length > 1 || props.bands.length
        ? props.series.map((s, i) => ({ name: s.name, color: colorOf(s, i), round: false })) : [];
      props.bands.forEach((b) => out.push({ name: b.name, color: bandColor(b), round: false, opacity: Math.min(1, (b.opacity ?? 0.15) * 2) }));
      if (props.series.some((s) => s.marks && s.marks.length)) out.push({ name: 'flagged', color: FLAG_COLOR, round: true });
      return out;
    });

    return { wrap, width, hover, nearSeries, m, xTicks, yTicks, sx, sy, drawn, onMove, tipSeries, hiddenCount, tipStyle, bandPaths, tipBands,
      legend, flagColor: FLAG_COLOR, fmt: formatTick, fmtValue: formatValue };
  },
});
</script>

<style scoped>
.qc-chart { position: relative; width: 100%; }
.qc-svg { display: block; font-size: 11px; }
.qc-grid line { stroke: #ececec; stroke-width: 1; }
.qc-axis text { fill: #666666; }
.qc-baseline { stroke: #b0b0b0; stroke-width: 1; }
.qc-crosshair { stroke: #666666; stroke-width: 1; stroke-dasharray: 3 3; }
.qc-legend { color: #666666; }
.qc-swatch { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; }
.qc-tooltip {
  position: absolute; pointer-events: none; background: #ffffff; color: #191919; border: 1px solid #d0d0d0;
  border-radius: 4px; padding: 4px 8px; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12); max-width: 240px; z-index: 2;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
</style>
