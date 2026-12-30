<script setup>
import { computed, ref, useSlots, watch, onMounted, onUnmounted, getCurrentInstance } from 'vue'
import { useQuasar } from 'quasar'
import XLoading from '../XLoading/XLoading.vue'
import XInput from '../XInput/XInput.vue'
import XMobileMenuAction from '../XTableServer/XMobileMenuAction.vue'
import MobileLinkTitle from '../Mobile/MobileLinkTitle.vue'
import { ic } from '../icons/index.js'
import { pickMobileFields } from '../XTableServer/mobileFields.js'

defineOptions({
  name: 'XTable',
  inheritAttrs: false,
})

const props = defineProps({
  /**
   * Ancho por debajo del cual la tabla se dibuja como TARJETAS en vez de filas.
   * Acepta un breakpoint de Quasar ('sm' | 'md' | 'lg' | 'xl') o un ancho en px.
   *
   * Por defecto 'md' (< 1024 px), el corte convencional entre tablet y
   * escritorio. Antes era 'lg' (< 1440) y dejaba en tarjetas a los portatiles
   * de 1366 y 1440, que son la mayoria. Ojo al calibrarlo: se mide la VENTANA,
   * no la tabla, asi que un drawer abierto le resta ancho real sin que este
   * numero se entere.
   *
   * `$q.platform.is.mobile` sigue forzando tarjetas al margen del ancho.
   */
  mobileBreakpoint: { type: [String, Number], default: 'md' },
  /** Filas a renderizar */
  rows: {
    type: Array,
    default: () => [],
  },
  /** Definicion de columnas (formato q-table: { name, label, field, align, sortable }) */
  columns: {
    type: Array,
    default: () => [],
  },
  /** Titulo opcional en el header del card */
  title: {
    type: String,
    default: '',
  },
  /** Loading overlay */
  loading: {
    type: Boolean,
    default: false,
  },
  /** Activa input de busqueda local */
  searchable: {
    type: Boolean,
    default: false,
  },
  /** Placeholder del input de busqueda */
  searchLabel: {
    type: String,
    default: 'Buscar',
  },
  /** Activa paginacion local */
  paginated: {
    type: Boolean,
    default: false,
  },
  /** Filas por pagina (cuando paginated=true) */
  rowsPerPage: {
    type: Number,
    default: 10,
  },
  /** Opciones de tamano de pagina */
  rowsPerPageOptions: {
    type: Array,
    default: () => [10, 25, 50, 100, 0],
  },
  /** Densidad compacta */
  dense: {
    type: Boolean,
    default: true,
  },
  /** Sin contenedor card (q-table plano) */
  flat: {
    type: Boolean,
    default: false,
  },
  /** Mensaje cuando no hay datos */
  noDataLabel: {
    type: String,
    default: 'No hay registros',
  },
  /** Subtitulo del empty-state */
  noDataSubtitle: {
    type: String,
    default: '',
  },
  /** Icono del empty-state */
  noDataIcon: {
    type: String,
    default: 'empty',
  },
  /** row-key para q-table (default 'id') */
  rowKey: {
    type: String,
    default: 'id',
  },
  /**
   * Configuracion de layout mobile (similar a XTableServer).
   * { leftWidth, primaryFields, titleField, subtitleField }
   * Si no se pasa, auto-generado desde las primeras columnas visibles.
   */
  mobileConfig: {
    type: Object,
    default: null,
  },
  /**
   * Sin separadores entre filas y sin border-bottom en celdas.
   * Util para tablas embedded compactas o mini-listas tipo "data display".
   */
  noBorder: {
    type: Boolean,
    default: false,
  },
  /**
   * Funcion que devuelve clases CSS para una fila (row, index) => string|object|array.
   * Util para marcar filas seleccionadas con bg-color, etc.
   * Ejemplo:
   *   :row-class="(row) => selectedId === row.id ? 'x-table-row--selected' : ''"
   */
  rowClass: {
    type: [Function, String],
    default: null,
  },
})

// Helper para resolver la clase de fila
function getRowClass(row, index) {
  if (typeof props.rowClass === 'function') return props.rowClass(row, index)
  return props.rowClass || ''
}

const emit = defineEmits(['row-click', 'update:search'])
const slots = useSlots()
const $q = useQuasar()
const instance = getCurrentInstance()

// Detecta si el padre tiene @row-click registrado (presente en vnode.props)
const hasRowClickListener = computed(() => !!instance?.vnode.props?.onRowClick)

// --- Mobile detection ---
const mobileMaxWidth = computed(() => {
  const bp = props.mobileBreakpoint
  if (typeof bp === 'number') return bp
  // Un nombre que no existe caeria en NaN y dejaria la tabla en modo
  // escritorio para siempre, sin aviso: mejor volver al default.
  return $q.screen.sizes[bp] ?? $q.screen.sizes.md
})

const isMobileView = computed(
  () => $q.platform.is.mobile || $q.screen.width < mobileMaxWidth.value
)

// --- First load tracking ---
// Evita el "flash" del empty-state mientras los datos vienen async. Solo
// renderizamos <q-table> cuando initialLoadDone === true.
//
// Casos cubiertos:
//   A) Datos sync (rows ya tiene items al mount)  -> true inmediato
//   B) Fetch async con loading explicito          -> true cuando loading
//                                                    pasa de true -> false
//   C) Patron UserPlan: el padre arranca con rows=[] y loading=false, pero
//      en el mismo tick llama getData() que pone loading=true.
//      -> grace period de 50ms; si en ese tiempo no se ve actividad
//         (fetch async no se inicio), asumimos tabla legitimamente vacia
//         y mostramos. Si SI se inicia un fetch (loading=true), el watch
//         cancela el timeout y esperamos a que termine.
const initialLoadDone = ref(props.rows.length > 0)
let initTimeoutId = null

onMounted(() => {
  if (initialLoadDone.value) return     // datos sync, listo
  if (props.loading) return              // loading explicito, esperar
  // Grace period: si en 50ms nadie inicia un fetch, asumimos vacio legitimo
  initTimeoutId = setTimeout(() => {
    initialLoadDone.value = true
    initTimeoutId = null
  }, 50)
})

watch(() => props.loading, (newVal, oldVal) => {
  if (newVal === true && initTimeoutId) {
    // Detectamos fetch async iniciado dentro del grace period: cancelar
    clearTimeout(initTimeoutId)
    initTimeoutId = null
  }
  if (oldVal === true && newVal === false) {
    initialLoadDone.value = true
  }
})

watch(() => props.rows, (newRows) => {
  if (Array.isArray(newRows) && newRows.length > 0) {
    if (initTimeoutId) {
      clearTimeout(initTimeoutId)
      initTimeoutId = null
    }
    initialLoadDone.value = true
  }
})

onUnmounted(() => {
  if (initTimeoutId) clearTimeout(initTimeoutId)
})

// --- Busqueda local ---
const search = ref('')

// --- Pagination ---
const pagination = ref({
  rowsPerPage: props.paginated ? props.rowsPerPage : 0,
})

// --- Filas filtradas por search ---
const filteredRows = computed(() => {
  if (!props.searchable || !search.value) return props.rows
  const q = String(search.value).toLowerCase()
  return props.rows.filter(row =>
    props.columns.some(col => {
      const val = row[col.field || col.name]
      return val != null && String(val).toLowerCase().includes(q)
    })
  )
})

// --- Mobile config (con fallback auto) ---
const mobileConfigResolved = computed(() => {
  if (props.mobileConfig) return props.mobileConfig
  // Sin configuracion, las mismas reglas que XTableServer; lo que no entra va debajo con su etiqueta: esta tabla no
  // siempre tiene un menu donde mostrarlo.
  const picked = pickMobileFields(props.columns.filter((c) => c.name !== 'actions'))
  const toField = (position) => (name) => {
    const col = props.columns.find((c) => c.name === name)
    return { name, field: col.field || name, label: col.label, position, align: position }
  }
  const left = picked.left.map(toField('left'))
  return {
    leftWidth: picked.right.length ? '60%' : '100%',
    highlightTitle: true,
    primaryFields: [...left, ...picked.right.map(toField('right'))],
    restFields: picked.rest.map(toField('left')),
    titleField: left[0]?.field || null,
    subtitleField: left[1]?.field || null,
  }
})
const mobileRestFields = computed(() => mobileConfigResolved.value.restFields || [])

const mobileLeftFields = computed(
  () => mobileConfigResolved.value.primaryFields?.filter(f => f.position === 'left') || []
)
const mobileRightFields = computed(
  () => mobileConfigResolved.value.primaryFields?.filter(f => f.position === 'right') || []
)
const mobileLeftWidth = computed(() => mobileConfigResolved.value.leftWidth || '60%')

function getMobileFieldValue(row, field) {
  return (typeof field.field === 'function' ? field.field(row) : row?.[field.field]) ?? ''
}
function getDisplayText(row, fieldName) {
  if (!row || !fieldName) return ''
  return (typeof fieldName === 'function' ? fieldName(row) : row[fieldName]) ?? ''
}

// --- Mobile bottom sheet ---
const showMobileActions = ref(false)
const selectedRow = ref(null)

function openMobileActions(row) {
  selectedRow.value = row
  showMobileActions.value = true
}
function closeMobileActions() {
  showMobileActions.value = false
}

/**
 * Click en una fila mobile: si hay slot mobile-actions abre bottom sheet;
 * si NO hay, emite row-click directo (sin menu intermedio).
 */
function onMobileRowClick(evt, row, idx) {
  if (hasMobileActionsSlot.value) {
    openMobileActions(row)
  } else {
    emit('row-click', { row, idx, evt })
  }
}

// --- Slots ---
const hasHeaderSlot = computed(() => !!slots.header || !!slots['header-buttons'] || !!props.title || props.searchable)
const hasMobileActionsSlot = computed(() => !!slots['mobile-actions'])
// Sin menu de celular, los botones de la columna de acciones van en la fila: antes ahi no habia como editar ni eliminar.
const hasInlineActions = computed(() => !hasMobileActionsSlot.value && !!slots['body-cell-actions'])

/**
 * La fila mobile es interactiva si hay slot de acciones O hay listener @row-click.
 * Si no, las filas son read-only (no cursor, sin click handler).
 */
const isRowInteractive = computed(() => hasMobileActionsSlot.value || hasRowClickListener.value)

// --- Helpers ---
function clearSearch() {
  search.value = ''
  emit('update:search', '')
}
function onSearchUpdate(val) {
  search.value = val
  emit('update:search', val)
}

defineExpose({ clearSearch, closeMobileActions })
</script>

<template>
  <q-card class="x-table" :class="{ 'x-table--no-border': noBorder }" :flat="flat">
    <!-- Header opcional (title + search + buttons) -->
    <q-card-section v-if="hasHeaderSlot" class="x-table__header q-py-sm">
      <div class="x-table__header-content">
        <div v-if="title" class="x-table__title">{{ title }}</div>
        <slot name="header" />
      </div>
      <div class="x-table__header-actions">
        <x-input
          v-if="searchable"
          :model-value="search"
          :label="searchLabel"
          debounce="300"
          dense
          class="x-table__search"
          @update:model-value="onSearchUpdate"
        />
        <slot name="header-buttons" />
      </div>
    </q-card-section>

    <q-table
      v-if="initialLoadDone"
      v-bind="$attrs"
      :rows="filteredRows"
      :columns="columns"
      :row-key="rowKey"
      :dense="dense"
      :flat="true"
      :loading="loading"
      :separator="noBorder ? 'none' : 'horizontal'"
      v-model:pagination="pagination"
      :rows-per-page-options="paginated ? rowsPerPageOptions : []"
      :hide-pagination="!paginated || filteredRows.length === 0"
      :hide-header="isMobileView"
      @row-click="(evt, row, idx) => emit('row-click', { row, idx, evt })"
    >
      <!-- DESKTOP: render de fila completa para poder aplicar rowClass al <q-tr>.
           Despacha body-cell-{name} dinamicamente para cada columna. -->
      <template v-if="!isMobileView" v-slot:body="props">
        <q-tr :props="props" :class="getRowClass(props.row, props.rowIndex)">
          <q-td v-for="col in props.cols" :key="col.name" :props="props">
            <slot
              :name="`body-cell-${col.name}`"
              v-bind="props"
              :row="props.row"
              :value="props.row[col.field || col.name]"
              :col="col"
            >
              {{ props.row[col.field || col.name] }}
            </slot>
          </q-td>
        </q-tr>
      </template>

      <!-- MOBILE: render custom de fila como card 2-cols + kebab (si hay actions) -->
      <template v-if="isMobileView" v-slot:body="props">
        <q-tr
          :class="[
            getRowClass(props.row, props.rowIndex),
            isRowInteractive ? 'cursor-pointer' : ''
          ]"
          :props="props"
          @click="isRowInteractive ? onMobileRowClick($event, props.row, props.rowIndex) : null"
        >
          <q-td colspan="100%" class="q-py-sm">
            <div class="x-table-mobile-row__content" :class="{ 'x-table-mobile-row__content--title': mobileConfigResolved.highlightTitle }">
              <!-- Columna izquierda -->
              <div class="x-table-mobile-row__left" :style="{ flexBasis: mobileLeftWidth }">
                <template v-for="(field, idx) in mobileLeftFields" :key="idx">
                  <div class="ellipsis" :class="`text-${field.align || 'left'}`">
                    <slot
                      :name="`body-cell-${field.name || field.field}`"
                      :row="props.row"
                      :value="getMobileFieldValue(props.row, field)"
                      :col="{ name: field.name || field.field, field: field.field, label: field.label }"
                    >
                      {{ getMobileFieldValue(props.row, field) }}
                    </slot>
                  </div>
                </template>
              </div>
              <!-- Columna derecha -->
              <div class="x-table-mobile-row__right">
                <template v-for="(field, idx) in mobileRightFields" :key="idx">
                  <div class="ellipsis" :class="`text-${field.align || 'right'}`">
                    <slot
                      :name="`body-cell-${field.name || field.field}`"
                      :row="props.row"
                      :value="getMobileFieldValue(props.row, field)"
                      :col="{ name: field.name || field.field, field: field.field, label: field.label }"
                    >
                      {{ getMobileFieldValue(props.row, field) }}
                    </slot>
                  </div>
                </template>
              </div>
              <!-- Icono action: kebab si hay menu, chevron si solo click -->
              <div v-if="hasMobileActionsSlot" class="x-table-mobile-row__action">
                <q-icon size="1.25em" :name="ic('menu')" color="grey-7" />
              </div>
              <div v-else-if="hasInlineActions" class="x-table-mobile-row__buttons" @click.stop>
                <slot name="body-cell-actions" v-bind="props" :row="props.row" :value="props.row.actions" :col="{ name: 'actions' }" />
              </div>
            </div>
            <!-- Las columnas que no entraron arriba -->
            <div v-if="mobileRestFields.length" class="x-table-mobile-row__more">
              <div v-for="field in mobileRestFields" :key="field.name">
                <span class="x-table-mobile-label">{{ field.label }}</span>
                <slot
                  :name="`body-cell-${field.name}`"
                  :row="props.row"
                  :value="getMobileFieldValue(props.row, field)"
                  :col="{ name: field.name, field: field.field, label: field.label }"
                >
                  {{ getMobileFieldValue(props.row, field) }}
                </slot>
              </div>
            </div>
          </q-td>
        </q-tr>
      </template>

      <!-- Empty state -->
      <template v-slot:no-data>
        <div class="x-table-empty-state">
          <slot name="no-data">
            <q-icon :name="ic(noDataIcon)" size="48px" class="x-table-empty-state__icon" />
            <div class="x-table-empty-state__title">{{ noDataLabel }}</div>
            <div v-if="noDataSubtitle" class="x-table-empty-state__subtitle">{{ noDataSubtitle }}</div>
          </slot>
        </div>
      </template>
    </q-table>

    <!-- Mobile bottom sheet con acciones (slot mobile-actions del padre) -->
    <x-mobile-menu-action v-if="isMobileView && hasMobileActionsSlot" v-model="showMobileActions">
      <mobile-link-title
        :text-left="getDisplayText(selectedRow, mobileConfigResolved.titleField)"
        :text-right="getDisplayText(selectedRow, mobileConfigResolved.subtitleField)"
      />
      <slot name="mobile-actions" :row="selectedRow" :close="closeMobileActions" />
    </x-mobile-menu-action>

    <!-- Loading overlay -->
    <x-loading :loading="loading" />
  </q-card>
</template>
