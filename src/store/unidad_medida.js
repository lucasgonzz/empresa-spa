import __base_store from '@/store/__base_store'

/**
 * Store de unidades de medida.
 */
const unidad_medida = __base_store({
	state: {
		model_name: 'unidad_medida',
	},
})

/* `setModel` del store base, que se envuelve abajo. */
const base_set_model = unidad_medida.mutations.setModel

/**
 * Abre el formulario sobre una COPIA de la fila. El modelo declara `full_reactivity` (la nota de
 * equivalencia se redibuja al tipear), así que el formulario escribe directo sobre `state.model`:
 * con la fila misma, cerrar sin guardar o un rechazo de la API dejaban lo tipeado en la tabla y en
 * el select hasta recargar. Al guardar, la fila se actualiza igual con la respuesta (`add`). No
 * "simplificar" sacando la copia.
 *
 * Alcanza con una copia plana: las propiedades de una unidad son valores sueltos.
 *
 * @param {Object} state Estado del módulo.
 * @param {Object} value { model: fila o null para el alta, properties: [{ key, value }] }.
 * @returns {void}
 */
unidad_medida.mutations.setModel = function(state, value) {
	if (value.model) {
		base_set_model(state, { model: Object.assign({}, value.model), properties: value.properties })
		return
	}
	base_set_model(state, value)
}

export default unidad_medida
