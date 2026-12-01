# XSelect

Componente de seleccion que envuelve `QSelect` de Quasar con soporte para busqueda remota, filtrado local y opciones personalizadas.

## Instalacion

```vue
<script setup>
import XSelect from '@/components/XSelect/XSelect.vue'
</script>
```

## Props

| Prop | Tipo | Default | Descripcion |
|------|------|---------|-------------|
| `includeAllOption` | `Boolean` | `false` | Agrega opcion "Todos" al inicio |
| `isClassic` | `Boolean` | `false` | Usa label flotante dentro del select |
| `dense` | `Boolean` | `true` | Modo compacto |
| `error` | `String \| Array` | `null` | Mensaje de error de validacion. Acepta array (formato Laravel 422) y toma el primer mensaje. Se oculta al elegir una opcion y reaparece cuando cambia |
| `optionValue` | `String` | `'id'` | Propiedad para el valor de cada opcion |
| `optionLabel` | `String` | `'name'` | Propiedad para el label de cada opcion |
| `remoteUrl` | `String` | `null` | URL para busqueda remota |
| `filters` | `Object` | `{}` | Filtros adicionales para busqueda remota |
| `filterLocal` | `Boolean` | `false` | Habilita filtrado local de opciones |
| `showAddNewOption` | `Boolean` | `false` | Muestra opcion "Agregar nuevo" |
| `addNewLabel` | `String` | `'Agregar nuevo'` | Texto de la opcion agregar |
| `addNewIcon` | `String` | `'add_circle_outline'` | Icono de la opcion agregar |
| `addNewClass` | `String` | `'text-primary'` | Clase CSS de la opcion agregar |
| `minChars` | `Number` | `2` | Caracteres minimos para busqueda remota |
| `enforceMinChars` | `Boolean` | `true` | Forzar minimo de caracteres |
| `innerThrottleMs` | `Number` | `0` | Throttle interno en ms |
| `clearAfterSelect` | `Boolean` | `false` | Limpiar input despues de seleccionar |
| `preserveResults` | `Boolean` | `false` | Preservar resultados al cerrar |
| `keepInputAfterSelect` | `Boolean` | `false` | Mantener texto del input al seleccionar |
| `blurOnSelect` | `Boolean` | `true` | Quitar foco al seleccionar |
| `closeOnBlur` | `Boolean` | `true` | Cerrar dropdown al perder foco |

## Eventos

| Evento | Payload | Descripcion |
|--------|---------|-------------|
| `update:modelValue` | `any` | Valor seleccionado (v-model) |
| `click-new` | - | Click en opcion "Agregar nuevo" |
| `select` | `Object` | Objeto completo de la opcion seleccionada |
| `error` | `Error` | Error en busqueda remota |

## Metodos Expuestos

```javascript
const selectRef = ref(null)

// Enfocar el select
selectRef.value.focus()

// Mostrar/ocultar popup
selectRef.value.showPopup()
selectRef.value.hidePopup()

// Limpiar input
selectRef.value.clearInput()

// Reset completo
selectRef.value.reset()
```

## Uso Basico

```vue
<template>
  <XSelect
    v-model="selectedId"
    label="Seleccione una opcion"
    :options="opciones"
  />
</template>

<script setup>
const opciones = [
  { id: 1, name: 'Opcion 1' },
  { id: 2, name: 'Opcion 2' },
  { id: 3, name: 'Opcion 3' }
]
</script>
```

## Ejemplos

### Select con opcion "Todos"

```vue
<XSelect
  v-model="filtro"
  label="Estado"
  :options="estados"
  include-all-option
/>
```

### Select con filtrado local

```vue
<XSelect
  v-model="paisId"
  label="Pais"
  :options="paises"
  filter-local
  option-value="codigo"
  option-label="nombre"
/>
```

Las opciones filtradas conservan todos sus campos (además de `value` y `label`), así que un
slot `#option` propio puede leer lo que necesite:

```vue
<XSelect v-model="bancoId" :options="bancos" filter-local option-label="name">
  <template #option="scope">
    <q-item v-bind="scope.itemProps">
      <q-item-section avatar><img :src="scope.opt.logo_url" /></q-item-section>
      <q-item-section>{{ scope.opt.name }}</q-item-section>
    </q-item>
  </template>
</XSelect>
```

### Select con busqueda remota

```vue
<XSelect
  v-model="clienteId"
  label="Buscar cliente"
  remote-url="clientes/search"
  :min-chars="3"
  @select="handleClienteSelect"
/>
```

### Select con opcion "Agregar nuevo"

```vue
<XSelect
  v-model="categoriaId"
  label="Categoria"
  :options="categorias"
  show-add-new-option
  add-new-label="Crear categoria"
  @click-new="openCategoriaModal"
/>
```

### Select multiple

```vue
<XSelect
  v-model="tagsIds"
  label="Tags"
  :options="tags"
  multiple
  use-chips
/>
```

Con búsqueda (`filter-local` o `remote-url`) el múltiple sigue mostrando lo elegido: `hide-selected` y `fill-input`
solo se ponen al select simple (desde 2.36.1; antes escondían los chips y, al volver a hacer clic en una opción, se
desmarcaba).

Con `filter-local`, el filtro se descarta al cerrarse la lista (desde 2.37.2): si el valor cambia después por código, el
select encuentra su opción y muestra su nombre, no el valor crudo.

### Obtener objeto completo al seleccionar

```vue
<XSelect
  v-model="productoId"
  label="Producto"
  :options="productos"
  @select="producto => console.log(producto)"
/>
```

## Personalizacion CSS

El componente expone variables CSS para personalizacion:

```scss
.x-select {
  --x-select-height: 40px;
  --x-select-border-color: rgba(0, 0, 0, 0.24);
  --x-select-border-color-focus: var(--q-primary);
  --x-select-border-color-error: var(--q-negative);
  --x-select-border-radius: 4px;
  --x-select-label-color: #757575;
  --x-select-font-size: 14px;
  --x-select-dropdown-max-height: 300px;
  --x-select-transition: 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}
```

### Ejemplo de personalizacion

```vue
<template>
  <XSelect
    v-model="valor"
    label="Select personalizado"
    class="custom-select"
    :options="opciones"
  />
</template>

<style scoped>
.custom-select {
  --x-select-border-radius: 20px;
  --x-select-dropdown-max-height: 400px;
}
</style>
```

### Personalizacion global via SCSS

Modifica las variables en `_variables.scss`:

```scss
$x-select-height: 44px;
$x-select-dropdown-max-height: 350px;
$x-border-radius: 8px;
```

## Caracteristicas Especiales

### Busqueda Remota

Cuando se configura `remote-url`, el componente hace peticiones POST a `/store/{remoteUrl}` con los filtros y el valor de busqueda.

### Throttle Interno

Usa `inner-throttle-ms` para limitar las peticiones al servidor durante la escritura rapida.

### Preservar Resultados

Con `preserve-results`, los resultados de la ultima busqueda se mantienen al reabrir el dropdown.

### Opcion Agregar Nuevo

La opcion "Agregar nuevo" aparece al final de la lista y emite el evento `click-new` para abrir un modal de creacion.

## Filtro local y opciones que llegan después (v2.37.1)

Con `filter-local`, las opciones pueden llegar **después** de que el campo ya tiene su valor
(lo normal en un formulario de edición: el registro llega antes que los catálogos).

**Qué se corrigió:** QSelect 2.35 pide las opciones apenas se monta si el valor no tiene
etiqueta. El filtro local guardaba la lista ya filtrada —vacía en ese momento— y no volvía a
mirar `options`: el campo mostraba el **id** y el desplegable salía sin opciones. Ahora guarda
el texto escrito y filtra las opciones vigentes.

## Prop `help` (v2.4.40)

Muestra un ícono **"?"** con tooltip informativo (usa [XHelpTip](../XHelpTip/README.md)).

```vue
<XSelect label="Incluye IGV" help="El precio ya trae el IGV incluido." />
```

Desde **v2.12.0** el "?" va dentro del campo (`append`); con
`help-position="label"` vuelve junto al label — ver [XInput](../XInput/README.md).

## Evento `select` robusto (v2.5.4)

El evento **`@select`** siempre entrega el **objeto original completo** de la opción elegida (con todos sus campos: `id`, `name`, etc.), no la versión mapeada `{value, label}`.

**Qué se corrigió:** antes, `onSelect` resolvía la opción con `optionsToShow.find(o => o.value === val)`. En **filtrado local** las opciones se despojan a `{value, label}`, y el `value` mapeado podía diferir en **tipo** (número vs string) respecto al `val` emitido por QSelect → el `find` devolvía `null` y `@select` emitía `null`. Un consumidor que dependía de ese objeto (p. ej. un selector de cliente que muestra nombre/dirección al elegir) se quedaba sin datos.

**Cómo funciona ahora:** `onSelect` busca primero en las opciones **crudas** (`options` / resultados remotos) por `optionValue`, con match estricto y, si no, laxo por `String(...)`; solo cae a la opción mapeada como último recurso. 

**Compatibilidad:** no cambia el contrato — `@select` sigue emitiendo el objeto de la opción; ahora es el completo y nunca `null` si la opción existe. `@update:model-value` sigue emitiendo el `optionValue` (ID). No requiere cambios en el código que ya usa el componente.
