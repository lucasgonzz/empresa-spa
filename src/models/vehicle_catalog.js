/**
 * Solapa "Vehículos" del ABM de Autopartes.
 *
 * 🔴 Esto NO es un modelo: no tiene tabla, ni store, ni endpoint de ABM. Existe sólo para declarar el
 * nombre de la solapa (de ahí salen la etiqueta y el segmento de la URL) y para que el buscador de
 * recursos del ABM la encuentre. Lo que se renderiza es el componente propio que la view declara en
 * `componentes` (src/mixins/abm.js): components/abm/autopartes/vehicle-catalog/Index.vue.
 */
export default {
	properties: [],
	abm_descripcion: {
		para_que_sirve: 'Muestra todas las marcas, modelos y versiones de vehículos que cargaste en tus repuestos y te deja ordenarlas: corregir un nombre, unificar los repetidos (por ejemplo VW y Volkswagen) o borrar los que no se usan.',
		implicancias: 'Unificar mueve todas las compatibilidades de los repuestos y los vehículos de tus compradores al destino y elimina el original; no se puede deshacer. Un vehículo que está en uso no se puede borrar: hay que unificarlo con otro. Renombrar a un nombre que ya existe no está permitido: usá Unificar.',
		como_se_utiliza: 'Entrá a ABM → Autopartes → Vehículos. Cada marca muestra sus modelos y cada modelo sus versiones, con cuántos repuestos y compradores los usan. Tocá Renombrar para cambiar el nombre, Unificar en… para juntarlo con otro del mismo nivel, o Borrar si no tiene usos.',
		// Sin tildes a propósito: es lo que el dueño tipea en el buscador del ABM.
		palabras_clave: ['vehiculos', 'marcas', 'modelos', 'versiones', 'motor', 'unificar', 'autopartes', 'repuestos', 'compatibilidad', 'volkswagen'],
	},
	singular_model_name_spanish: 'Vehículo',
	plural_model_name_spanish: 'Vehículos',
	create_model_name_spanish: 'Nuevo',
	text_delete: 'el',
}
