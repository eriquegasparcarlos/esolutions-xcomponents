<script setup>
import { ref, computed, onMounted, getCurrentInstance } from 'vue'
import { useMeta, useQuasar } from 'quasar'
import XSelect from '../XSelect/XSelect.vue'
import XInput from '../XInput/XInput.vue'
import XTreeSelect from '../XTreeSelect/XTreeSelect.vue'
import XDialogActive from '../XDialogAction/XDialogAction.vue'
import XDialogDelete from '../XDialogAction/XDialogAction.vue'
import XPeriodFilterInline from '../XPeriodFilter/XPeriodFilterInline.vue'
import XCellColumnRenderer from './XCellColumnRenderer.vue'
import XCellRenderer from './XCellRenderer.vue'
import XMobileMenuAction from './XMobileMenuAction.vue'
import MobileLinkTitle from '../Mobile/MobileLinkTitle.vue'
import XDropdownMenu from '../XDropdownMenu/XDropdownMenu.vue'
import XDropdownItem from '../XDropdownMenu/XDropdownItem.vue'
import XDropdownDivider from '../XDropdownMenu/XDropdownDivider.vue'
import XDialog from '../XDialog/XDialog.vue'
import XDnd from '../XDnd/XDnd.vue'
import XButton from '../XButton/XButton.vue'
import XLoading from '../XLoading/XLoading.vue'
import { useDataStore } from 'stores/data.js'
import { ic } from '../icons/index.js'
import { cellKind, cellText, isBlankCell, pickMobileFields } from './mobileFields.js'

const dataStore = useDataStore()

const props = defineProps({
  resource: { type: String, required: true },
  /**
   * Oculta titulo, botones del header y filtros cuando la tabla esta vacia "de
   * origen" (sin registros y sin filtros activos): el empty-state queda como unico
   * foco, con el boton "nuevo" en el centro.
   *
   * Apagado por defecto desde v2.33.0. Con el header oculto se perdian las acciones
   * que no son "nuevo" (importar, opciones, un menu de grupo) justo cuando la tabla
   * esta vacia y mas se necesitan, y la pantalla se veia distinta de la que el
   * usuario conoce. Ahora la tabla vacia conserva su header y dice "No hay
   * registros" en el cuerpo. Quien quiera el comportamiento anterior lo pide con
   * `hide-header-when-empty`.
   */
  hideHeaderWhenEmpty: { type: Boolean, default: false },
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
  /**
   * Agrega una columna de chevron al inicio: cada fila se abre y muestra debajo
   * lo que el consumidor ponga en el slot `expanded-row`, que recibe `{ row }`.
   *
   * Es opt-in y no cambia nada de la tabla que no lo pide. Se combina con los
   * checkboxes de seleccion masiva: si el backend declara `bulkActions`, la fila
   * lleva checkbox y chevron, en ese orden.
   *
   * Solo en escritorio. En la vista de tarjetas la fila ya es tocable y abre su
   * menu de acciones, asi que un segundo gesto sobre el mismo elemento competiria
   * con el primero; el consumidor resuelve ahi con una accion del menu.
   *
   * El detalle vive en el consumidor, no aca: este componente no sabe que hay
   * adentro ni lo pide al servidor. La tabla solo decide quien esta abierto.
   */
  expandable: { type: Boolean, default: false },
})

const instancia = getCurrentInstance()
const { proxy } = instancia
const $q = useQuasar()
const emit = defineEmits(['actions', 'ready', 'selection-change', 'bulk-action', 'loaded', 'export-file'])

// --- Bulk actions config (viene del backend en initTableBase) ---
const bulkActions = ref([])

/**
 * Selectable se DERIVA automaticamente de bulkActions: si el backend declara
 * acciones en masa, los checkboxes aparecen; si no, no. El consumidor no
 * decide — el backend es el source of truth.
 */
const isSelectable = computed(() => bulkActions.value.length > 0)

// Estado del dialogo de confirmacion bulk
const showBulkConfirm = ref(false)
const pendingBulkAction = ref(null)  // { action, label, confirm, confirmLabel, confirmTitle, color }
const bulkConfirmMessage = computed(() => {
  if (!pendingBulkAction.value?.confirm) return ''
  // Reemplaza {count} por la cantidad de seleccionados
  return pendingBulkAction.value.confirm.replace(/\{count\}/g, selectedRows.value.length)
})
const bulkConfirmTitle = computed(() =>
  pendingBulkAction.value?.confirmTitle || 'Confirmar accion'
)
const bulkConfirmLabel = computed(() =>
  pendingBulkAction.value?.confirmLabel || 'Confirmar'
)
const bulkConfirmColor = computed(() =>
  pendingBulkAction.value?.color === 'negative' ? 'negative' : 'primary'
)

/** Triggered cuando el user hace click en un item del dropdown de bulk actions */
function triggerBulkAction(bulkAction) {
  if (bulkAction.confirm) {
    // Abrir dialogo de confirmacion (XDialog interno)
    pendingBulkAction.value = bulkAction
    showBulkConfirm.value = true
  } else {
    // Sin confirmacion: emitir directo
    executeBulkAction(bulkAction)
  }
}

function confirmBulkAction() {
  if (pendingBulkAction.value) {
    executeBulkAction(pendingBulkAction.value)
  }
  showBulkConfirm.value = false
}

function executeBulkAction(bulkAction) {
  emit('bulk-action', {
    action: bulkAction.action,
    ids: [...selectedRows.value],
  })
  pendingBulkAction.value = null
}

// --- Bulk selection state ---
const selectedRows = ref([])

const selectedCount = computed(() => selectedRows.value.length)

/*
| --- Filas expandidas (prop `expandable`) ---
|
| Los ids abiertos, no la fila entera: `rows` se reemplaza en cada pagina y en cada
| filtro, asi que guardar el objeto dejaria colgado el de la pagina anterior.
|
| Varias a la vez. Un acordeon de una sola seria mas prolijo de mirar, pero el caso
| de uso es comparar dos filas, y cerrar la primera al abrir la segunda obliga a
| ir y venir.
*/
const expandedRows = ref([])

const isExpanded = (id) => expandedRows.value.includes(id)

const toggleExpand = (id) => {
  const i = expandedRows.value.indexOf(id)
  if (i === -1) expandedRows.value.push(id)
  else expandedRows.value.splice(i, 1)
}

const collapseAll = () => {
  expandedRows.value = []
}

/**
 * Cuantas columnas ocupa la fila del detalle.
 *
 * Las de datos mas las dos que agrega el componente, cada una si corresponde. Con
 * un numero fijo el detalle queda corto o se pasa, y la fila se dibuja torcida.
 */
const expandedColspan = (cols) => cols.length + (props.expandable ? 1 : 0) + (isSelectable.value ? 1 : 0)

const allVisibleSelected = computed(() => {
  if (rows.value.length === 0) return false
  return rows.value.every(row => selectedRows.value.includes(row.id))
})

const someVisibleSelected = computed(() => {
  if (rows.value.length === 0) return false
  return rows.value.some(row => selectedRows.value.includes(row.id))
    && !allVisibleSelected.value
})

function toggleAllVisible() {
  if (allVisibleSelected.value) {
    // Deseleccionar todos los visibles
    const visibleIds = rows.value.map(r => r.id)
    selectedRows.value = selectedRows.value.filter(id => !visibleIds.includes(id))
  } else {
    // Seleccionar todos los visibles (suma a lo ya seleccionado de otras paginas)
    const visibleIds = rows.value.map(r => r.id)
    const merged = [...new Set([...selectedRows.value, ...visibleIds])]
    selectedRows.value = merged
  }
  emit('selection-change', [...selectedRows.value])
}

function toggleRow(rowId) {
  const idx = selectedRows.value.indexOf(rowId)
  if (idx === -1) {
    selectedRows.value.push(rowId)
  } else {
    selectedRows.value.splice(idx, 1)
  }
  emit('selection-change', [...selectedRows.value])
}

function clearSelection() {
  selectedRows.value = []
  emit('selection-change', [])
}

const refDialogDeleteForm = ref()
const refDialogActiveForm = ref()

// ── Exportación con selección de columnas ─────────────────────────────────────
// Desacopla las columnas a exportar de las visibles en pantalla: el usuario
// elige en un diálogo qué campos van al archivo, sin recargar/scrollear la tabla.
const showExportDialog = ref(false)

// Formato elegido en el dialogo de exportar. El selector solo se dibuja si el
// backend declara mas de uno (`exportFormats` en init-data-table); con uno solo
// esto se queda en 'xlsx' y la tabla se comporta como siempre.
const exportFormats = ref(['xlsx'])
const exportFormat = ref('xlsx')
const formatOptions = computed(() =>
  (exportFormats.value || ['xlsx']).map((f) => ({
    value: f,
    label: f === 'pdf' ? 'PDF' : 'Excel',
  }))
)
const hasFormatChoice = computed(() => formatOptions.value.length > 1)
// ¿La pagina escucha @export-file? Si no, mejor descargar que no hacer nada.
const tieneOyenteDeArchivo = () => !!instancia?.vnode?.props?.onExportFile
const exportDialogTitle = computed(() =>
  hasFormatChoice.value ? 'Exportar' : 'Exportar a Excel'
)
// Indica que se está generando/descargando el Excel (loading del modal + botón).
const exporting = ref(false)
// Selección de columnas de export guardada por el usuario (viene del backend),
// como array ORDENADO de nombres de columna.
const savedExportColumns = ref([])
// Columnas que tiene sentido exportar (incluye only_export; excluye visuales/
// acciones marcadas con exportable = false en el backend).
// !== false para incluir también columnas sin el flag (exportable indefinido);
// solo se excluyen las marcadas explícitamente como no exportables.
const exportableColumns = computed(() => columnOptions.value.filter((c) => c.exportable !== false))

// Ítems reordenables del diálogo: [{ value, label, checked }] en el orden elegido.
// El drag reordena TODA la lista; el checkbox marca cuáles se exportan.
const exportColumnItems = ref([])

// Nombres de columnas a exportar, en el ORDEN de la lista (solo las marcadas).
const exportSelectedColumns = computed(() =>
  exportColumnItems.value.filter((i) => i.checked).map((i) => i.value),
)
const exportAllChecked = computed(() =>
  exportColumnItems.value.length > 0 && exportColumnItems.value.every((i) => i.checked),
)

/** Construye la lista al abrir: primero las guardadas (en su orden, marcadas),
 *  luego el resto de exportables (en orden de definición, sin marcar). Si no hay
 *  selección guardada, todas en orden de definición y marcadas. */
const buildExportItems = () => {
  // Fallback: si por algún motivo no hay exportables detectadas, usar todas
  // las columnas para no mostrar el diálogo vacío.
  const cols = exportableColumns.value.length ? exportableColumns.value : columnOptions.value
  const validSaved = savedExportColumns.value.filter((v) => cols.some((c) => c.value === v))
  const rest = cols.filter((c) => !validSaved.includes(c.value)).map((c) => c.value)
  const ordered = [...validSaved, ...rest]

  exportColumnItems.value = ordered.map((v) => {
    const c = cols.find((x) => x.value === v)
    return { value: v, label: c ? c.label : v, checked: validSaved.length ? validSaved.includes(v) : true }
  })
}

const toggleExportAll = (val) => {
  exportColumnItems.value.forEach((i) => { i.checked = !!val })
}
const exportOnlyVisible = () => {
  exportColumnItems.value.forEach((i) => { i.checked = visibleColumns.value.includes(i.value) })
}
const confirmExport = async () => {
  if (!exportSelectedColumns.value.length) return
  // Snapshot de la selección en el ORDEN actual de la lista.
  const selected = exportSelectedColumns.value.slice()

  // Un formato que no sea Excel se entrega a la pagina en vez de bajarlo: asi
  // un PDF puede abrirse en el visor lateral, que es donde el usuario espera
  // verlo. Si nadie escucha el evento se descarga, para que nunca quede en nada.
  //
  // El visor NO se monta aqui a proposito: XPdfPreview depende de peers
  // OPCIONALES (@embedpdf/vue-pdf-viewer) y esta tabla la usan
  // proyectos que no los tienen instalados. Importarlo desde aqui los volveria
  // obligatorios para todos.
  if (exportFormat.value !== 'xlsx' && tieneOyenteDeArchivo()) {
    showExportDialog.value = false
    savedExportColumns.value = selected

    emit('export-file', {
      format: exportFormat.value,
      title: tableTitle.value || '',
      filename: `${tableName.value || 'export'}.${exportFormat.value}`,
      fetch: () => exportBlob(selected, exportFormat.value).then((r) => r.blob),
    })
    return
  }

  const ok = await exportTableData(selected, exportFormat.value)
  if (ok) {
    // El diálogo NO se cierra: el usuario puede reexportar con otra selección.
    // Reflejamos localmente la selección+orden para que, si reabre el diálogo
    // en esta misma sesión, aparezca tal cual (el backend ya lo persiste en BD
    // para próximas cargas de la página).
    savedExportColumns.value = selected
  }
}

const columns = ref([])
const rows = ref([])
const loading = ref(false)
const error = ref(null)
/** True hasta que termine la PRIMERA carga (incluye fetch de columnas + records).
 *  Mientras esto sea true, no renderizamos header/filtros/tabla — solo un skeleton.
 *  Asi evitamos el "flash" del header+tabla antes de saber si hay datos o empty state. */
const initialLoadDone = ref(false)

const pagination = ref({
  sortBy: '',
  descending: false,
  page: 1,
  rowsPerPage: 10,
  rowsNumber: 0,
  pageSizes: [5, 10, 20, 50],
})

const pageTitle = ref('')
const tableTitle = ref('')
const tableSubtitle = ref('')
const tableBadge = ref(null)
const tableName = ref('')
const headerButtons = ref([])

// Configuracion UX inyectable desde el backend (override en initTable() del DataTable).
// Si el backend no las envia, se mantienen los defaults razonables.
const selectionLabel = ref('seleccionado')
const noDataLabel = ref('No hay registros')
const noDataSubtitle = ref('Aún no se han creado elementos en esta sección.')
const noDataIcon = ref('empty')

const filters = ref([])
const appliedFilters = ref({})

const columnOptions = ref([])
const columnVisibleOptions = ref([])
const lockedColumns = ref([])
const visibleColumns = ref([])

const recordDeleteId = ref(null)
const recordActiveId = ref(null)

// evita doble fetch durante cascadas
const suppressFilterFetch = ref(false)

// -------------------------
// Mobile responsive
// -------------------------
const mobileMaxWidth = computed(() => {
  const bp = props.mobileBreakpoint
  if (typeof bp === 'number') return bp
  // Un nombre que no existe caeria en NaN y dejaria la tabla en modo
  // escritorio para siempre, sin aviso: mejor volver al default.
  return $q.screen.sizes[bp] ?? $q.screen.sizes.md
})

// Solo el ancho: hasta v2.37 bastaba con que el equipo fuera movil, y un iPad acostado (1180 px)
// mostraba tarjetas con cuatro datos donde entra la tabla entera.
const isMobileView = computed(() => $q.screen.width < mobileMaxWidth.value)

/** Lo que guarda un filtro y se compara o se restaura. */
const FILTER_KEYS = ['value', 'dateStart', 'dateEnd', 'monthStart', 'monthEnd']
const sinValor = (v) => (v === undefined || v === '' ? null : v)

/**
 * Los valores con que llego cada filtro del backend, ya con su default (v2.37.4): `{ [name]: { value, dateStart, ... } }`.
 * Contra ellos se decide si un filtro esta puesto, y «Limpiar filtros» vuelve a ellos.
 */
const filterDefaults = ref({})

/**
 * Indica si el usuario cambio algun filtro de como llego del backend (input, select, fecha, etc.).
 * Sirve para diferenciar "tabla nueva sin datos" vs "filtro sin resultados", y para ofrecer
 * «Limpiar filtros» solo cuando hay algo que limpiar.
 *
 * Hasta v2.37.3 se comparaba contra vacio: un filtro que nace con valor (un select con default,
 * el periodo del mes) contaba como puesto aunque nadie lo tocara, y la tabla ofrecia «Limpiar
 * filtros» en una vista sin filtrar. Un filtro sin valores guardados (no deberia pasar) usa la
 * regla vieja: 'all' no cuenta, es el placeholder de los selects con includeAllOption.
 */
const hasActiveFilters = computed(() => {
  return filters.value.some(f => {
    const original = filterDefaults.value[f.name]
    if (original) return FILTER_KEYS.some(k => sinValor(f[k]) !== sinValor(original[k]))
    if (f.type === 'buttons') return f.value !== (f.default ?? null)
    if (f.value !== null && f.value !== undefined && f.value !== '' && f.value !== 'all') return true
    if (f.dateStart || f.dateEnd) return true
    if (f.monthStart || f.monthEnd) return true
    return false
  })
})

// -------------------------
// Filtros plegados en el telefono
// -------------------------
/** Desde cuantos filtros se pliegan: con dos entran los dos sin empujar la lista. */
const FOLD_FROM = 3
const isPhone = computed(() => $q.screen.width < 600)
const filtersOpen = ref(false)

/**
 * En el telefono cada filtro ocupa una fila: con cinco, la primera fila de la tabla quedaba
 * debajo de la pantalla. Se deja uno a la vista (el buscador; si no hay, el primero) mas los
 * de botones, y el resto se abre con «Filtros».
 */
const foldedFilters = computed(() => {
  if (!isPhone.value) return []
  const fields = filters.value.filter((f) => f.type !== 'buttons')
  if (fields.length < FOLD_FROM) return []
  const main = fields.find((f) => f.type === 'input') ?? fields[0]
  return fields.filter((f) => f !== main)
})

const isFilterChanged = (f) => {
  const original = filterDefaults.value[f.name]
  return !!original && FILTER_KEYS.some((k) => sinValor(f[k]) !== sinValor(original[k]))
}

/** Los plegados que el usuario cambio: se cuentan en el boton, para que no filtren a escondidas. */
const foldedChangedCount = computed(() => foldedFilters.value.filter(isFilterChanged).length)

const isFilterHidden = (f) => !filtersOpen.value && foldedFilters.value.includes(f)

/**
 * Total del scope base SIN los filtros ajustables por el usuario, enviado por
 * el backend en meta.unfiltered_total. El scope base incluye lo estructural
 * (establecimiento seleccionado, entorno, visibilidad por usuario) — asi una
 * tabla con registros en OTRO establecimiento pero vacia en el actual cuenta
 * como vacia. null = el backend no lo envia (tabla aun no adaptada).
 */
const unfilteredTotal = ref(null)

/**
 * Tabla "vacia de origen" (en su scope): decide entre los dos empty-states.
 * - Con meta.unfiltered_total → fuente de verdad del backend. Corrige el caso
 *   de filtros con valor default (p. ej. periodo = mes actual) que la
 *   heuristica de abajo contaba como "filtro activo" y por eso nunca mostraba
 *   "No hay registros" en tablas realmente vacias.
 * - Sin meta.unfiltered_total → fallback legacy: sin filtros activos.
 */
const isSourceEmpty = computed(() =>
  unfilteredTotal.value !== null
    ? unfilteredTotal.value === 0
    : !hasActiveFilters.value
)

/**
 * Tabla "vacia de origen": sin registros en el scope base.
 * Oculta header, filtros y tabla. Solo se ve el empty-state "no hay registros".
 */
const isTrulyEmpty = computed(() =>
  props.hideHeaderWhenEmpty &&
  initialLoadDone.value &&
  isSourceEmpty.value &&
  (pagination.value?.rowsNumber ?? 0) === 0
)

/**
 * Tabla sin registros (con o sin filtros aplicados).
 * Oculta SOLO el header de tabla (titulo + botones) + thead + pagination.
 * Los filtros se mantienen visibles si hay alguno aplicado para que el usuario
 * pueda modificarlos o limpiarlos.
 */
const isEmpty = computed(() =>
  props.hideHeaderWhenEmpty &&
  initialLoadDone.value &&
  (pagination.value?.rowsNumber ?? 0) === 0
)

/**
 * Boton 'new' detectado en headerButtons. Se usa en el empty-state por defecto
 * como CTA: si el consumidor no provee un slot #no-data custom, el usuario
 * podra crear el primer registro desde el propio empty-state — sin necesitar
 * que cada pagina cablee manualmente un boton.
 */
const newActionButton = computed(() => {
  const flat = headerButtons.value.flatMap((b) =>
    b.type === 'group' && Array.isArray(b.buttons) ? b.buttons : [b]
  )
  return flat.find((b) => b?.action === 'new') ?? null
})

/**
 * Un boton de header con TEXTO se dibuja relleno si declara un color. Sin color —o con
 * el `default` con el que nacia `Button::make()` en esolutions/datatable antes de
 * v2.4.4, que no existe en la paleta de Quasar— relleno salia con fondo transparente y
 * texto blanco, o sea invisible: esos van contorneados, como accion secundaria.
 *
 * No se compara contra una lista de colores "validos": Quasar acepta toda su paleta
 * (teal, green, grey-8...) y cualquier color de marca que defina el proyecto. Con una
 * lista cerrada, un boton `teal` que ya se veia bien pasaba a contorneado y sin color.
 */
const isSolidButton = (button) => !!button?.color && button.color !== 'default'

const showMobileActions = ref(false)
const selectedRow = ref(null)
const mobileConfigBackend = ref(null)

// Configuracion movil: usa backend si existe, sino genera automaticamente
const mobileConfig = computed(() => {
  // Si el backend envio configuracion, usarla
  if (mobileConfigBackend.value?.enabled) {
    return mobileConfigBackend.value
  }

  // Sin configuracion se eligen por lo que son: ver mobileFields.js.
  const picked = pickMobileFields(columns.value, rows.value)
  const toField = (position) => (name) => ({ field: name, label: labelOf(name), position })

  return {
    enabled: true,
    highlightTitle: true,
    imageField: picked.image,
    primaryFields: [...picked.left.map(toField('left')), ...picked.right.map(toField('right'))],
    titleField: picked.left[0] || null,
    subtitleField: picked.left[1] || null,
    leftWidth: picked.right.length ? undefined : '100%',
  }
})

const labelOf = (name) => columns.value.find((c) => c.name === name)?.label ?? name

const mobileImageField = computed(() => mobileConfig.value.imageField || null)

/** Las columnas visibles con etiqueta, menos la foto: lo que se lista al tocar la fila. */
const mobileDetailColumns = computed(() =>
  columns.value.filter((c) => c.name !== 'actions' && c.label && !['image', 'control'].includes(cellKind(c.name, rows.value))),
)

/** Del ancho de una tablet en adelante la fila muestra ademas lo que en el telefono queda en el detalle. */
const REST_MAX = 4
const mobileRestFields = computed(() => {
  if (isPhone.value) return []
  const c = mobileConfig.value
  const shown = [c.imageField, ...[c.primaryFields, c.topFields, c.bottomFields].flatMap((l) => (l || []).map((f) => f.field))]
  return mobileDetailColumns.value.filter((col) => !shown.includes(col.name)).slice(0, REST_MAX)
    .map((col) => ({ field: col.name, label: col.label }))
})

/** Los datos de la fila tocada, sin los vacios ni los que ya dice el titulo del menu. */
const selectedDetails = computed(() => {
  if (!selectedRow.value) return []
  const { titleField, subtitleField } = mobileConfig.value
  return mobileDetailColumns.value
    .map((c) => ({ name: c.name, label: c.label, cell: selectedRow.value[c.name] }))
    .filter((d) => !isBlankCell(d.cell))
    .filter((d) => typeof d.cell === 'object' || ![titleField, subtitleField].includes(d.name))
})

/** Los campos con algo que mostrar en ESA fila: un dato vacio no deja su renglon en blanco. */
const filledFields = (fields, row) => fields.filter((f) => !isBlankCell(getMobileFieldValue(row, f)))

const mobileLeftFields = computed(
  () => mobileConfig.value.primaryFields?.filter((f) => f.position === 'left') || [],
)

const mobileRightFields = computed(
  () => mobileConfig.value.primaryFields?.filter((f) => f.position === 'right') || [],
)

// Secciones opcionales a ancho completo (arriba/abajo de la fila left/right). Sirven
// para campos anchos (correo, direccion) que no entran bien en las columnas. Si el
// backend no las define, la tarjeta se ve igual que antes (retrocompatible).
const mobileTopFields = computed(() => mobileConfig.value.topFields || [])
const mobileBottomFields = computed(() => mobileConfig.value.bottomFields || [])

/**
 * Ancho de la columna izquierda en mobile. Por default 60% (mayor que la derecha
 * porque tipicamente contiene el dato principal: nombre, titulo, etc.).
 * Configurable desde backend via `mobileConfig.leftWidth` ('60%', '50%', '70%', etc.)
 */
const mobileLeftWidth = computed(() => mobileConfig.value.leftWidth || '60%')

function openMobileActions(row) {
  selectedRow.value = row
  showMobileActions.value = true
}

function closeMobileActions() {
  showMobileActions.value = false
}

function performMobileAction(action) {
  closeMobileActions()
  if (selectedRow.value) {
    performAction(action, selectedRow.value)
  }
}

// Obtener acciones directas (botones sin menú)
function getDirectActions(row) {
  const actions = row?.actions || []
  return actions.filter((a) => a && a.type !== 'group' && !a.disable)
}

// Obtener acciones de grupos/menús (botones dentro de menús)
function getGroupActions(row) {
  const actions = row?.actions || []
  const groupItems = []
  for (const action of actions.filter(Boolean)) {
    if (action.type === 'group' && Array.isArray(action.buttons)) {
      for (const btn of action.buttons.filter(Boolean)) {
        if (btn.type !== 'separator' && !btn.disable) {
          groupItems.push(btn)
        }
      }
    }
  }
  return groupItems
}

// Obtener valor para mostrar en movil (puede ser objeto cell o valor simple)
function getMobileFieldValue(row, field) {
  if (!row || !field) return ''
  const value = row[field.field]
  return value
}

// Extraer texto plano de un valor (para el titulo del bottom sheet)
function getDisplayText(row, fieldName) {
  return row && fieldName ? cellText(row[fieldName]) : ''
}

useMeta(() => ({
  title: dataStore.appName + ' | ' + pageTitle.value,
}))

// -------------------------
// Helpers filtros dependientes
// -------------------------
function findFilter(name) {
  return filters.value.find((f) => f.name === name)
}

function getDependents(parentName) {
  return filters.value.filter((f) => f.dependsOn === parentName)
}

/**
 * Carga opciones del filtro hijo segun el valor del padre.
 * - setea disabled/loading
 * - setea options
 * - resetea value (si resetOnParentChange)
 * NO llama fetchData() aqui.
 */
async function loadDependentOptions(child) {
  if (!child?.dependsOn || !child?.remote?.url) return

  const parent = findFilter(child.dependsOn)
  const parentValue = parent?.value

  const emptyParent = !parentValue || parentValue === 'all'
  child.disabled = child.disableWhenParentEmpty !== false && emptyParent

  if (child.disabled) {
    child.options = []
    if (child.resetOnParentChange !== false) child.value = 'all'
    return
  }

  // params reemplazando $parent
  const params = { ...(child.remote.params || {}) }
  Object.keys(params).forEach((k) => {
    if (params[k] === '$parent') params[k] = parentValue
  })

  child.loading = true
  try {
    const method = (child.remote.method || 'get').toLowerCase()

    const res =
      method === 'get'
        ? await proxy.$api.get(child.remote.url, { params })
        : await proxy.$api[method](child.remote.url, params)

    // Los endpoints de reportes responden `{data: [...]}` y algunos
    // `{options: [...]}`. Leer solo `options` dejaba el filtro hijo vacio
    // contra los primeros, sin ningun aviso.
    const cuerpo = res.data
    child.options = Array.isArray(cuerpo)
      ? cuerpo
      : (cuerpo?.options || cuerpo?.data || [])
    if (child.resetOnParentChange !== false) child.value = 'all'
  } catch {
    child.options = []
  } finally {
    child.loading = false
  }
}

/**
 * Handler unico para cambios de filtros.
 * - Si no tiene dependientes -> fetch normal
 * - Si tiene dependientes -> carga opciones hijos y al final hace SOLO 1 fetch
 */
async function onFilterChange(filter) {
  if (suppressFilterFetch.value) return

  const dependents = getDependents(filter.name)

  // no dependientes -> comportamiento normal
  if (dependents.length === 0) {
    filterData()
    return
  }

  // cascada: cargar hijos sin disparar fetch intermedio
  suppressFilterFetch.value = true
  try {
    for (const child of dependents) {
      await loadDependentOptions(child)
    }
  } finally {
    suppressFilterFetch.value = false
  }

  // un solo fetch final
  filterData()
}

// -------------------------
// Filtro de botones
// -------------------------
/**
 * Filtro `type: 'buttons'`: las opciones a la vista, cada una con su cantidad (los pasos de
 * un proceso, los estados de una lista de trabajo). Tocar una la elige; tocar la elegida no
 * hace nada (siempre hay una).
 */
function selectButtonFilter(filter, id) {
  if (filter.value === id) return
  filter.value = id
  onFilterChange(filter)
}

/** Una opción con `hideEmpty` se ve solo con cantidad (o si es la elegida). */
function visibleButtonOptions(filter) {
  return (filter.options || []).filter(
    (option) => !option.hideEmpty || Number(option.count) > 0 || filter.value === option.id,
  )
}

/**
 * Las cantidades cambian con cada acción sobre las filas, así que viajan en CADA respuesta de
 * registros (`meta.filter_counts.{filtro}.{opcion}`) y no solo en la configuración inicial:
 * la cantidad y las filas salen del mismo pedido y no se contradicen.
 */
function applyFilterCounts(counts) {
  if (!counts || typeof counts !== 'object') return
  filters.value.forEach((filter) => {
    const byOption = counts[filter.name]
    if (filter.type !== 'buttons' || !byOption) return
    filter.options = (filter.options || []).map((option) =>
      Object.prototype.hasOwnProperty.call(byOption, option.id)
        ? { ...option, count: byOption[option.id] }
        : option,
    )
  })
}

// -------------------------
// Fetch init + data
// -------------------------
/**
 * true mientras `init-data-table` esta en vuelo. Sin configuracion no se piden filas:
 * ver fetchData().
 */
let initializing = false

const fetchColumnsAndData = async () => {
  loading.value = true
  error.value = null
  initializing = true

  try {
    const response = await proxy.$api.get(`${props.resource}/init-data-table`)

    pageTitle.value = response.data.pageTitle
    tableTitle.value = response.data.tableTitle
    tableSubtitle.value = response.data.tableSubtitle || ''
    tableBadge.value = response.data.tableBadge || null
    tableName.value = response.data.tableName

    // Textos UX opcionales: solo se sobreescriben si el backend los envia,
    // sino quedan con sus defaults.
    if (response.data.selectionLabel) selectionLabel.value = response.data.selectionLabel
    if (response.data.noDataLabel)    noDataLabel.value    = response.data.noDataLabel
    exportFormats.value = Array.isArray(response.data.exportFormats) && response.data.exportFormats.length
      ? response.data.exportFormats
      : ['xlsx']
    if (response.data.noDataSubtitle) noDataSubtitle.value = response.data.noDataSubtitle
    if (response.data.noDataIcon)     noDataIcon.value     = response.data.noDataIcon

    pagination.value.rowsPerPage = response.data.pagination.perPage
    pagination.value.descending = response.data.pagination.descending
    pagination.value.sortBy = response.data.pagination.sortBy
    pagination.value.pageSizes = response.data.pagination.pageSizes || [5, 10, 20, 50]

    columnOptions.value = response.data.columns.map((column) => ({
      label: column.label,
      value: column.name,
      align: column.align,
      visible: column.visible,
      sortable: column.sortable,
      locked: column.locked,
      exportable: column.exportable !== false,
      onlyExport: column.only_export === true,
      width: column.width,
    }))

    lockedColumns.value = columnOptions.value.filter((c) => c.locked).map((c) => c.value)
    columnVisibleOptions.value = columnOptions.value.filter((c) => !c.locked)
    visibleColumns.value = response.data.visibleColumns
    savedExportColumns.value = Array.isArray(response.data.exportColumns) ? response.data.exportColumns : []

    updateVisibleColumns(visibleColumns.value)

    // filtros
    filters.value = (response.data.filters || []).map((filter) => ({
      ...filter,
      type: filter.type || 'select',
      loading: false,
      disabled: false,
    }))

    // defaults
    filters.value.forEach((filter) => {
      appliedFilters.value[filter.name] = filter.default || null
      if (filter.value === undefined || filter.value === null) {
        filter.value = filter.default ?? (filter.includeAllOption ? 'all' : null)
      }
    })

    // carga inicial de dependientes sin disparar fetch extra
    suppressFilterFetch.value = true
    try {
      for (const f of filters.value) {
        if (f.dependsOn) await loadDependentOptions(f)
      }
    } finally {
      suppressFilterFetch.value = false
    }

    // Como quedo cada filtro al llegar (despues de los dependientes, que pueden pasar a 'all'):
    // contra esto se mide si el usuario filtro y a esto vuelve «Limpiar filtros».
    filterDefaults.value = Object.fromEntries(filters.value.map((f) => [
      f.name, Object.fromEntries(FILTER_KEYS.map((k) => [k, sinValor(f[k])])),
    ]))

    headerButtons.value = response.data.headerButtons || []
    bulkActions.value = response.data.bulkActions || []

    // Configuracion movil desde backend (opcional)
    if (response.data.mobileConfig) {
      mobileConfigBackend.value = response.data.mobileConfig
    }

    emit('ready')
    initializing = false
    await fetchData()
  } catch (err) {
    error.value = err.message
  } finally {
    initializing = false
    loading.value = false
    initialLoadDone.value = true
  }
}

const toggleColumn = (columnValue) => {
  const idx = visibleColumns.value.indexOf(columnValue)
  const updated = [...visibleColumns.value]
  if (idx > -1) {
    updated.splice(idx, 1)
  } else {
    updated.push(columnValue)
  }
  visibleColumns.value = updated
  updateVisibleColumns(updated)
}

const updateVisibleColumns = (selectedColumns) => {
  proxy.$api.post(`${props.resource}/update-visible-columns`, {
    table_name: tableName.value,
    visible_columns: selectedColumns,
  })

  columns.value = columnOptions.value
    .filter((c) => selectedColumns.includes(c.value) || lockedColumns.value.includes(c.value))
    .map((c) => {
      const col = {
        name: c.value,
        label: c.label,
        align: c.align,
        field: c.value,
        sortable: c.sortable || false,
      }
      // Ancho de columna desde el backend (Column::width):
      //   'auto'            → columna pegada al contenido (como el checkbox select)
      //   '64px' / '10%'/…  → ancho fijo
      if (c.width === 'auto') {
        col.style = 'width: 1px; white-space: nowrap;'
        col.headerStyle = 'width: 1px; white-space: nowrap;'
      } else if (c.width) {
        col.style = `width: ${c.width}; max-width: ${c.width};`
        col.headerStyle = `width: ${c.width}; max-width: ${c.width};`
      }
      return col
    })
}

const fetchData = async () => {
  /*
   * Mientras la configuracion esta en vuelo NO se piden filas. El consumidor puede
   * llamar a filterData() apenas monta la tabla (un `reload()` en su onMounted, un
   * refresco general de la pagina), y ese pedido salia con `tableName` vacio, sin
   * columnas ni filtros: el backend lo rechazaba con un 500 y la tabla mostraba un
   * error que se iba solo al segundo intento. No se pierde nada con saltarlo: la
   * carga inicial termina pidiendo las filas, ya con todo en su lugar.
   */
  if (initializing) return

  loading.value = true
  error.value = null

  try {
    const { page, rowsPerPage, sortBy, descending } = pagination.value

    const response = await proxy.$api.post(`${props.resource}/records`, {
      tableName: tableName.value,
      page,
      rowsPerPage,
      sortBy,
      descending,
      filters: filters.value,
    })

    const rawRows = response.data.data.map((row) => ({
      ...row,
      actions: Array.isArray(row.actions)
        ? row.actions
            .filter(Boolean)
            .map((a) =>
              a && a.type === 'group'
                ? { ...a, buttons: Array.isArray(a.buttons) ? a.buttons.filter(Boolean) : [] }
                : a,
            )
        : [],
    }))

    rows.value = rawRows

    pagination.value.rowsNumber = response.data.meta.total
    pagination.value.rowsPerPage = response.data.meta.per_page
    pagination.value.sortBy = response.data.meta.sort_by
    pagination.value.descending = response.data.meta.descending
    unfilteredTotal.value = response.data.meta.unfiltered_total ?? null
    applyFilterCounts(response.data.meta.filter_counts)

    // Cada carga expone la respuesta completa (data + meta) para que el
    // consumidor pueda leer totales/resúmenes del backend (p.ej. reporte de
    // rentabilidad: meta.summary con ventas/costo/utilidad/margen del período).
    emit('loaded', response.data)
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

// -------------------------
// Export + acciones
// -------------------------
/**
 * Pide el archivo al backend y devuelve el binario sin tocarlo.
 *
 * Existe aparte de `exportTableData` porque no todo formato se descarga: el PDF
 * se abre en el visor, y bajarlo obligaria a salir de la pantalla para ver lo
 * que se acaba de pedir.
 */
const exportBlob = async (exportColumns = null, format = 'xlsx') => {
  exporting.value = true
  try {
    const { sortBy, descending } = pagination.value

    // Columnas a exportar: las elegidas en el diálogo; si no, las visibles.
    const cols = (exportColumns && exportColumns.length) ? exportColumns : visibleColumns.value

    const response = await proxy.$api.post(
      `${props.resource}/export`,
      {
        filters: filters.value,
        exportColumns: cols,
        visibleColumns: visibleColumns.value,
        sortBy,
        descending,
        format,
      },
      { responseType: 'blob' },
    )

    let filename = `${tableName.value || 'export'}.${format === 'pdf' ? 'pdf' : 'xlsx'}`
    const disposition = response.headers['content-disposition']
    if (disposition && disposition.includes('filename=')) {
      filename = disposition.split('filename=')[1].split(';')[0].replace(/['"]/g, '').trim()
    }

    return { ok: true, blob: new Blob([response.data]), filename }
  } catch {
    $q.notify({ type: 'error', message: proxy.$t('common.exportExcelError') })
    return { ok: false, blob: null, filename: '' }
  } finally {
    exporting.value = false
  }
}

const exportTableData = async (exportColumns = null, format = 'xlsx') => {
  try {
    const { ok, blob, filename } = await exportBlob(exportColumns, format)
    if (!ok) return false

    const urlBlob = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = urlBlob
    link.setAttribute('download', filename)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(urlBlob)
    return true
  } catch {
    // El aviso de error ya lo dio exportBlob; aqui solo queda no romper.
    return false
  }
}

const performAction = (button, row) => {
  if (button.action === 'delete') {
    recordDeleteId.value = row.id
    refDialogDeleteForm.value.openDialog()
    return
  }

  if (button.action === 'active') {
    recordActiveId.value = row.id
    refDialogActiveForm.value.openDialog()
    return
  }

  emit('actions', {
    action: button.action,
    id: row.id,
    url: button.url,
    row: row,
  })
}

const performHeaderAction = (button) => {
  if (button.action === 'export') {
    // Abre el selector de columnas (default: todas las exportables).
    // Construye la lista reordenable (respeta orden+selección guardados).
    buildExportItems()
    exportFormat.value = formatOptions.value[0]?.value ?? 'xlsx'
    showExportDialog.value = true
    return
  }

  if (button.action === 'refresh') {
    fetchData()
    return
  }

  emit('actions', {
    action: button.action,
    url: button.route,
  })
}

// fetchColumnsAndData (no fetchData): borrar o activar/desactivar una fila puede cambiar
// la condicion de negocio de un boton del header (ej. un boton que solo aparece con N+
// filas activas) — fetchData solo reconsulta filas, dejaria el header desactualizado.
const successDelete = () => fetchColumnsAndData()
const successActive = () => fetchColumnsAndData()

const onRequest = (propsReq) => {
  pagination.value = {
    ...pagination.value,
    ...propsReq.pagination,
  }
  fetchData()
}

const filterData = () => {
  // Set loading sincrono ANTES del fetch async para evitar que Vue renderice
  // un estado transitorio (rows=[], !loading, !hasActiveFilters) que mostraria
  // el empty-state "No hay registros" entre el cambio de filtros y la respuesta.
  loading.value = true
  pagination.value.page = 1
  fetchData()
}

/**
 * Filtro de período (XPeriodFilterInline): aplica solo los campos que cambiaron (uno
 * ausente sigue ausente, igual que con el v-model de antes) y recarga una vez.
 */
function onPeriodChange (filter, value) {
  for (const key of ['value', 'dateStart', 'dateEnd', 'monthStart', 'monthEnd']) {
    if (filter[key] !== value[key]) filter[key] = value[key]
  }
  filterData()
}

onMounted(() => {
  fetchColumnsAndData()
})

const getFilterValues = () => {
  return filters.value.map(f => ({ name: f.name, value: f.value }))
}

const setFilterValues = (savedFilters) => {
  if (!savedFilters || !Array.isArray(savedFilters)) return
  savedFilters.forEach(sf => {
    const filter = filters.value.find(f => f.name === sf.name)
    if (filter) filter.value = sf.value
  })
  filterData()
}

/**
 * Devuelve cada filtro a como llego del backend (value + rangos de fecha/mes) y re-fetch.
 * Hasta v2.37.3 los dejaba vacios: un filtro con default («Por hacer», el mes) quedaba en
 * blanco y el backend lo volvia a tomar como su default, asi que limpiar no cambiaba nada.
 */
function clearFilters() {
  filters.value.forEach(f => {
    const original = filterDefaults.value[f.name]
    if (original) {
      for (const k of FILTER_KEYS) f[k] = original[k]
      return
    }
    f.value = f.type === 'buttons' ? (f.default ?? null) : f.includeAllOption ? 'all' : null
    f.dateStart = null
    f.dateEnd = null
    f.monthStart = null
    f.monthEnd = null
  })
  filterData()
}

// fetchColumnsAndData reconsulta init-data-table completo (headerButtons incluidos) y
// no solo las filas: lo necesita un consumidor cuya condicion de negocio para mostrar/
// ocultar un boton del header cambio por una accion fuera de la tabla misma (ej. activar/
// desactivar una fila cambia cuantos botones son validos).
defineExpose({
  filterData,
  fetchColumnsAndData,
  getFilterValues,
  setFilterValues,
  clearFilters,
  clearSelection,
  selectedRows,
  rows,
  // Filas expandidas: el consumidor cierra todo cuando cambia de contexto (otro
  // mes, otro filtro) y el detalle abierto ya no corresponde a lo que se ve.
  collapseAll,
  expandedRows,
})
</script>

<template>
  <q-card class="x-table-server" flat>
    <!-- Overlay loading sobre la card: cubre carga inicial Y refrescos/filtros -->
    <x-loading :loading="loading" />

    <q-card-section v-if="initialLoadDone && !isTrulyEmpty"
                    class="q-py-none x-table-server-title"
                    :class="{ 'has-subtitle': tableSubtitle }">
      <div class="x-table-header-left">
        <!-- Contenido opcional a la izquierda del título (ej. botón de volver) -->
        <slot name="header-left" />
        <div class="x-table-header-text">
          <div class="text-h6">
            {{ tableTitle }}
            <q-badge v-if="tableBadge" :color="tableBadge.color" class="q-ml-sm text-body2 q-pa-xs">{{ tableBadge.label }}</q-badge>
          </div>
          <div v-if="tableSubtitle" class="text-caption text-grey-7 q-mt-xs x-table-server-subtitle">
            {{ tableSubtitle }}
          </div>
        </div>
      </div>
      <div class="x-table-header-actions">
        <template v-for="button in headerButtons" :key="button.action">
          <q-btn
            v-if="
              button.type === 'group' && Array.isArray(button.buttons) && button.buttons.length > 0
            "
            flat
            round
            no-caps
            :size="button.size"
            :icon="ic(button.icon)"
          >
            <q-menu auto-close>
              <q-list>
                <q-item
                  v-for="(subBtn, j) in button.buttons"
                  :key="j"
                  clickable
                  @click="performHeaderAction(subBtn)"
                >
                  <q-item-section avatar style="min-width: 36px !important">
                    <q-icon :name="ic(subBtn.icon)" size="20px" />
                  </q-item-section>
                  <q-item-section>
                    <span>{{ subBtn.label }}</span>
                  </q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>

          <template v-else>
            <q-btn
              v-if="button.label && !isMobileView"
              :color="isSolidButton(button) ? button.color : undefined"
              :outline="!isSolidButton(button)"
              :disable="button.disable"
              unelevated
              no-caps
              class="q-mr-xs"
              @click="performHeaderAction(button)"
            >
              <q-icon :name="ic(button.icon)" size="16px" class="q-mr-sm" />
              {{ button.label }}
              <q-tooltip v-if="button.tooltip">{{ button.tooltip }}</q-tooltip>
            </q-btn>

            <q-btn
              v-else
              :icon="ic(button.icon)"
              :color="button.color"
              :disable="button.disable"
              round
              flat
              no-caps
              @click="performHeaderAction(button)"
            >
              <q-tooltip>{{ button.tooltip || button.label }}</q-tooltip>
            </q-btn>
          </template>
        </template>

        <!-- Dropdown de bulk actions (visible cuando hay bulkActions del backend Y hay seleccion) -->
        <x-dropdown-menu v-if="isSelectable && selectedCount > 0"
                        :width="220"
                        align="right"
                        class="x-table-bulk-dropdown q-mr-xs">
          <template #trigger="{ toggle, isOpen }">
            <q-btn outline no-caps color="primary" @click="toggle" class="x-table-bulk-trigger">
              <strong>{{ selectedCount }}</strong>
              <span class="q-ml-xs">
                {{ selectedCount === 1 ? selectionLabel : selectionLabel + 's' }}
              </span>
              <q-icon :name="ic('expand')"
                      size="12px"
                      class="q-ml-sm chevron-icon"
                      :class="{ 'chevron-icon--open': isOpen }" />
            </q-btn>
          </template>

          <template v-for="(bulkAction, idx) in bulkActions" :key="bulkAction.action || idx">
            <x-dropdown-divider v-if="bulkAction.divider" />
            <x-dropdown-item
              :icon="ic(bulkAction.icon)"
              :label="bulkAction.label"
              :variant="bulkAction.color === 'negative' ? 'danger' :
                       (bulkAction.color === 'positive' ? 'success' :
                       (bulkAction.color === 'warning' ? 'warning' :
                       (bulkAction.color === 'info' ? 'info' : 'default')))"
              :disable="bulkAction.disable"
              @click="triggerBulkAction(bulkAction)"
            />
          </template>
        </x-dropdown-menu>

        <!-- Botones extra del consumidor (existía hasta v2.4.x; el rediseño del
             header lo perdió y rompió silenciosamente a quienes lo usaban). -->
        <slot name="header-buttons" />

        <q-btn v-if="!isMobileView" flat round no-caps :icon="ic('columns')">
          <q-menu class="column-visibility-menu">
            <q-list dense style="min-width: 180px; max-height: 320px; overflow-y: auto;">
              <q-item-label header class="text-caption text-weight-medium q-pb-xs">{{ $t('common.columns') }}</q-item-label>
              <q-item
                v-for="col in columnVisibleOptions"
                :key="col.value"
                clickable
                v-close-popup="false"
                @click="toggleColumn(col.value)"
                class="column-visibility-item"
              >
                <q-item-section side style="min-width: 24px; padding-right: 0;">
                  <q-icon
                    :name="visibleColumns.includes(col.value) ? ic('selected') : ''"
                    size="14px"
                    color="primary"
                  />
                </q-item-section>
                <q-item-section>{{ col.label }}</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </div>
    </q-card-section>

    <q-card-section v-if="initialLoadDone && filters.length > 0 && !isTrulyEmpty" class="q-py-md x-table-server-filters">
      <div class="row q-col-gutter-md">
        <!-- En el telefono los filtros de mas se pliegan (v-show: conservan lo elegido). -->
        <div v-for="filter in filters" v-show="!isFilterHidden(filter)" :key="filter.name" :class="filter.class">
          <x-input
            v-if="filter.type === 'input'"
            v-model="filter.value"
            :label="filter.label"
            debounce="750"
            @update:model-value="filterData"
          />

          <!--
          | El filtro de período es un componente compartido con XcTable. Antes era un bloque
          | copiado en los dos, y acá además llevaba `filter.class` DOS veces (la columna de
          | afuera y otra adentro), así que quedaba más angosto de lo que la fila le daba.
          -->
          <x-period-filter-inline
            v-if="filter.name === 'period'"
            :model-value="filter"
            :options="filter.options"
            :label="filter.label"
            @update:model-value="(v) => onPeriodChange(filter, v)"
          />

          <x-select
            v-else-if="filter.type === 'select'"
            v-model="filter.value"
            :label="filter.label"
            :options="filter.options"
            :disable="filter.disabled"
            :loading="filter.loading"
            :filter-local="filter.filterLocal"
            :include-all-option="
              filter.hasOwnProperty('includeAllOption') ? filter.includeAllOption : false
            "
            :placeholder="filter.placeholder || undefined"
            :stack-label="!!filter.placeholder"
            @update:model-value="onFilterChange(filter)"
          />

          <x-tree-select
            v-else-if="filter.type === 'tree-select'"
            v-model="filter.value"
            :label="filter.label"
            :options="filter.options"
            :disable="filter.disabled"
            :loading="filter.loading"
            :is-classic="false"
            :with-filter="filter.withFilter !== false"
            :multiple="filter.multiple || false"
            :only-leaf-selectable="filter.onlyLeafSelectable || false"
            :option-value="filter.optionValue || 'id'"
            :option-label="filter.optionLabel || 'label'"
            :option-children="filter.optionChildren || 'children'"
            @update:model-value="onFilterChange(filter)"
          />

          <!--
          | Botones con su cantidad: la opción elegida queda marcada con el color de marca. Con
          | `variant: 'pill'` (opcional) son píldoras y la elegida va en oscuro.
          -->
          <div
            v-else-if="filter.type === 'buttons'"
            class="x-table-filter-buttons"
            :class="{ 'x-table-filter-buttons--pill': filter.variant === 'pill' }"
            role="group"
            :aria-label="filter.label || undefined"
          >
            <button
              v-for="option in visibleButtonOptions(filter)"
              :key="option.id"
              type="button"
              class="x-table-filter-buttons__btn"
              :class="{ 'x-table-filter-buttons__btn--on': filter.value === option.id }"
              :aria-pressed="filter.value === option.id"
              @click="selectButtonFilter(filter, option.id)"
            >
              <span
                v-if="option.color"
                class="x-table-filter-buttons__dot"
                :style="{ background: option.color }"
              />
              {{ option.name }}
              <span
                v-if="option.count !== undefined && option.count !== null"
                class="x-table-filter-buttons__count"
              >{{ option.count }}</span>
            </button>
          </div>
        </div>
      </div>

      <div v-if="foldedFilters.length" class="x-table-server-filters__more">
        <q-btn
          flat
          no-caps
          color="primary"
          :aria-expanded="filtersOpen ? 'true' : 'false'"
          @click="filtersOpen = !filtersOpen"
        >
          <q-icon :name="ic('filters')" size="16px" class="q-mr-sm" />
          {{ filtersOpen ? 'Ocultar filtros' : `Más filtros (${foldedFilters.length})` }}
        </q-btn>
        <span v-if="!filtersOpen && foldedChangedCount" class="x-table-server-filters__on">
          {{ foldedChangedCount }} en uso
        </span>
        <q-space />
        <q-btn v-if="hasActiveFilters" flat no-caps @click="clearFilters">Limpiar</q-btn>
      </div>
    </q-card-section>

    <!-- MOBILE HEADER (mismo estilo que thead de la tabla) -->
    <div v-if="initialLoadDone && isMobileView && !isEmpty && !error" class="x-table-mobile-header">
      <div class="text-caption">
        {{ pagination.rowsNumber }} registro{{ pagination.rowsNumber !== 1 ? 's' : '' }}
      </div>
    </div>

    <!-- Ante un error de carga NO se renderiza la tabla ni su empty-state:
         solo se muestra la tarjeta de error (evita apilar "sin resultados" + error). -->
    <q-table
      v-if="initialLoadDone && !error"
      :rows="rows"
      :columns="columns"
      row-key="id"
      dense
      v-model:pagination="pagination"
      :rows-per-page-options="pagination.pageSizes"
      :hide-header="isMobileView || isEmpty"
      :hide-pagination="isEmpty"
      @request="onRequest"
    >
      <!-- Header: agrega checkbox de seleccion masiva y/o hueco del chevron al inicio -->
      <template v-if="(isSelectable || expandable) && !isMobileView" v-slot:header="props">
        <q-tr :props="props">
          <q-th v-if="isSelectable" auto-width class="x-table-select-cell">
            <q-checkbox
              :model-value="allVisibleSelected"
              :indeterminate-value="someVisibleSelected"
              dense
              size="sm"
              @update:model-value="toggleAllVisible"
            />
          </q-th>
          <!-- El chevron no tiene encabezado: la columna existe solo para alinear. -->
          <q-th v-if="expandable" auto-width class="x-table-expand-cell" />
          <q-th v-for="col in props.cols" :key="col.name" :props="props">
            {{ col.label }}
          </q-th>
        </q-tr>
      </template>

      <!-- Body: agrega checkbox por fila + clase "selected" + chevron de detalle -->
      <template v-if="(isSelectable || expandable) && !isMobileView" v-slot:body="props">
        <q-tr :props="props"
              :class="[{ 'x-table-row--selected': selectedRows.includes(props.row.id), 'x-table-row--expanded': expandable && isExpanded(props.row.id) }, props.row._row_class]">
          <q-td v-if="isSelectable" auto-width class="x-table-select-cell">
            <q-checkbox
              :model-value="selectedRows.includes(props.row.id)"
              dense
              size="sm"
              @update:model-value="toggleRow(props.row.id)"
            />
          </q-td>
          <q-td v-if="expandable" auto-width class="x-table-expand-cell">
            <q-btn
              flat
              round
              dense
              size="sm"
              :icon="isExpanded(props.row.id) ? ic('expand') : ic('next')"
              :aria-expanded="isExpanded(props.row.id)"
              @click="toggleExpand(props.row.id)"
            />
          </q-td>
          <q-td v-for="col in props.cols" :key="col.name" :props="props">
            <template v-if="col.name === 'actions'">
              <div class="x-table-actions-cell">
                <template v-for="(action, idx) in (Array.isArray(props.row.actions) ? props.row.actions.filter(Boolean) : [])" :key="idx">
                  <q-btn
                    v-if="action.type === 'group' && Array.isArray(action.buttons) && action.buttons.length > 0"
                    flat round dense no-caps :size="action.size" :icon="ic(action.icon)"
                  >
                    <q-menu auto-close>
                      <q-list>
                        <template v-for="(subBtn, j) in (action.buttons || []).filter(Boolean)" :key="j">
                          <q-separator v-if="subBtn.type === 'separator'" />
                          <q-item v-else clickable @click="performAction(subBtn, props.row)">
                            <q-item-section avatar style="min-width: 32px !important">
                              <q-icon :name="ic(subBtn.icon)" size="20px" :color="subBtn.color" />
                            </q-item-section>
                            <q-item-section>
                              <div class="x-menu-item-label" :title="subBtn.label">{{ subBtn.label }}</div>
                            </q-item-section>
                          </q-item>
                        </template>
                      </q-list>
                    </q-menu>
                  </q-btn>
                  <q-btn v-else :icon="ic(action.icon)" :color="action.color" :disable="action.disable"
                    :size="action.size" flat round dense @click="performAction(action, props.row)" />
                </template>
              </div>
            </template>
            <template v-else>
              <x-cell-column-renderer :cell="col.value" :row="props.row" @refresh="fetchData" @loading="val => loading = val" @cell-action="(a) => performAction({ action: a }, props.row)" />
            </template>
          </q-td>
        </q-tr>
        <!--
          La fila del detalle. Ocupa el ancho entero y la llena el consumidor; este
          componente no sabe que va adentro.

          `v-if` y no `v-show`: lo de adentro suele pedir datos al montarse, y con
          `v-show` las filas cerradas los pedirian todas al dibujar la pagina.
        -->
        <q-tr v-if="expandable && isExpanded(props.row.id)" :props="props" class="x-table-row--detail">
          <q-td :colspan="expandedColspan(props.cols)">
            <slot name="expanded-row" :row="props.row" />
          </q-td>
        </q-tr>
      </template>

      <!-- MOBILE VIEW: Vista compacta con una sola fila -->
      <template v-if="isMobileView" v-slot:body="props">
        <q-tr
          class="cursor-pointer x-table-mobile-row"
          :class="props.row._row_class"
          :props="props"
          @click="openMobileActions(props.row)"
        >
          <q-td colspan="100%" class="q-py-sm">
            <!-- Fila = 2 columnas: datos (ancho auto) + chevron (30px, centrado vertical).
                 Toda la fila abre el menu; el chevron es solo pista visual. -->
            <div class="x-table-mobile-row__content" :class="{ 'x-table-mobile-row__content--title': mobileConfig.highlightTitle }">
              <div v-if="mobileImageField" class="x-table-mobile-row__image">
                <x-cell-renderer :cell="props.row[mobileImageField]" />
              </div>
              <div class="x-table-mobile-row__data">
                <!-- TOP: ancho completo (opcional). Para campos anchos como correo/nombre. -->
                <div v-if="mobileTopFields.length" class="x-table-mobile-row__top">
                  <template v-for="(field, idx) in mobileTopFields" :key="'t' + idx">
                    <div class="ellipsis" :class="`text-${field.align || 'left'}`">
                      <x-cell-renderer :cell="getMobileFieldValue(props.row, field)" />
                    </div>
                  </template>
                </div>
                <!-- MEDIO: izquierda / derecha -->
                <div class="x-table-mobile-row__middle">
                  <!-- Columna izquierda (ancho configurable, mismo para todas las filas) -->
                  <div class="x-table-mobile-row__left" :style="{ flexBasis: mobileRestFields.length ? '36%' : mobileLeftWidth }">
                    <template v-for="(field, idx) in filledFields(mobileLeftFields, props.row)" :key="idx">
                      <div class="ellipsis" :class="`text-${field.align || 'left'}`">
                        <span v-if="field.withLabel" class="x-table-mobile-label">{{ field.label }}</span>
                        <x-cell-renderer :cell="getMobileFieldValue(props.row, field)" />
                      </div>
                    </template>
                  </div>
                  <!-- Tablet: los datos que siguen, con su etiqueta. -->
                  <div v-if="mobileRestFields.length" class="x-table-mobile-row__rest">
                    <div v-for="field in mobileRestFields" :key="field.field" class="x-table-mobile-row__rest-item">
                      <div class="x-table-mobile-label ellipsis">{{ field.label }}</div>
                      <div class="ellipsis"><x-cell-renderer :cell="props.row[field.field]" /></div>
                    </div>
                  </div>
                  <!-- Columna derecha (toma el resto, mismo para todas las filas) -->
                  <div class="x-table-mobile-row__right">
                    <template v-for="(field, idx) in filledFields(mobileRightFields, props.row)" :key="idx">
                      <div
                        class="ellipsis"
                        :class="`text-${field.align || 'right'}`"
                        :style="field.truncate ? { maxWidth: field.truncate + 'px' } : {}"
                      >
                        <span v-if="field.withLabel" class="x-table-mobile-label">{{ field.label }}</span>
                        <x-cell-renderer :cell="getMobileFieldValue(props.row, field)" />
                      </div>
                    </template>
                  </div>
                </div>
                <!-- BOTTOM: ancho completo (opcional). -->
                <div v-if="mobileBottomFields.length" class="x-table-mobile-row__bottom">
                  <template v-for="(field, idx) in mobileBottomFields" :key="'b' + idx">
                    <div class="ellipsis" :class="`text-${field.align || 'left'}`">
                      <x-cell-renderer :cell="getMobileFieldValue(props.row, field)" />
                    </div>
                  </template>
                </div>
              </div>
              <!-- Chevron: pista de "fila tocable". 30px, centrado verticalmente. -->
              <div class="x-table-mobile-row__action">
                <q-icon size="1.25em" :name="ic('next')" color="grey-6" />
              </div>
            </div>
          </q-td>
        </q-tr>
      </template>

      <!-- DESKTOP VIEW: Renderizado normal -->
      <template v-else v-slot:body-cell="props">
        <q-td :props="props" :class="props.row._row_class">
          <x-cell-column-renderer :cell="props.value" :row="props.row" @refresh="fetchData" @loading="val => loading = val" @cell-action="(a) => performAction({ action: a }, props.row)" />
        </q-td>
      </template>

      <template v-if="!isMobileView" v-slot:body-cell-actions="props">
        <q-td :props="props">
          <template v-for="(action, idx) in (props.row.actions || []).filter(Boolean)" :key="idx">
            <q-btn
              v-if="
                action.type === 'group' &&
                Array.isArray(action.buttons) &&
                action.buttons.length > 0
              "
              flat
              round
              no-caps
              :size="action.size"
              :icon="ic(action.icon)"
            >
              <q-menu auto-close>
                <q-list>
                  <template v-for="(subBtn, j) in (action.buttons || []).filter(Boolean)" :key="j">
                    <q-separator v-if="subBtn.type === 'separator'" />
                    <q-item v-else clickable @click="performAction(subBtn, props.row)">
                      <q-item-section avatar style="min-width: 32px !important">
                        <q-icon :name="ic(subBtn.icon)" size="20px" :color="subBtn.color" />
                      </q-item-section>
                      <q-item-section>
                        <div class="x-menu-item-label" :title="subBtn.label">
                          {{ subBtn.label }}
                        </div>
                      </q-item-section>
                    </q-item>
                  </template>
                </q-list>
              </q-menu>
            </q-btn>

            <q-btn
              v-else
              :icon="ic(action.icon)"
              :label="action.label"
              :color="action.color"
              :disable="action.disable"
              :size="action.size"
              :title="action.tooltip"
              flat
              round
              @click="performAction(action, props.row)"
            />
          </template>
        </q-td>
      </template>

      <!--
        Empty state contextual (ver isSourceEmpty):
          - scope base CON datos  -> slot #no-results (default: "Ningun resultado" + Limpiar filtros)
          - scope base SIN datos  -> slot #no-data    (default: "Sin registros" + CTA de la pagina)
      -->
      <template v-slot:no-data>
        <div v-if="!loading" class="x-table-empty-state">
          <template v-if="!isSourceEmpty">
            <slot name="no-results" :clear-filters="clearFilters" :has-active-filters="hasActiveFilters">
              <q-icon :name="ic('search')" size="48px" class="x-table-empty-state__icon" />
              <div class="x-table-empty-state__title">No se encontraron resultados</div>
              <!-- «Limpiar filtros» solo si el usuario cambio alguno: con los de fabrica no hay nada que limpiar. -->
              <div class="x-table-empty-state__subtitle">
                {{ hasActiveFilters
                  ? 'Intenta ajustar los filtros aplicados o limpiarlos para volver a la vista inicial.'
                  : 'No hay registros en esta vista. Cambia los filtros para ver otros.' }}
              </div>
              <x-button v-if="hasActiveFilters"
                        label="Limpiar filtros"
                        :icon="ic('filter-clear')"
                        color="primary"
                        outline
                        class="q-mt-md"
                        @click="clearFilters" />
            </slot>
          </template>
          <template v-else>
            <slot name="no-data" :new-action="newActionButton" :perform-action="performHeaderAction">
              <q-icon :name="ic(noDataIcon)" size="48px" class="x-table-empty-state__icon" />
              <div class="x-table-empty-state__title">{{ noDataLabel }}</div>
              <div class="x-table-empty-state__subtitle">{{ noDataSubtitle }}</div>

              <!--
                CTA por defecto: si el backend expone un boton action='new' en
                headerButtons, lo reusamos como llamada-a-la-accion del empty
                state. Asi cualquier tabla con accion de creacion permite al
                usuario crear el primer registro sin que el consumidor tenga
                que cablear un slot custom.
              -->
              <!--
                Solo cuando el header esta OCULTO (hideHeaderWhenEmpty): con el header a
                la vista el boton "nuevo" ya esta arriba, y repetirlo en el centro lo
                mostraba dos veces.
              -->
              <q-btn
                v-if="newActionButton && isTrulyEmpty"
                :color="newActionButton.color || 'primary'"
                unelevated
                no-caps
                class="q-mt-md"
                @click="performHeaderAction(newActionButton)"
              >
                <q-icon :name="ic(newActionButton.icon)" size="16px" class="q-mr-sm" />
                {{ newActionButton.label }}
              </q-btn>
            </slot>
          </template>
        </div>
      </template>
    </q-table>

    <!-- Mobile Actions Menu (Bottom Sheet) -->
    <x-mobile-menu-action v-model="showMobileActions">
      <mobile-link-title
        :text-left="getDisplayText(selectedRow, mobileConfig.titleField)"
        :text-right="getDisplayText(selectedRow, mobileConfig.subtitleField)"
      />

      <!-- Todos los datos de la fila: en la tarjeta entran solo los principales. -->
      <div v-if="selectedDetails.length > 1" class="x-table-mobile-details">
        <div v-for="d in selectedDetails" :key="d.name" class="x-table-mobile-details__item">
          <div class="x-table-mobile-label">{{ d.label }}</div>
          <x-cell-renderer :cell="d.cell" />
        </div>
      </div>
      <!-- Botones directos (sin menú) en horizontal -->
      <q-item v-if="getDirectActions(selectedRow).length > 0">
        <q-item-section>
          <div class="row q-gutter-sm justify-center">
            <q-btn
              v-for="(action, idx) in getDirectActions(selectedRow)"
              :key="'direct-' + idx"
              :icon="ic(action.icon)"
              :color="action.color || 'grey-8'"
              :title="action.label"
              flat
              round
              size="md"
              @click="performMobileAction(action)"
            />
          </div>
        </q-item-section>
      </q-item>

      <!-- Separador si hay ambos tipos -->
      <q-separator v-if="getDirectActions(selectedRow).length > 0 && getGroupActions(selectedRow).length > 0" />

      <!-- Acciones de menú/grupo como lista vertical -->
      <q-item
        v-for="(action, idx) in getGroupActions(selectedRow)"
        :key="'group-' + idx"
        clickable
        v-ripple
        @click="performMobileAction(action)"
      >
        <q-item-section avatar style="min-width: 40px">
          <q-icon :name="ic(action.icon)" :color="action.color || 'grey-8'" />
        </q-item-section>
        <q-item-section>{{ action.label }}</q-item-section>
      </q-item>
    </x-mobile-menu-action>

    <q-card-section v-if="error" class="x-table-error-state">
      <q-icon :name="ic('danger')"
              size="48px"
              class="x-table-error-state__icon" />
      <div class="x-table-error-state__title">No se pudieron cargar los datos</div>
      <div class="x-table-error-state__subtitle">{{ error }}</div>
      <x-button label="Reintentar"
                :icon="ic('refresh')"
                color="primary"
                unelevated
                class="q-mt-md"
                @click="fetchColumnsAndData" />
    </q-card-section>

    <x-dialog-delete
      ref="refDialogDeleteForm"
      :resource="resource"
      :record-id="recordDeleteId"
      action="delete"
      @success="successDelete"
    />

    <x-dialog-active
      ref="refDialogActiveForm"
      :resource="resource"
      :record-id="recordActiveId"
      action="active"
      @success="successActive"
    />

    <!-- Dialogo de confirmacion para bulk actions (cuando bulkAction.confirm esta definido) -->
    <x-dialog
      v-model="showBulkConfirm"
      :title="bulkConfirmTitle"
      width="440px"
      show-button-close
      @action-button-close="showBulkConfirm = false"
    >
      <template #content>
        <div class="text-body2" style="color: #344054;">
          {{ bulkConfirmMessage }}
        </div>
      </template>

      <template #action-buttons>
        <x-button flat label="Cancelar" @click="showBulkConfirm = false" />
        <x-button unelevated
                  :color="bulkConfirmColor"
                  :label="bulkConfirmLabel"
                  @click="confirmBulkAction" />
      </template>
    </x-dialog>

    <!-- Exportar: selección de columnas (desacoplada de las visibles) -->
    <x-dialog
      v-model="showExportDialog"
      :title="exportDialogTitle"
      width="420px"
      show-button-close
      @action-button-close="showExportDialog = false"
    >
      <template #content>
        <div class="relative-position">
        <q-inner-loading :showing="exporting"
                         :label="exportFormat === 'pdf' ? 'Generando PDF…' : 'Generando Excel…'"
                         color="primary" style="z-index: 10;" />

        <!-- Selector de formato: solo si el backend declara mas de uno. -->
        <div v-if="hasFormatChoice" class="q-mb-sm">
          <q-btn-toggle
            v-model="exportFormat"
            :options="formatOptions"
            unelevated dense no-caps
            toggle-color="primary"
            color="grey-3"
            text-color="grey-8"
            spread
          />
        </div>

        <div class="row items-center justify-between q-mb-xs">
          <q-checkbox
            :model-value="exportAllChecked"
            label="Seleccionar todas"
            dense
            @update:model-value="toggleExportAll"
          />
          <x-button flat dense label="Solo visibles" @click="exportOnlyVisible" />
        </div>
        <div class="text-caption text-grey-6 q-mb-xs">
          Arrastra <q-icon :name="ic('drag')" size="14px" /> para ordenar cómo salen en el archivo.
        </div>
        <q-separator class="q-mb-sm" />
        <div style="max-height: 320px; overflow-y: auto;">
          <x-dnd v-model="exportColumnItems" item-key="value" handle=".x-export-drag">
            <template #item="{ element }">
              <div class="row items-center no-wrap q-py-xs">
                <q-icon :name="ic('drag')" size="18px"
                        class="x-export-drag text-grey-5 q-mr-xs" style="cursor: move;" />
                <q-checkbox v-model="element.checked" dense />
                <span class="q-ml-sm">{{ element.label }}</span>
              </div>
            </template>
          </x-dnd>
        </div>
        <div v-if="!exportSelectedColumns.length" class="text-caption text-negative q-mt-xs">
          Selecciona al menos una columna.
        </div>
        </div>
      </template>

      <template #action-buttons>
        <x-button flat label="Cancelar" :disable="exporting" @click="showExportDialog = false" />
        <x-button unelevated color="primary" label="Exportar"
                  :loading="exporting"
                  :disable="exporting || !exportSelectedColumns.length" @click="confirmExport" />
      </template>
    </x-dialog>
  </q-card>
</template>

<style>
.x-table-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.column-visibility-menu .q-list::-webkit-scrollbar {
  width: 4px;
}
.column-visibility-menu .q-list::-webkit-scrollbar-track {
  background: transparent;
}
.column-visibility-menu .q-list::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.15);
  border-radius: 3px;
}
.column-visibility-menu .q-list::-webkit-scrollbar-thumb:hover {
  background: rgba(0, 0, 0, 0.25);
}
</style>
