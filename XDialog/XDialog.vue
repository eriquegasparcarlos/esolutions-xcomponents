<script setup>
import {ref, computed, watchEffect, useSlots, nextTick, onBeforeUnmount, getCurrentInstance} from 'vue';
import {useQuasar} from 'quasar';
import XLoading from '../XLoading/XLoading.vue';

// Define las opciones del componente
import { ic } from '../icons/index.js'
defineOptions({
  name: 'XDialog',
  inheritAttrs: false,
});

// Instancia de Quasar y acceso a slots
const $q = useQuasar();
const slots = useSlots();

// Alturas fijas de las secciones (px)
const TITLE_HEIGHT = 60;
const CONTENT_HEADER_HEIGHT = 52;
const ACTIONS_HEIGHT = 60;

// Props del componente
const props = defineProps({
  modelValue: Boolean,
  title: {
    type: String,
    default: '',
  },
  width: {
    type: String,
    default: '600px',
  },
  position: {
    default: 'standard',
    validator: (value) => ['standard', 'top', 'bottom', 'right', 'left'].includes(value),
  },
  small: {
    type: Boolean,
    default: false,
  },
  isFullHeight: {
    type: Boolean,
    default: false,
  },
  alignActionButtons: {
    default: 'right',
  },
  showScrollArea: {
    type: Boolean,
    default: true,
  },
  showButtonClose: {
    type: Boolean,
    default: false,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  loadingIcon: {
    type: String,
    default: '',
  },
  contentFlush: {
    type: Boolean,
    default: false,
  },
  fullScreen: {
    type: Boolean,
    default: false,
  },
  autofocus: {
    type: [Boolean, String],
    default: true,
  },
  /**
   * Header sin border-bottom ni background (look "flush", estilo TailAdmin).
   * Por default true para todos los modales. Override con :flat-header="false"
   * si algun modal especifico necesita el header chrome clasico.
   */
  flatHeader: {
    type: Boolean,
    default: true,
  },
});

const emit = defineEmits(['update:modelValue', 'before-show', 'show', 'confirm', 'cancel', 'action-button-close']);

// Control interno del estado abierto/cerrado del diálogo
const isOpen = ref(false);
const dialogCardRef = ref(null);
const contentScrollRef = ref(null);
const isContentScrolled = ref(false);
const canScroll = ref(false);
let resizeObserver = null;

/** Listener de scroll del contenedor de contenido — actualiza estado scrolled. */
function onContentScroll(e) {
  isContentScrolled.value = (e.target?.scrollTop || 0) > 0;
}

/** Recalcula si el contenido excede el alto disponible (overflow = puede scrollear). */
function recalcCanScroll() {
  const el = contentScrollRef.value;
  if (!el) {
    canScroll.value = false;
    return;
  }
  canScroll.value = el.scrollHeight > el.clientHeight + 1; // tolerancia 1px
}

/** Se llama después de que el dialog renderiza para detectar overflow inicial. */
function setupScrollDetection() {
  nextTick(() => {
    recalcCanScroll();
    // ResizeObserver para detectar cambios de contenido (load async, expand, etc.)
    if (contentScrollRef.value && typeof ResizeObserver !== 'undefined') {
      resizeObserver?.disconnect();
      resizeObserver = new ResizeObserver(() => recalcCanScroll());
      resizeObserver.observe(contentScrollRef.value);
      // Tambien observar el contenido interno (no solo el contenedor)
      const inner = contentScrollRef.value.firstElementChild;
      if (inner) resizeObserver.observe(inner);
    }
    // Backup: window resize por si el observer no detecta cambios de viewport (vh units)
    window.addEventListener('resize', recalcCanScroll);
  });
}

function teardownScrollDetection() {
  resizeObserver?.disconnect();
  window.removeEventListener('resize', recalcCanScroll);
}

onBeforeUnmount(() => {
  teardownScrollDetection();
});

const isFullView = computed(() => props.isFullHeight || props.fullScreen);

// El diálogo llega al borde inferior de la pantalla cuando está maximizado,
// a pantalla completa, con is-full-height, o acoplado a un borde (position).
// En esos casos el footer de acciones debe respetar el safe-area (home indicator
// de iOS / barra de gestos Android). En un diálogo centrado no se aplica.
const reachesBottomEdge = computed(() => isFullView.value || !!props.position);
const actionsStyle = computed(() => reachesBottomEdge.value
  ? { minHeight: ACTIONS_HEIGHT + 'px', height: 'auto', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }
  : { height: ACTIONS_HEIGHT + 'px' });

// Calcula el ancho y clase del diálogo
const dialogWidth = computed(() => ($q.screen.xs ? '95vw' : props.width));
const dialogPosition = computed(() => props.position);
const classDialog = computed(() => isFullView.value ? 'x-dialog x-dialog-full-height' : 'x-dialog x-dialog-standard');

// Detección de slots
const hasActionButtonsSlot = computed(() => !!slots['action-buttons']);
const hasContentHeaderSlot = computed(() => !!slots['content-header']);
const hasHeaderExtraSlot = computed(() => !!slots['header-extra']);

// Con `header-extra` la cabecera crece con lo que traiga (subtítulo, chips, una fila de
// acciones que baja de línea): el alto fijo queda como mínimo. Sin él, la de siempre.
const titleStyle = computed(() => hasHeaderExtraSlot.value
  ? { minHeight: TITLE_HEIGHT + 'px' }
  : { height: TITLE_HEIGHT + 'px' });

/*
| A alto completo el contenido ocupa lo que dejan la cabecera y el pie (flex), en vez de
| restar alturas fijas: así la cabecera puede crecer con `header-extra` y el pie con el
| safe-area de iOS sin que el contenido se salga de la pantalla.
*/

// Sincroniza la visibilidad con modelValue
watchEffect(() => {
  isOpen.value = props.modelValue;
});

// Emitir evento antes de mostrar
const onBeforeShow = () => {
  emit('before-show');
};

const onShow = () => {
  emit('show')
  // Detectar si el contenido excede el alto y necesita scroll
  setupScrollDetection()
  // Con el dedo, el foco abre el teclado de la pantalla y tapa medio dialogo antes de poder leerlo: ahi solo se enfoca
  // si el dialogo pide un campo concreto.
  const usesTouch = window.matchMedia?.('(pointer: coarse)').matches
  if (props.autofocus && (!usesTouch || typeof props.autofocus === 'string')) {
    nextTick(() => {
      const root = dialogCardRef.value?.$el ?? dialogCardRef.value
      if (!root) return

      // Selector custom (si autofocus es string) o lista de candidatos focusables
      let candidates
      if (typeof props.autofocus === 'string' && props.autofocus.length > 0) {
        candidates = root.querySelectorAll(props.autofocus)
      } else {
        candidates = root.querySelectorAll(
          'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea'
        )
      }

      // Filtrar: skip readonly, disabled o no visibles. Toma el primero focusable.
      const el = Array.from(candidates).find(c =>
        !c.readOnly && !c.disabled && c.offsetParent !== null
      )

      if (el) {
        el.focus()
        // Solo .select() en inputs con texto editable
        if (typeof el.select === 'function' && el.type !== 'checkbox' && el.type !== 'radio') {
          el.select()
        }
      }
      // Si no encuentra ningun candidato focusable: no hace nada (silencioso).
    })
  }
};

// Emitir evento de cancelación y cerrar
const onClose = () => {
  // Reset por si se reabre el modal
  isContentScrolled.value = false;
  canScroll.value = false;
  teardownScrollDetection();
  emit('cancel');
  emit('update:modelValue', false);
};

/**
 * Botón X de la cabecera (`show-button-close`).
 *
 * Siempre emite `action-button-close` para que el consumidor pueda interceptar
 * el cierre (p. ej. confirmar cambios sin guardar). Si NADIE escucha ese evento,
 * el botón cerraba "en falso": se veía como un cierre pero no hacía nada. En ese
 * caso se cierra por defecto.
 *
 * Los consumidores que SÍ escuchan el evento no cambian de comportamiento —
 * siguen teniendo el control total del cierre.
 */
const instance = getCurrentInstance();
const onCloseButtonClick = () => {
  emit('action-button-close');
  const hasListener = !!instance?.vnode?.props?.onActionButtonClose;
  if (!hasListener) onClose();
};
</script>

<template>
  <q-dialog v-model="isOpen"
            @before-show="onBeforeShow"
            @show="onShow"
            @hide="onClose"
            persistent
            transition-show="scale"
            transition-hide="scale"
            :position="dialogPosition"
            :full-height="isFullHeight"
            :maximized="fullScreen"
            :class="classDialog">

    <q-card ref="dialogCardRef" class="q-pa-none x-dialog-card"
            :style="fullScreen
              ? { width: '100vw', maxWidth: '100vw', height: '100vh', maxHeight: '100vh' }
              : { width: dialogWidth, maxWidth: dialogWidth }">

      <!-- Título del diálogo -->
      <!-- q--avoid-card-border evita el override de Quasar (box-shadow: none) -->
      <div class="x-dialog-title q--avoid-card-border"
           :class="{
             'x-dialog-title--flat': flatHeader,
             'x-dialog-title--scrolled': flatHeader && isContentScrolled,
             'x-dialog-title--extended': hasHeaderExtraSlot,
           }"
           v-if="title"
           :style="titleStyle">
        <div class="x-dialog-title__text">{{ title }}</div>
        <q-btn v-if="showButtonClose"
               :icon="ic('close')"
               flat
               round
               dense
               size="md"
               class="x-dialog-button-close"
               @click="onCloseButtonClick" />
        <!-- Debajo del título y dentro de la cabecera: subtítulo, estado, acciones. -->
        <div v-if="hasHeaderExtraSlot" class="x-dialog-title__extra">
          <slot name="header-extra"/>
        </div>
      </div>

      <!-- Header adicional si se define el slot -->
      <!-- q--avoid-card-border: evita override de Quasar que borra border-top -->
      <div v-if="hasContentHeaderSlot"
           class="x-dialog-content-header q--avoid-card-border"
           :style="{ height: CONTENT_HEADER_HEIGHT + 'px' }">
          <slot name="content-header"/>
      </div>

      <!-- Contenido full-view flush: sin scroll-area (el contenido maneja su propio scroll) -->
      <div v-if="isFullView && contentFlush" class="x-dialog-body-fill" style="overflow: hidden;">
        <q-card-section class="x-dialog-section-full-height content-flush" style="height: 100%;">
          <slot name="content"/>
        </q-card-section>
      </div>

      <!-- Contenido full-view con scroll: ocupa lo que dejan la cabecera y el pie -->
      <div v-else-if="isFullView"
           ref="contentScrollRef"
           class="x-dialog-body-fill"
           @scroll="onContentScroll"
           style="overflow-y: auto;">
        <q-card-section class="q-pa-md">
          <slot name="content"/>
        </q-card-section>
      </div>

      <!-- Contenido fijo si no es scrollable -->
      <div ref="contentScrollRef"
           @scroll="onContentScroll"
           style="max-height:60vh; overflow-y:auto;"
           v-else>
        <q-card-section :class="{ 'q-pa-none': contentFlush }">
            <slot name="content"/>
        </q-card-section>
      </div>

      <!-- Botones de acción -->
      <div class="x-dialog-actions"
           :class="{'justify-end': alignActionButtons === 'right', 'justify-between': alignActionButtons === 'between'}"
           :style="actionsStyle"
           v-if="hasActionButtonsSlot">
        <slot name="action-buttons"/>
      </div>

      <!-- Componente de loading reutilizable -->
      <x-loading :loading="loading" :icon="loadingIcon"/>
    </q-card>
  </q-dialog>
</template>
