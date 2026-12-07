<script setup>
import { ref, onMounted, onBeforeUnmount, watch, nextTick } from "vue";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { groupMeta, GROUP_ORDER } from "@/constants/bpa.js";

// Pontos: [{ id, producerName, producerId, group, totalScore, inPAE, lat, lng }]
const props = defineProps({
  points: { type: Array, default: () => [] },
});

const mapEl = ref(null);
let map = null;
let markersLayer = null;

// Escapa texto para uso seguro no HTML do popup.
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderMarkers() {
  if (!map) return;
  if (markersLayer) {
    markersLayer.remove();
    markersLayer = null;
  }
  markersLayer = L.layerGroup().addTo(map);

  const bounds = [];
  for (const p of props.points) {
    if (typeof p.lat !== "number" || typeof p.lng !== "number") continue;
    const color = groupMeta(p.group).color;
    const marker = L.circleMarker([p.lat, p.lng], {
      radius: 7,
      color: "#ffffff",
      weight: 1.5,
      fillColor: color,
      fillOpacity: 0.9,
    });

    const score = p.totalScore != null ? Number(p.totalScore).toFixed(1) : "—";
    const pae = p.inPAE ? ' · <span style="color:#ef4444;font-weight:600">PAE</span>' : "";
    marker.bindPopup(
      `<strong>${escapeHtml(p.producerName || "Produtor sem nome")}</strong><br>` +
        `${escapeHtml(groupMeta(p.group).label)} · ${score} pts${pae}`
    );
    marker.addTo(markersLayer);
    bounds.push([p.lat, p.lng]);
  }

  if (bounds.length === 1) {
    map.setView(bounds[0], 12);
  } else if (bounds.length > 1) {
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
  }
}

onMounted(async () => {
  await nextTick();
  map = L.map(mapEl.value, { scrollWheelZoom: false }).setView([-14.5, -55], 4); // centro aproximado do Brasil
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(map);
  // Corrige o tamanho quando o card ja esta visivel.
  setTimeout(() => map && map.invalidateSize(), 200);
  renderMarkers();
});

watch(() => props.points, renderMarkers, { deep: true });

onBeforeUnmount(() => {
  if (map) {
    map.remove();
    map = null;
  }
});
</script>

<template>
  <div class="pmap">
    <div ref="mapEl" class="pmap__canvas"></div>
    <ul class="pmap__legend">
      <li v-for="g in GROUP_ORDER" :key="g">
        <span class="pmap__dot" :style="{ background: groupMeta(g).color }"></span>
        {{ groupMeta(g).short }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.pmap {
  position: relative;
}
.pmap__canvas {
  height: 380px;
  width: 100%;
  border-radius: 12px;
  overflow: hidden;
  z-index: 0;
}
.pmap__legend {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 500;
  list-style: none;
  margin: 0;
  padding: 8px 12px;
  display: flex;
  gap: 14px;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 10px;
  box-shadow: var(--shadow-sm);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--c-text-soft);
}
.pmap__legend li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.pmap__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid #fff;
}
</style>
