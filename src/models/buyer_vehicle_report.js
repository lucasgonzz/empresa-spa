/**
 * Solapa "Vehículos de tus compradores" del ABM de Autopartes.
 *
 * 🔴 Esto NO es un modelo: no tiene tabla, ni store, ni endpoint de ABM. Existe sólo para declarar el
 * nombre de la solapa y para el buscador de recursos del ABM. Lo que se renderiza es
 * components/abm/autopartes/BuyerVehicleReport.vue (ver `componentes` en src/mixins/abm.js).
 */
export default {
	properties: [],
	abm_descripcion: {
		para_que_sirve: 'Muestra qué vehículos cargaron los compradores de tu tienda en su perfil, agrupados por marca, modelo y año, cuántos compradores tiene cada uno y cuántos repuestos tuyos le sirven.',
		implicancias: 'Es sólo de lectura. Un vehículo que no está en tu catálogo todavía no tiene repuestos asociados: se vincula solo cuando cargás compatibilidades para esa marca y modelo.',
		como_se_utiliza: 'Entrá a ABM → Autopartes → Vehículos de tus compradores. Mirá primero los vehículos con más compradores y «Sin repuestos cargados»: son los que conviene cargar primero en tus repuestos.',
		palabras_clave: ['vehiculos de compradores', 'autos de clientes', 'reporte', 'compradores', 'tienda', 'autopartes', 'que repuestos cargar'],
	},
	singular_model_name_spanish: 'Vehículo de comprador',
	plural_model_name_spanish: 'Vehículos de tus compradores',
	create_model_name_spanish: 'Nuevo',
	text_delete: 'el',
}
