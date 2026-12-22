/**
 * Solapa "Horarios" del ABM: los días y horarios en que atiende el negocio.
 *
 * 🔴 Esto NO es un modelo: no tiene tabla propia en el SPA ni endpoint de ABM (el horario es una sola
 * configuración por negocio, `GET|PUT api/business-hours`). Existe para declarar el nombre de la solapa y para
 * el buscador de recursos del ABM. Lo que se renderiza es components/abm/horarios/Index.vue.
 */
export default {
	properties: [],
	abm_descripcion: {
		para_que_sirve: 'Cargá los días y horarios en que atiende tu negocio. Un día puede tener más de un horario (por ejemplo, mañana y tarde).',
		implicancias: 'El agente usa este horario para informar cuándo abrís y para no responderles fuera de hora a los empleados que tengan «Sólo dentro del horario laboral».',
		como_se_utiliza: 'Entrá a ABM → Horarios, agregá un día (o «Todos los días»), completá desde y hasta, y guardá.',
		palabras_clave: ['horarios', 'horario laboral', 'horario de atencion', 'dias', 'apertura', 'cierre', 'abierto', 'cerrado'],
	},
	singular_model_name_spanish: 'Horario',
	plural_model_name_spanish: 'Horarios',
	create_model_name_spanish: 'Nuevo',
	text_delete: 'el',
}
