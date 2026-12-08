<script setup>
// Dialogo de exportacao em PDF: o usuario marca o que entra no arquivo.
// Uma opcao pode ter ajustes proprios (ex.: grupos do grafico de pizza) no slot
// `extra-<key>`, que so aparece quando a opcao esta marcada. O slot `notice`
// fica abaixo da lista (avisos, ex.: LGPD).
import { computed } from "vue";
import BaseModal from "./BaseModal.vue";
import BaseButton from "./BaseButton.vue";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: "Exportar PDF" },
  subtitle: { type: String, default: "" },
  options: { type: Array, required: true }, // [{ key, label, description }]
  selected: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  confirmLabel: { type: String, default: "Exportar PDF" },
});

const emit = defineEmits(["update:modelValue", "update:selected", "confirm"]);

const selectedSet = computed(() => new Set(props.selected));
const allSelected = computed(() => props.options.every((o) => selectedSet.value.has(o.key)));

// Mantem a ordem das opcoes (e a do relatorio), nao a ordem dos cliques.
function emitSelection(keys) {
  emit(
    "update:selected",
    props.options.map((o) => o.key).filter((k) => keys.includes(k)),
  );
}

function toggle(key) {
  emitSelection(selectedSet.value.has(key) ? props.selected.filter((k) => k !== key) : [...props.selected, key]);
}

function close() {
  if (!props.loading) emit("update:modelValue", false);
}
</script>

<template>
  <BaseModal :model-value="modelValue" :title="title" :subtitle="subtitle" @update:model-value="close">
    <div class="export">
      <div class="export__toolbar">
        <span class="export__count">{{ selected.length }} de {{ options.length }} selecionado(s)</span>
        <div class="export__toolbar-actions">
          <button type="button" class="export__link" :disabled="allSelected || loading" @click="emitSelection(options.map((o) => o.key))">
            Selecionar tudo
          </button>
          <button type="button" class="export__link" :disabled="!selected.length || loading" @click="emitSelection([])">
            Limpar
          </button>
        </div>
      </div>

      <ul class="export__list">
        <li
          v-for="opt in options"
          :key="opt.key"
          class="export__item"
          :class="{ 'export__item--on': selectedSet.has(opt.key) }"
        >
          <label class="export__option">
            <input
              type="checkbox"
              class="export__check"
              :checked="selectedSet.has(opt.key)"
              :disabled="loading"
              @change="toggle(opt.key)"
            />
            <span class="export__text">
              <strong>{{ opt.label }}</strong>
              <small v-if="opt.description">{{ opt.description }}</small>
            </span>
          </label>
          <div v-if="selectedSet.has(opt.key) && $slots[`extra-${opt.key}`]" class="export__extra">
            <slot :name="`extra-${opt.key}`" />
          </div>
        </li>
      </ul>

      <slot name="notice" />
    </div>

    <template #footer>
      <div class="export__footer">
        <small v-if="!selected.length" class="export__hint">Marque ao menos um item.</small>
        <BaseButton variant="ghost" :disabled="loading" @click="close">Cancelar</BaseButton>
        <BaseButton :loading="loading" :disabled="!selected.length" @click="emit('confirm')">
          {{ confirmLabel }}
        </BaseButton>
      </div>
    </template>
  </BaseModal>
</template>

<style scoped>
.export {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.export__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.export__count {
  font-size: 0.82rem;
  color: var(--c-text-soft);
}
.export__toolbar-actions {
  display: flex;
  gap: 4px;
}
.export__link {
  border: none;
  background: transparent;
  color: var(--c-primary);
  font-weight: 600;
  font-size: 0.82rem;
  padding: 4px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.export__link:hover:not(:disabled) {
  background: var(--c-primary-soft);
}
.export__link:disabled {
  color: var(--c-text-muted);
  cursor: default;
}
.export__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.export__item {
  border: 1px solid var(--c-border);
  border-radius: 12px;
  background: var(--c-surface);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.export__item--on {
  border-color: var(--c-primary);
  background: var(--c-primary-soft);
}
.export__option {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 11px 14px;
  cursor: pointer;
}
.export__check {
  width: 17px;
  height: 17px;
  margin-top: 1px;
  flex-shrink: 0;
  accent-color: var(--c-primary);
  cursor: pointer;
}
.export__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.export__text strong {
  font-size: 0.9rem;
}
.export__text small {
  font-size: 0.78rem;
  color: var(--c-text-soft);
  line-height: 1.4;
}
.export__extra {
  padding: 0 14px 12px 43px;
}
.export__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}
.export__hint {
  margin-right: auto;
  font-size: 0.8rem;
  color: var(--c-text-muted);
}
</style>
