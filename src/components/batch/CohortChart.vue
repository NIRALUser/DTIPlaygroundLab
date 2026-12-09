<template>
  <div class="cohort-chart" ref="wrap">
    <div v-if="title" class="text-subtitle2 ellipsis" :title="title">{{ title }}</div>
    <svg :width="width" :height="height" class="cohort-svg" role="img" :aria-label="title || cohort.label">
      <g class="cohort-grid">
        <line v-for="t in ticks.ticks" :key="'g' + t" :x1="sx(t)" :x2="sx(t)" :y1="m.t" :y2="height - m.b" />
      </g>
      <g class="cohort-axis">
        <text v-for="t in ticks.ticks" :key="'t' + t" :x="sx(t)" :y="height - m.b + 14" text-anchor="middle">{{ fmt(t) }}</text>
        <line :x1="m.l" :x2="width - m.r" :y1="height - m.b" :y2="height - m.b" class="cohort-baseline" />
      </g>
      <!-- box: quartiles, median, whiskers to the most extreme values within 1.5 IQR -->
      <g v-if="box" class="cohort-box">
        <line :x1="sx(box.lo)" :x2="sx(box.q1)" :y1="cy" :y2="cy" />
        <line :x1="sx(box.q3)" :x2="sx(box.hi)" :y1="cy" :y2="cy" />
        <line :x1="sx(box.lo)" :x2="sx(box.lo)" :y1="cy - boxH / 4" :y2="cy + boxH / 4" />
        <line :x1="sx(box.hi)" :x2="sx(box.hi)" :y1="cy - boxH / 4" :y2="cy + boxH / 4" />
        <rect :x="sx(box.q1)" :y="cy - boxH / 2" :width="Math.max(1, sx(box.q3) - sx(box.q1))" :height="boxH" rx="2" />
        <line :x1="sx(box.median)" :x2="sx(box.median)" :y1="cy - boxH / 2" :y2="cy + boxH / 2" class="cohort-median" />
      </g>
      <!-- outlier limits (median -/+ 3 scaled MADs) -->
      <g class="cohort-limit">
        <template v-for="l in limits" :key="'l' + l">
          <line :x1="sx(l)" :x2="sx(l)" :y1="m.t" :y2="height - m.b" />
        </template>
      </g>
      <g>
        <circle v-for="p in dots" :key="p.row" :cx="p.x" :cy="p.y" :r="r" :fill="p.outlier ? flagColor : pointColor"
                :fill-opacity="p.outlier ? 1 : 0.7" :stroke="p.row === hoverRow ? '#191919' : '#ffffff'"
                :stroke-width="p.row === hoverRow ? 1.5 : 1" class="cohort-dot"
                @mouseenter="onEnter(p, $event)" @mousemove="onEnter(p, $event)" @mouseleave="hoverRow = null"
                @click="$emit('select', p)" />
      </g>
    </svg>
    <div v-if="hovered" class="cohort-tooltip text-caption" :style="tipStyle">
      <div class="text-weight-bold">{{ hovered.id }}</div>
      <div>{{ cohort.label }}: <b>{{ fmtValue(hovered.value) }}</b>
        <span v-if="hovered.outlier" class="text-negative"> (unusual)</span></div>
      <div class="text-grey-7">click: dataset details</div>
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, onBeforeUnmount, onMounted, PropType, ref } from 'vue';
import { Cohort, CohortPoint } from 'src/batch/cohort';
import { FLAG_COLOR, SERIES_COLORS, extent, formatTick, niceTicks, swarmOffsets } from 'src/qc/chart';
import { formatValue } from 'src/qc/parsers';

// Strip plot of one value across the datasets of a batch: a dot per dataset (spread so that they don't overlap), a
// box of the quartiles, the outlier limits and the unusual datasets in red. Emits 'select' with the clicked point.
export default defineComponent({
  name: 'CohortChart',
  props: {
    cohort: { type: Object as PropType<Cohort>, required: true },
    title: { type: String, default: '' },
    height: { type: Number, default: 160 },
    compact: { type: Boolean, default: false },
  },
  emits: ['select'],
  setup(props) {
    const wrap = ref<HTMLElement | null>(null);
    const width = ref(400);
    const hoverRow = ref<number | null>(null);
    const mouse = ref({ x: 0, y: 0 });
    const m = { l: 16, r: 16, t: 6, b: 22 };
    let observer: ResizeObserver | null = null;
    onMounted(() => {
      if (!wrap.value) return;
      width.value = Math.max(160, wrap.value.clientWidth || 400);
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => { if (wrap.value) width.value = Math.max(160, wrap.value.clientWidth); });
        observer.observe(wrap.value);
      }
    });
    onBeforeUnmount(() => observer?.disconnect());

    const r = computed(() => (props.compact ? 3 : 4.5));
    const ticks = computed(() => {
      const [lo, hi] = extent([props.cohort.points.map((p) => p.value)]);
      return niceTicks(lo, hi, Math.max(2, Math.floor(width.value / (props.compact ? 70 : 90))));
    });
    const sx = (v: number) => {
      const { lo, hi } = ticks.value;
      return m.l + ((v - lo) / (hi - lo || 1)) * (width.value - m.l - m.r);
    };
    const cy = computed(() => (m.t + props.height - m.b) / 2);
    const boxH = computed(() => Math.min(40, (props.height - m.t - m.b) * 0.35));
    const box = computed(() => {
      const s = props.cohort.stats;
      if (!s || s.n < 3) return null;
      const iqr = s.q3 - s.q1;
      const vals = props.cohort.points.map((p) => p.value).sort((a, b) => a - b);
      const inside = vals.filter((v) => v >= s.q1 - 1.5 * iqr && v <= s.q3 + 1.5 * iqr);
      return { q1: s.q1, q3: s.q3, median: s.median, lo: inside[0] ?? s.min, hi: inside[inside.length - 1] ?? s.max };
    });
    const limits = computed(() => {
      const s = props.cohort.stats;
      const { lo, hi } = ticks.value;
      return [s?.lower, s?.upper].filter((v): v is number => v !== null && v !== undefined && v >= lo && v <= hi);
    });
    const dots = computed(() => {
      const pts = props.cohort.points;
      const xs = pts.map((p) => sx(p.value));
      const half = (props.height - m.t - m.b) / 2 - r.value - 1;
      const off = swarmOffsets(xs, r.value + 0.5, half);
      return pts.map((p, i) => ({ ...p, x: xs[i], y: cy.value + off[i] }));
    });
    const hovered = computed(() => props.cohort.points.find((p) => p.row === hoverRow.value) ?? null);
    function onEnter(p: CohortPoint, ev: MouseEvent) {
      hoverRow.value = p.row;
      const wr = wrap.value ? wrap.value.getBoundingClientRect() : { left: 0, top: 0 };
      mouse.value = { x: ev.clientX - wr.left, y: ev.clientY - wr.top };
    }
    const tipStyle = computed(() => {
      const left = mouse.value.x + 12;
      const flip = left + 240 > width.value;
      return { left: flip ? `${Math.max(0, mouse.value.x - 252)}px` : `${left}px`, top: `${Math.max(0, mouse.value.y - 44)}px` };
    });

    return { wrap, width, m, r, ticks, sx, cy, boxH, box, limits, dots, hoverRow, hovered, onEnter, tipStyle,
      flagColor: FLAG_COLOR, pointColor: SERIES_COLORS[0], fmt: formatTick, fmtValue: formatValue };
  },
});
</script>

<style scoped>
.cohort-chart { position: relative; width: 100%; }
.cohort-svg { display: block; font-size: 11px; }
.cohort-grid line { stroke: #ececec; stroke-width: 1; }
.cohort-axis text { fill: #666666; }
.cohort-baseline { stroke: #b0b0b0; stroke-width: 1; }
.cohort-box line { stroke: #8c8c8c; stroke-width: 1; }
.cohort-box rect { fill: #f0f0f0; stroke: #8c8c8c; stroke-width: 1; }
.cohort-box .cohort-median { stroke: #191919; stroke-width: 2; }
.cohort-limit line { stroke: #dc3c3d; stroke-width: 1; stroke-dasharray: 4 3; }
.cohort-dot { cursor: pointer; }
.cohort-tooltip {
  position: absolute; pointer-events: none; background: #ffffff; color: #191919; border: 1px solid #d0d0d0;
  border-radius: 4px; padding: 4px 8px; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12); max-width: 240px; z-index: 2;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
</style>
