/**
 * Estado del bloqueo del sistema por cobranza (misión cobranza-sincronia-y-bloqueo, 30/11/2026).
 *
 * Guarda lo que trae el 403 `sistema_bloqueado` (interceptor de main.js y el login) para que la pantalla
 * «Tu sistema fue bloqueado» tenga el texto y el número de contacto aunque ya no haya usuario ni sesión.
 * Para un cliente que no está bloqueado no hace nada: nadie despacha ni commitea acá.
 */
export default {
	namespaced: true,
	state: {
		// Verdadero cuando la API contestó la marca de bloqueo.
		bloqueado: false,
		// Texto que mandó la API (si no vino, la pantalla usa el suyo).
		mensaje: '',
		// WhatsApp de administración que mandó la API; null si no hay.
		whatsapp_soporte: null,
	},
	mutations: {
		/**
		 * Marca el sistema como bloqueado y guarda el texto y el contacto.
		 *
		 * @param {Object} state
		 * @param {{mensaje: String, whatsapp_soporte: (String|null)}} datos
		 */
		set_bloqueado(state, datos) {
			state.bloqueado = true
			state.mensaje = (datos && datos.mensaje) || ''
			state.whatsapp_soporte = (datos && datos.whatsapp_soporte) || null
		},
		/**
		 * Vuelve al estado inicial (sistema no bloqueado).
		 *
		 * @param {Object} state
		 */
		limpiar(state) {
			state.bloqueado = false
			state.mensaje = ''
			state.whatsapp_soporte = null
		},
	},
}
