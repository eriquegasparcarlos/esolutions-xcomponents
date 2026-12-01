<script setup>
import { computed, getCurrentInstance, ref, useAttrs, nextTick, toValue, watch } from 'vue';
import { formDefaults } from '@esolutions/js-utils'
import XHelpTip from '../XHelpTip/XHelpTip.vue'
import { ic } from '../icons/index.js'

defineOptions({
  name: 'XSelect',
  inheritAttrs: false,
});

const emit = defineEmits(['update:modelValue', 'click-new', 'select', 'error']);

const { proxy } = getCurrentInstance();
const attrs = useAttrs();

// Excluir onFilter del spread para evitar que Vue lo fusione en array
// con el @filter interno del q-select cuando el padre pasa @filter.
const cleanAttrs = computed(() => {
  const { onFilter: _ext, ...rest } = attrs;
  return rest;
});
const externalFilter = computed(() => (typeof attrs.onFilter === 'function' ? attrs.onFilter : null));

const selectRef = ref(null);
const remoteOptions = ref([]);
// Lo escrito en el buscador local; null, sin filtrar. Se guarda el texto y no la lista ya
// filtrada: QSelect (2.35) pide las opciones apenas se monta si el valor todavía no tiene
// etiqueta, y con las opciones aún en camino quedaba guardada una lista vacía — el campo
// mostraba el id y el desplegable salía sin opciones hasta volver a escribir.
const localFilter = ref(null);

// cache de última búsqueda remota
const lastSearch = ref({ query: '', results: [] });

// Expose helpers
defineExpose({
  focus: () => selectRef.value?.focus?.(),
  showPopup: () => selectRef.value?.showPopup?.(),
  hidePopup: () => selectRef.value?.hidePopup?.(),
  clearInput: () => selectRef.value?.updateInputValue?.(''),
  reset: () => {
    selectRef.value?.updateInputValue?.('');
    selectRef.value?.hidePopup?.();
  },
  /**
   * Inyecta una opción en remoteOptions para que el select
   * pueda mostrar su label aunque no haya búsqueda activa.
   * Útil al crear un registro nuevo y pre-seleccionarlo.
   */
  injectOption: (opt) => {
    const already = remoteOptions.value.find(o => o[props.optionValue] === opt[props.optionValue]);
    if (!already) {
      remoteOptions.value = [opt, ...remoteOptions.value];
    }
  },
});

// Props
const props = defineProps({
  includeAllOption: Boolean,
  isClassic: { type: Boolean, default: formDefaults.isClassic },
  dense: { type: Boolean, default: formDefaults.dense },
  error: { type: [String, Array], default: null },
  optionValue: { type: String, default: 'id' },
  optionLabel: { type: String, default: 'name' },
  remoteUrl: { type: String, default: null },
  filters: { type: Object, default: () => ({}) },
  filterLocal: Boolean,
  showAddNewOption: Boolean,
  addNewLabel: { type: String, default: 'Agregar nuevo' },
  addNewIcon: { type: String, default: 'add_circle_outline' },
  addNewClass: { type: String, default: 'text-primary' },
  showAddButton: Boolean,
  minChars: { type: Number, default: 2 },
  enforceMinChars: { type: Boolean, default: true },
  innerThrottleMs: { type: Number, default: 0 },
  clearAfterSelect: { type: Boolean, default: false },
  preserveResults: { type: Boolean, default: false },
  keepInputAfterSelect: { type: Boolean, default: false },
  // Forzar blur al seleccionar (para que otro input tome el foco)
  blurOnSelect: { type: Boolean, default: true },
  // Cerrar popup al perder foco (por tab, click afuera, etc.)
  closeOnBlur: { type: Boolean, default: true },
  truncateLabel: { type: Boolean, default: false },
  truncateWidth: { type: [String, Number], default: null },
  /** Texto de ayuda: muestra un ícono "?" con tooltip informativo. */
  help: { type: String, default: '' },
  /** Dónde va el "?": 'append' (dentro del campo) o 'label'. Ver XInput. */
  helpPosition: {
    type: String,
    default: 'append',
    validator: (v) => ['append', 'label'].includes(v),
  },
});

const helpInLabel = computed(() => !!props.help && props.helpPosition === 'label');
const helpInAppend = computed(() => !!props.help && props.helpPosition === 'append');

// Al escribir, el campo deja de marcar el error: seguir en rojo mientras el
// usuario lo esta corrigiendo es ruido, y el mensaje ya no describe lo que hay
// escrito. Vuelve a mostrarse cuando llega uno NUEVO desde fuera —el watch mira
// la identidad de la prop, y una respuesta 422 siempre trae objetos nuevos—, no
// al perder el foco ni por tiempo.
const errorSilenciado = ref(false);

watch(() => props.error, () => { errorSilenciado.value = false; });

// Normaliza error: acepta String o Array (formato Laravel 422)
const errorMessage = computed(() => {
  if (errorSilenciado.value) return null;

  const e = toValue(props.error);
  if (!e) return null;
  return Array.isArray(e) ? e[0] : e;
});

const fallbackId = `app-select-${Math.random().toString(36).substring(2, 9)}`;
const elementId = computed(() => (attrs.id ? `app-select-${attrs.id}` : fallbackId));
const elementLabel = computed(() => (props.isClassic ? attrs.label : undefined));
const label = computed(() => (props.isClassic ? null : attrs.label));
const popupContentClass = computed(() => {
  const base = 'app-inner-list app-select__content v-select__content';
  const cls = attrs.multiple !== undefined ? `${base} v-list-select-multiple` : base;
  // La clase que manda el padre se FUSIONA: el binding explícito de abajo la pisaba y las
  // clases externas nunca llegaban al menú (portado del fork de QuiroSys, e8e4970).
  const ext = attrs['popup-content-class'] || attrs.popupContentClass || '';
  return ext ? `${cls} ${ext}` : cls;
});

const truncateStyle = computed(() => {
  if (!props.truncateLabel || !props.truncateWidth) return {}
  const w = typeof props.truncateWidth === 'number' ? `${props.truncateWidth}px` : props.truncateWidth
  return { maxWidth: w }
})

const ADD_NEW_OPTION = computed(() => ({
  label: props.addNewLabel,
  value: '__add_new__',
  icon: props.addNewIcon,
  class: props.addNewClass
}));

const computedOptions = computed(() => {
  let options = [];
  if (props.remoteUrl) {
    options = remoteOptions.value.map(opt => ({
      ...opt,
      value: opt[props.optionValue],
      label: opt[props.optionLabel],
    }));
  } else {
    const fromAttrs = attrs.options || [];
    options = fromAttrs.map(opt => ({
      ...opt,
      value: opt[props.optionValue],
      label: opt[props.optionLabel],
    }));
  }
  if (props.includeAllOption) {
    options = [{ label: 'Todos', value: 'all' }, ...options];
  }
  if (props.showAddNewOption) {
    options = [...options, ADD_NEW_OPTION.value];
  }
  return options;
});

const isFilterable = computed(() => !!props.remoteUrl || !!props.filterLocal || !!externalFilter.value);
// `hide-selected` y `fill-input` son del select simple: muestran lo elegido como texto del buscador. En el múltiple
// escondían los chips y lo elegido no se veía (al volver a hacer clic se desmarcaba).
const isMultiple = computed(() => attrs.multiple !== undefined && attrs.multiple !== false);
const optionsToShow = computed(() => {
  if (!props.filterLocal || props.remoteUrl || !localFilter.value) return computedOptions.value;

  const needle = normalizeForFilter(localFilter.value);

  // «Todos» solo sale sin texto; «Agregar nuevo», siempre.
  return computedOptions.value.filter(opt => {
    if (opt.value === '__add_new__') return true;
    if (props.includeAllOption && opt.value === 'all') return false;
    return normalizeForFilter(opt.label).includes(needle);
  });
});

let lastRequestId = 0;
let lastCallAt = 0;

async function handleRemoteFilter(val, update, abort) {
  const now = Date.now();
  const str = String(val ?? '');

  // 1) Enforce min chars
  if (props.enforceMinChars && str.length < props.minChars) {
    if (!props.preserveResults) {
      remoteOptions.value = [];
    }
    abort && abort();
    update();
    return;
  }

  // 2) Throttle interno
  if (props.innerThrottleMs > 0 && (now - lastCallAt) < props.innerThrottleMs) {
    abort && abort();
    return;
  }
  lastCallAt = now;

  // 3) Descarta respuestas viejas
  const rid = ++lastRequestId;

  try {
    const filters = { ...props.filters, value: val };
    const { data } = await proxy.$api.post(`/store/${props.remoteUrl}`, filters);

    if (rid !== lastRequestId) return;

    const arr = Array.isArray(data) ? data : [];
    remoteOptions.value = arr;

    // Actualiza cache
    lastSearch.value = { query: str, results: arr };
  } catch (err) {
    emit('error', err);
    console.error('Fetch error:', err);
    if (rid === lastRequestId && !props.preserveResults) {
      remoteOptions.value = [];
    }
  } finally {
    if (rid === lastRequestId) {
      update();
    }
  }
}

// Normaliza tildes/diacríticos para que filtrar "san martin" encuentre
// "SAN MARTÍN" sin obligar al usuario a escribir el acento.
function normalizeForFilter (str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
    .toLowerCase();
}

function handleLocalFilter(val, update) {
  localFilter.value = val || null;
  update();
}

function onFilter(val, update, abort) {
  if (externalFilter.value) {
    externalFilter.value(val, update, abort);
    return;
  }
  if (props.remoteUrl) {
    handleRemoteFilter(val, update, abort);
  } else if (props.filterLocal) {
    handleLocalFilter(val, update);
  } else {
    update();
  }
}

// Reinyectar cache al enfocar/abrir popup si aplica
function onFocus() {
  if (!props.remoteUrl) return;
  if (!props.preserveResults) return;
  if ((remoteOptions.value?.length ?? 0) === 0 && (lastSearch.value.results?.length ?? 0) > 0) {
    remoteOptions.value = [...lastSearch.value.results];
  }
}
function onPopupShow() {
  onFocus();
}

// Al cerrarse la lista se descarta lo escrito en el filtro local (2.37.2): la lista seguía filtrada, y si el valor
// cambiaba por código (un formulario que se reinicia, una regla que lo pone) el select no encontraba su opción entre
// las filtradas y mostraba el valor crudo («0101» en vez de «Venta interna»).
function onPopupHide() {
  if (props.filterLocal && !props.remoteUrl) {
    localFilter.value = null;
  }
}

// Cerrar popup al perder foco (tab, click afuera, o enfoque programático en otro input)
function handleBlur() {
  if (!props.closeOnBlur) return;
  // Llamamos dos ticks para asegurar el cierre visual en DOM/transiciones
  selectRef.value?.hidePopup?.();
  requestAnimationFrame(() => {
    selectRef.value?.hidePopup?.();
  });
}

function onSelect(val) {
  if (val === '__add_new__') {
    emit('click-new');
    return;
  }

  // Resolver la opción elegida priorizando el objeto ORIGINAL (con todos sus
  // campos), no la versión mapeada `{value,label}`.
  //
  // ¿Por qué? En filtrado local (`handleLocalFilter`) las opciones se despojan a
  // `{value,label}`, y además el `value` mapeado puede diferir en tipo (number
  // vs string) respecto al `val` emitido por QSelect → `find(o => o.value ===
  // val)` devolvía `null` y `@select` entregaba `null`, dejando al consumidor
  // sin el registro completo (p. ej. un selector de cliente no resolvía su
  // nombre/dirección). Ahora buscamos en las opciones crudas por `optionValue`
  // (con match estricto y, si no, laxo por String) y solo caemos a la mapeada
  // como último recurso. No cambia el contrato: `@select` sigue emitiendo el
  // objeto de la opción — solo que ahora es el completo y nunca null si existe.
  const rawOptions = props.remoteUrl ? (remoteOptions.value || []) : (attrs.options || []);
  const opt =
    rawOptions.find(o => o?.[props.optionValue] === val) ||
    rawOptions.find(o => String(o?.[props.optionValue]) === String(val)) ||
    (optionsToShow.value || []).find(o => o.value === val) ||
    null;

  // Elegir una opcion cuenta como corregir el campo.
  errorSilenciado.value = true;

  // Mantén v-model con ID
  emit('update:modelValue', val);
  // Entrega objeto completo
  emit('select', opt);

  // Cierre/limpieza y blur opcional
  const doCloseAndBlur = () => {
    // cerrar popup (reforzado)
    selectRef.value?.hidePopup?.();
    requestAnimationFrame(() => {
      selectRef.value?.hidePopup?.();
      if (props.blurOnSelect) {
        // blur final tras cerrar popup para liberar foco visual
        selectRef.value?.blur?.();
      }
    });
  };

  if (props.clearAfterSelect) {
    nextTick(() => {
      if (!props.keepInputAfterSelect) {
        selectRef.value?.updateInputValue?.('');
      }
      if (!props.preserveResults) {
        remoteOptions.value = [];
        localFilter.value = null;
      }
      doCloseAndBlur();
    });
  } else {
    doCloseAndBlur();
  }
}
</script>

<template>
  <div class="app-select flex-grow-1 x-select"
       :class="[attrs.class, { 'x-select--truncate': truncateLabel }]"
       :style="truncateStyle"
       @keydown.enter.stop.prevent
       @keyup.enter.stop>
    <label v-if="label" :for="elementId" class="x-select-label q-mb-xs" style="line-height: 22px">
      {{ label }}
      <XHelpTip v-if="helpInLabel" :text="help" class="q-ml-xs" />
    </label>

    <q-select ref="selectRef"
              v-bind="{
                ...cleanAttrs,
                class: null,
                label: elementLabel,
                outlined: formDefaults.outlined,
                dense: dense,
                for: elementId,
                'popup-content-class': popupContentClass,
                'aria-labelledby': label ? `${elementId}-label` : null,
                error: !!errorMessage,
                'error-message': errorMessage,
                'no-error-icon': true,
                'hide-bottom-space': !errorMessage,
              }"
              :hide-selected="isFilterable && !isMultiple"
              :fill-input="isFilterable && !isMultiple"
              :use-input="isFilterable"
              :dense="props.dense"
              :options-dense="props.dense"
              :emit-value="true"
              :map-options="true"
              :options="optionsToShow"
              @focus="onFocus"
              @popup-show="onPopupShow"
              @popup-hide="onPopupHide"
              @blur="handleBlur"
              @filter="onFilter"
              @update:model-value="onSelect"
              @keydown.enter.stop
              @keyup.enter.stop>
      <template v-for="(_, name) in $slots" #[name]="slotProps">
        <slot :name="name" v-bind="slotProps || {}"/>
      </template>

      <!--
        Render por defecto de la opción. Va condicionado a que el padre NO haya pasado
        el suyo: este template se declara DESPUÉS del reenvío genérico de slots, y en
        Vue 3 la última declaración del mismo nombre gana — así que sin el v-if pisaba
        el #option del padre en silencio. Como acá se pinta `opt.label`, un consumidor
        con otra forma de opción (por ejemplo `name`) veía la lista en blanco.
      -->
      <template v-if="!$slots.option" #option="scope">
        <q-item v-bind="scope.itemProps" :class="scope.opt.class || ''">
          <q-item-section avatar v-if="scope.opt.icon">
            <q-icon :name="ic(scope.opt.icon)" :color="scope.opt.class?.replace('text-', '') || 'primary'"/>
          </q-item-section>
          <q-item-section>
            <q-item-label>{{ scope.opt.label }}</q-item-label>
          </q-item-section>
        </q-item>
      </template>

      <template v-if="showAddButton" #after>
        <q-btn
          flat
          round
          dense
          :icon="ic('add')"
          color="primary"
          @click.stop="emit('click-new')"
        />
      </template>

      <template v-if="helpInAppend" #append>
        <XHelpTip :text="help" />
      </template>
    </q-select>
  </div>
</template>
