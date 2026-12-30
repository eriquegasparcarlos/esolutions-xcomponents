/**
 * Que se ve de cada fila en la vista compacta cuando el backend no manda `mobileConfig`.
 *
 * Hasta v2.37 eran las cuatro primeras columnas visibles: un catalogo con foto y codigo adelante salia sin el nombre,
 * y un comprobante sin su estado, que suele ir al final. Ahora se eligen por lo que son:
 *   - foto: la columna de imagen o avatar, a la izquierda de la fila;
 *   - izquierda: el titulo (el nombre, si hay; si no, la primera columna) y las siguientes en su orden;
 *   - derecha: el importe y el estado (los dos, si son dos: el del pago y el del documento).
 * Lo que no entra se ve completo al tocar la fila.
 */
const NAMES = ['name', 'description']
const KEY_NAME = /^(id|code|internal_id|internal_code)$/
const AMOUNT_NAME = /(^|_)(total|amount|price|balance|saldo|subtotal)(_|$)/
const STATE_NAME = /(^|_)(state|status|estado)(_|$)/

const LEFT_MAX = 3
const RIGHT_MAX = 2

/** Una celda que no muestra nada: en la vista compacta no ocupa su linea. */
export function isBlankCell (cell) {
  if (cell === null || cell === undefined || cell === '') return true
  if (typeof cell !== 'object') return false
  return 'value' in cell && (cell.value === null || cell.value === '') && !cell.label && !cell.icon && !cell.component
}

/** El texto de una celda, para un titulo: la primera linea si trae varias. */
export function cellText (cell) {
  if (cell === null || cell === undefined) return ''
  if (typeof cell !== 'object') return String(cell)
  if (Array.isArray(cell)) return cellText(cell[0])
  if (cell.type_input === 'composite') return (cell.lines?.[0] || []).map(cellText).filter(Boolean).join(' ')
  return cellText(cell.value) || cellText(cell.label)
}

/** 'image', 'badge', 'control' (celda editable) o 'text', segun la primera fila que traiga algo en esa columna. */
export function cellKind (name, rows) {
  const cell = rows.map((row) => row?.[name]).find((v) => v !== null && v !== undefined && v !== '')
  if (!cell || typeof cell !== 'object') return 'text'
  if (cell.component) return 'control'
  if (cell.type_input === 'avatar' || cell.type_input === 'image') return 'image'
  if (cell.type_input === 'badge' || cell.type_input === 'chip') return 'badge'
  if (cell.type_input === 'composite') {
    const parts = (cell.lines || []).flat()
    return parts.length && parts.every((p) => p?.type_input === 'badge' || p?.type_input === 'chip') ? 'badge' : 'text'
  }
  return 'text'
}

/**
 * @param {Array} columns columnas visibles, en su orden
 * @param {Array} rows    filas de la pagina (para saber que columna es foto o estado)
 * @returns {{ image: ?string, left: string[], right: string[], rest: string[] }} nombres de columna
 */
export function pickMobileFields (columns, rows = []) {
  const cols = columns
    .filter((c) => c.name !== 'actions')
    .map((c) => ({ ...c, kind: cellKind(c.name, rows) }))

  const image = cols.find((c) => c.kind === 'image')?.name ?? null
  const usable = cols.filter((c) => c.kind !== 'image' && c.label)
  if (!usable.length) return { image, left: [], right: [], rest: [] }

  // El nombre manda si lo que va adelante es un codigo o una marca, no un dato (fecha, numero, persona).
  const first = usable[0]
  const named = NAMES.map((n) => usable.find((c) => c.name === n)).find(Boolean)
  const title = named && (KEY_NAME.test(first.name) || first.kind !== 'text') ? named : first

  // El id va al final: en un catalogo con nombre es lo que menos dice.
  const others = usable.filter((c) => c !== title).sort((a, b) => (a.name === 'id') - (b.name === 'id'))
  const state = others.filter((c) => c.kind === 'badge')
    .sort((a, b) => STATE_NAME.test(b.name) - STATE_NAME.test(a.name))[0]
    ?? others.find((c) => c.kind === 'text' && STATE_NAME.test(c.name))
  const isAmount = (c) => c.align === 'right' && c.kind === 'text'
  const amount = others.find((c) => c.name === 'total' && c.kind === 'text')
    ?? others.find((c) => isAmount(c) && AMOUNT_NAME.test(c.name))
    ?? others.find(isAmount)

  const second = state && others.find((c) => c !== state && c.kind === 'badge' && STATE_NAME.test(c.name))

  const right = [amount, state, second].filter(Boolean)
  const free = others.filter((c) => !right.includes(c))
  const left = [title, ...free.slice(0, LEFT_MAX - 1)]
  // Pocas columnas y nada que destacar: el lado derecho se llena con lo que sigue.
  const more = free.slice(left.length - 1)
  while (right.length < RIGHT_MAX && more.length) right.push(more.shift())
  // Sin nada a la derecha queda una fila coja: lo ultimo de la izquierda pasa al otro lado.
  if (!right.length && left.length > 1) right.push(left.pop())

  const shown = [...left, ...right]
  return {
    image,
    left: left.map((c) => c.name),
    right: right.map((c) => c.name),
    rest: usable.filter((c) => !shown.includes(c)).map((c) => c.name),
  }
}
