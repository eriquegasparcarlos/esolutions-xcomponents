# XTableServer

Componente de tabla con paginacion del lado del servidor, filtros dinamicos, acciones y soporte responsive para movil.

## Instalacion

```vue
<script setup>
import XTableServer from '@/components/XTableServer/XTableServer.vue'
</script>
```

## Props

| Prop | Tipo | Default | Descripcion |
|------|------|---------|-------------|
| `resource` | `String` | *required* | Ruta base del recurso API (ej: `'users'`, `'documents'`) |
| `hideHeaderWhenEmpty` | `Boolean` | `false` | Oculta titulo, botones y filtros cuando la tabla esta vacia *de origen* (sin registros y sin filtros activos) y deja el boton "nuevo" en el centro. Apagado por defecto desde v2.33.0: la tabla vacia conserva su header y sus acciones. Ver **Tabla vacia**. |
| `mobileBreakpoint` | `String \| Number` | `'md'` | Ancho por debajo del cual se dibujan TARJETAS. Breakpoint de Quasar (`'sm'`/`'md'`/`'lg'`/`'xl'`) o px |
| `expandable` | `Boolean` | `false` | Agrega una columna de chevron: cada fila se abre y muestra debajo el slot `#expanded-row`. Ver **Filas expandibles**. |

## Tabla vacia

Una tabla sin registros conserva su titulo, sus botones y sus filtros, y dice "No hay registros" en el cuerpo. Asi no se pierden las acciones del header que no son "nuevo" (importar, opciones, un menu de grupo) ni cambia la pantalla que el usuario conoce.

Con `hide-header-when-empty` se vuelve al comportamiento anterior a v2.33.0: si la tabla esta vacia *de origen* (el backend lo informa en `meta.unfiltered_total`), se ocultan header y filtros y el empty-state muestra en el centro el boton `action: 'new'` de `headerButtons`. Ese boton central solo aparece en ese modo: con el header a la vista ya esta arriba.

```vue
<x-table-server resource="/api/items" hide-header-when-empty />
```

El slot `#no-data` sigue recibiendo `newAction` y `performAction` para armar un empty-state propio.

### «No hay registros» o «No se encontraron resultados»

Con `meta.unfiltered_total` (el total sin los filtros del usuario) la tabla sabe si esta vacia de origen («No hay registros») o si los filtros no alcanzan nada («No se encontraron resultados»). Sin ese dato lo adivina: vacia de origen si el usuario no cambio ningun filtro.

Desde v2.37.4 un filtro cuenta como puesto solo si el usuario lo cambio de como llego del backend (su `value`, `default`, fechas o meses de fabrica), no por tener valor: un select que nace en «Por hacer» o el periodo del mes no son filtros puestos. Por eso «Limpiar filtros» aparece solo cuando hay algo que limpiar, y al usarlo cada filtro vuelve a sus valores de fabrica (hasta v2.37.3 quedaban vacios, y el backend los volvia a leer como su default: el boton no cambiaba nada). El slot `#no-results` recibe `clearFilters` y `hasActiveFilters`.

## Eventos

| Evento | Payload | Descripcion |
|--------|---------|-------------|
| `actions` | `{ action, id, url }` | Emitido cuando se ejecuta una accion personalizada |
| `export-file` | `{ format, title, filename, fetch }` | El usuario exporto en un formato que no se descarga (p. ej. PDF). Ver **Exportar en varios formatos**. |

## Metodos Expuestos

```javascript
const tableRef = ref(null)

// Recargar datos con filtros actuales
tableRef.value.filterData()

// Reconsultar init-data-table completo (titulo, columnas, filtros y headerButtons
// incluidos) ademas de las filas. Usar cuando una accion fuera de la tabla cambia la
// condicion de negocio de un boton del header (ej. activar/desactivar una fila cambia
// cuantas filas activas hay, y eso decide si un boton debe mostrarse).
tableRef.value.fetchColumnsAndData()
```

## Exportar en varios formatos (v2.25.0)

El dialogo de exportar pregunta **que columnas** y, si el backend lo declara,
tambien **en que formato**. Asi no hacen falta dos botones en el header.

El backend anade `exportFormats` a la respuesta de `init-data-table`:

```json
{ "exportFormats": ["xlsx", "pdf"] }
```

- Con **un** formato (o sin la clave) no se dibuja el selector: la tabla se
  comporta igual que siempre y baja el Excel.
- Con **varios**, el usuario elige, y el formato viaja en el body de
  `POST {resource}/export` como `format`.

El **Excel se descarga solo**. Cualquier otro formato se entrega a la pagina por
el evento `export-file`, porque un PDF normalmente se quiere **ver**, no bajar:

| Campo | Descripcion |
|-------|-------------|
| `format` | el elegido en el dialogo (`'pdf'`, ...) |
| `title` | el `tableTitle` del backend |
| `filename` | nombre sugerido |
| `fetch()` | promesa que resuelve el `Blob`, ya con las columnas y filtros elegidos |

```vue
<x-table-server :resource="resource" @export-file="onExportFile" />
<x-pdf-preview ref="pdfRef" />
```

```javascript
const onExportFile = ({ format, title, filename, fetch }) => {
  if (format !== 'pdf') return
  pdfRef.value?.open({ title, filename, fetcher: fetch })
}
```

Si nadie escucha `export-file`, el archivo se descarga: nunca queda en nada.

> El visor **no** se monta dentro de la tabla a proposito. `XPdfPreview` depende
> de peers **opcionales** (`@embedpdf/vue-pdf-viewer`) y hay
> proyectos que usan esta tabla sin tenerlos instalados; importarlo desde aqui
> los volveria obligatorios para todos.

## Uso Basico

```vue
<template>
  <XTableServer
    ref="tableRef"
    resource="users"
    @actions="handleAction"
  />
</template>

<script setup>
import { ref } from 'vue'

const tableRef = ref(null)

function handleAction({ action, id, url }) {
  if (action === 'edit') {
    // Abrir modal de edicion
  }
}
</script>
```

## Configuracion Backend

El componente espera que el backend implemente los siguientes endpoints:

### GET `/{resource}/init-data-table`

Retorna la configuracion inicial de la tabla.

```json
{
  "pageTitle": "Usuarios",
  "tableTitle": "Lista de usuarios",
  "tableName": "users",
  "pagination": {
    "perPage": 10,
    "sortBy": "created_at",
    "descending": true,
    "pageSizes": [5, 10, 20, 50]
  },
  "columns": [
    {
      "name": "id",
      "label": "ID",
      "align": "left",
      "visible": true,
      "sortable": true,
      "locked": false
    },
    {
      "name": "name",
      "label": "Nombre",
      "align": "left",
      "visible": true,
      "sortable": true,
      "locked": false
    }
  ],
  "visibleColumns": ["id", "name", "email", "actions"],
  "filters": [...],
  "headerButtons": [...],
  "mobileConfig": {...}
}
```

### POST `/{resource}/records`

Retorna los datos paginados.

```json
// Request
{
  "tableName": "users",
  "page": 1,
  "rowsPerPage": 10,
  "sortBy": "created_at",
  "descending": true,
  "filters": [...]
}

// Response
{
  "data": [...],
  "meta": {
    "total": 100,
    "per_page": 10,
    "sort_by": "created_at",
    "descending": true
  }
}
```

## Cuando aparece la vista de tarjetas

Cuando la **ventana** mide menos que `mobileBreakpoint`. Por defecto `'md'`, o sea
**< 1024 px**.

> Hasta v2.37 bastaba ademas con que el equipo fuera movil (`$q.platform.is.mobile`): un iPad
> acostado (1180 px) mostraba tarjetas con cuatro datos donde entra la tabla entera.

```vue
<!-- el corte por defecto: tarjetas bajo 1024 px -->
<x-table-server resource="documents" />

<!-- una tabla ancha que necesita mas sitio -->
<x-table-server resource="documents" mobile-breakpoint="lg" />

<!-- o un ancho exacto -->
<x-table-server resource="documents" :mobile-breakpoint="1180" />
```

Se mide la **ventana**, no la tabla: un drawer abierto le resta ancho real sin
que el breakpoint se entere. Si la tabla convive con un drawer fijo, sube el
numero por lo que ocupe.

> Hasta v2.23.0 el corte estaba fijo en `'lg'` (< 1440 px), que dejaba en
> tarjetas a los portatiles de 1366 y 1440 — la mayoria. Para conservar ese
> comportamiento: `mobile-breakpoint="lg"`.

## Configuracion Mobile (mobileConfig)

Para personalizar la vista movil desde el backend, incluye `mobileConfig` en la respuesta de `init-data-table`:

```php
// En tu DataTable PHP
public function initDataTable(): array
{
    return [
        // ... otras configuraciones ...
        
        'mobileConfig' => [
            'enabled' => true,
            'titleField' => 'name',      // Campo para titulo del bottom sheet
            'subtitleField' => 'email',  // Campo para subtitulo del bottom sheet
            'primaryFields' => [
                // Campos que se muestran en la fila compacta movil
                [
                    'field' => 'id',
                    'label' => 'ID',
                    'position' => 'left',    // 'left' o 'right'
                ],
                [
                    'field' => 'name',
                    'label' => 'Nombre',
                    'position' => 'left',
                ],
                [
                    'field' => 'email',
                    'label' => 'Email',
                    'position' => 'right',
                    'truncate' => 150,       // Opcional: max-width en px
                ],
                [
                    'field' => 'status',
                    'label' => 'Estado',
                    'position' => 'right',
                ],
            ],
        ],
    ];
}
```

### Estructura de mobileConfig

| Campo | Tipo | Descripcion |
|-------|------|-------------|
| `enabled` | `Boolean` | Habilita la configuracion personalizada |
| `titleField` | `String` | Nombre del campo a mostrar como titulo en el bottom sheet |
| `subtitleField` | `String` | Nombre del campo a mostrar como subtitulo en el bottom sheet |
| `primaryFields` | `Array` | Lista de campos a mostrar en la vista compacta (fila izquierda/derecha) |
| `topFields` | `Array` | Opcional: campos a mostrar en una seccion a **ancho completo ARRIBA** de la fila left/right. Util para campos largos (correo, direccion) que en columna desbordarian. Cada item: `{ field, align? }` |
| `bottomFields` | `Array` | Opcional: igual que `topFields` pero en una seccion a ancho completo **DEBAJO**. Cada item: `{ field, align? }` |

Sin `topFields`/`bottomFields`, la tarjeta se ve igual que antes (solo left/right) — el cambio es retrocompatible.

### Estructura de primaryFields

| Campo | Tipo | Descripcion |
|-------|------|-------------|
| `field` | `String` | Nombre del campo (debe coincidir con una columna) |
| `label` | `String` | Etiqueta del campo |
| `position` | `String` | Posicion en la fila: `'left'` o `'right'` |
| `truncate` | `Number` | Opcional: max-width en pixeles para truncar texto |

### Comportamiento Automatico

Si **no** se envia `mobileConfig` desde el backend, el componente genera una configuracion automatica:

- Elige las columnas por lo que son (`mobileFields.js`), no por su posicion:
  - la foto o el avatar, a la izquierda de la fila;
  - el titulo: el nombre, si adelante hay un codigo; si no, la primera columna;
  - debajo del titulo, las dos que siguen;
  - a la derecha, el importe y el estado (los dos, si son dos: el del pago y el del documento).
- Desde 600 px la fila muestra ademas hasta cuatro columnas mas, con su etiqueta.
- Lo que no entra se ve completo al tocar la fila, aunque no tenga acciones.

Hasta v2.37 eran las cuatro primeras columnas: un catalogo con foto y codigo adelante salia sin el nombre, y un
comprobante sin su estado. `XTable` usa las mismas reglas.

## Clase por fila (`_row_class`)

Cada registro puede traer un campo especial **`_row_class`** que XTableServer
aplica como clase CSS a su fila (`<q-tr>`), tanto en escritorio como en móvil.
Sirve para resaltar/atenuar filas según su estado (inhabilitado, vencido, etc.)
sin agregar columnas.

El backend lo incluye en cada record; el valor es el nombre de una clase CSS
que **define el proyecto consumidor** (XTableServer solo la aplica):

```json
{
  "id": 12,
  "name": "Producto X",
  "_row_class": "x-row-inactive"
}
```

```css
/* en el proyecto consumidor */
.x-row-inactive { opacity: .55; }
```

Si un registro no trae `_row_class`, la fila se muestra normal. No colisiona con
el resaltado interno de selección (`x-table-row--selected`).

## Filtros

Los filtros se configuran en el backend:

```php
'filters' => [
    [
        'name' => 'status',
        'label' => 'Estado',
        'type' => 'select',           // 'select', 'input', 'tree-select', 'buttons'
        'options' => [...],
        'default' => 'all',
        'includeAllOption' => true,
        'class' => 'col-12 col-md-3',
    ],
    [
        'name' => 'category',
        'label' => 'Categoria',
        'type' => 'select',
        'dependsOn' => 'status',      // Filtro dependiente
        'remote' => [
            'url' => '/api/categories',
            'method' => 'post',
            'params' => ['status_id' => '$parent'],
        ],
    ],
]
```

### Filtro de botones (`type: 'buttons'`)

Las opciones a la vista, cada una con su cantidad: los pasos de un proceso o los estados
de una lista de trabajo ("Pendientes 3", "En proceso 1", "Listos 2"). Se dibuja en la
misma fila que el buscador, a su altura, y la opción elegida queda con el color de marca.
Siempre hay una elegida (la de `default`); tocar la elegida no hace nada.

```php
// esolutions/datatable >= 2.5
Filter::makeInput('input', 'Buscar', 'col-24 col-md-7'),
Filter::makeButtons('status', 'Estado', [
    ['id' => 'pending', 'name' => 'Pendientes', 'count' => 3],
    ['id' => 'late', 'name' => 'Atrasados', 'color' => '#c10015', 'count' => 0, 'hideEmpty' => true],
    ['id' => 'ready', 'name' => 'Listos', 'color' => '#21ba45', 'count' => 2],
    ['id' => 'any', 'name' => 'Todos'],
], 'col-24 col-md-17'),
```

**Variante de píldoras (opcional, desde v2.38.0).** Con `variant: 'pill'` en el filtro
(`Filter::makeButtons(...)->variant('pill')`, esolutions/datatable >= 2.7) los botones se
dibujan como píldoras y la opción elegida va en tinta oscura, no con el color de marca. Sin
`variant` quedan como siempre.

| Clave de la opción | Para qué |
|---|---|
| `id`, `name` | El valor que viaja en `filters` y el texto del botón. |
| `color` | Un punto de color antes del texto (cualquier color CSS). |
| `count` | La cantidad a la derecha del texto. Sin `count`, no se muestra. |
| `hideEmpty` | La opción se ve solo con cantidad mayor que cero (o si es la elegida). |

**Las cantidades viajan en cada respuesta de registros**, no solo en la configuración
inicial, porque cambian con cada acción sobre las filas:

```json
{ "meta": { "filter_counts": { "status": { "pending": 3, "late": 1, "ready": 2 } } } }
```

La tabla las pone en sus botones en cada carga: la cantidad y las filas salen del mismo
pedido y no se contradicen. Una opción que no figura en `filter_counts` conserva la suya.

Usa `'any'` (no `'all'`) para la opción "Todos" si el backend trata `'all'` como "sin
filtro, usar el valor por defecto". `clearFilters()` lo devuelve a su `default`, y elegir
la opción por defecto no cuenta como filtro activo.

## Acciones de Fila

Las acciones se definen por fila en el backend:

```php
// En cada fila de data
'actions' => [
    [
        'action' => 'edit',
        'label' => 'Editar',
        'icon' => 'edit',
        'color' => 'primary',
    ],
    [
        'type' => 'group',
        'icon' => 'menu',
        'buttons' => [
            ['action' => 'view', 'label' => 'Ver', 'icon' => 'view'],
            ['type' => 'separator'],
            ['action' => 'delete', 'label' => 'Eliminar', 'icon' => 'delete', 'color' => 'negative'],
        ],
    ],
]
```

## Botones de Header

```php
'headerButtons' => [
    [
        'action' => 'create',
        'label' => 'Nuevo',
        'icon' => 'add',
        'color' => 'primary',
    ],
    [
        'action' => 'export',
        'icon' => 'download',
    ],
    [
        'action' => 'refresh',
        'icon' => 'refresh',
    ],
]
```

## Slots

| Slot | Ubicación | Uso |
|---|---|---|
| `#header-left` | A la **izquierda del título** de la tabla | Contenido contextual antes del título — típicamente un botón de volver (`← Título`). |
| `#header-buttons` | A la **derecha**, junto a los botones del header (refresh, columnas) | Botones extra del consumidor además de los `headerButtons` del backend. |
| `#expanded-row` | **Debajo de la fila**, al ancho de la tabla | El detalle de esa fila. Recibe `{ row }`. Requiere `expandable`. Ver **Filas expandibles**. |

Ejemplo — botón de volver a la izquierda del título:

```vue
<script setup>
import { ic } from '@esolutions/x-components/icons'
</script>

<template>
<x-table-server :resource="`servers/${id}/cron-jobs-table`" @actions="handleAction">
  <template #header-left>
    <q-btn flat round dense :icon="ic('prev')" color="primary" @click="goBack">
      <q-tooltip>Volver</q-tooltip>
    </q-btn>
  </template>
</x-table-server>
</template>
```

En vista móvil (sin header de tabla) el slot `#header-left` no se muestra.

## Filas expandibles (v2.37.0)

Con `expandable`, cada fila lleva un chevron al inicio y se abre mostrando debajo lo que el
consumidor ponga en `#expanded-row`. El slot recibe `{ row }` y ocupa el ancho de la tabla.

```vue
<x-table-server resource="payroll/runs/12/employees" expandable>
  <template #expanded-row="{ row }">
    <mis-documentos :employee-id="row.employee_id" />
  </template>
</x-table-server>
```

Qué conviene saber:

- **El detalle es del consumidor.** La tabla no sabe qué hay adentro ni lo pide al servidor:
  sólo decide quién está abierto. Lo de adentro se monta cuando la fila se abre (`v-if`, no
  `v-show`), así que un componente que pida datos al montarse no los pide hasta entonces.
- **Varias filas a la vez.** No es un acordeón: abrir una no cierra las otras.
- **Se combina con la selección masiva.** Si el backend declara `bulkActions`, la fila lleva
  checkbox y chevron, en ese orden.
- **Sólo en escritorio.** En la vista de tarjetas la fila ya es tocable y abre su menú de
  acciones; un segundo gesto sobre lo mismo competiría con el primero.
- **Los métodos expuestos** `collapseAll()` y `expandedRows` sirven para cerrar todo cuando
  el consumidor cambia de contexto y el detalle abierto ya no corresponde a lo que se ve.

## Vista Movil

Con la ventana por debajo de `mobileBreakpoint` (ver «Cuando aparece la vista de tarjetas»):

1. **Tabla compacta**: Las filas se muestran en formato compacto con campos izquierda/derecha
2. **Bottom Sheet**: Al hacer click en una fila, se abre un menu inferior con todas las acciones
3. **Sin header de tabla**: Se oculta el encabezado para ahorrar espacio
4. **Filtros plegados**: Por debajo de 600 px, con tres filtros o mas queda a la vista el buscador (o el primero) y los de
   botones; el resto se abre con «Filtros», que cuenta los que el usuario cambio

## Componentes Internos

- `XCellColumnRenderer.vue` - Renderiza celdas en vista desktop
- `XCellRenderer.vue` - Renderiza celdas en vista movil
- `XMobileMenuAction.vue` - Bottom sheet para acciones movil
- `MobileLinkAction.vue` - Item de accion en el bottom sheet
- `MobileLinkTitle.vue` - Titulo del bottom sheet

## Evento `loaded` (v2.6.7)

Emitido tras cada carga con la respuesta completa del backend (`{ data, meta }`).
Permite al consumidor leer totales/resúmenes de `meta` (p. ej. `meta.summary` en
el reporte de rentabilidad). Ejemplo: `<XTableServer @loaded="onLoaded" />`.
