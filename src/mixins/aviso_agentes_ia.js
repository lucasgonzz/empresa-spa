/**
 * Aviso de «Agentes de IA» (misión aviso-agentes-serper, 18/12/2026).
 *
 * Las funciones que buscan en internet con Serper (asignar imágenes automáticamente y generar
 * descripciones con IA) forman parte del paquete «Agentes de IA» (extensión `agentes_ia`). Antes la
 * opción se ocultaba sin la extensión; ahora SE OFRECE siempre y, si la cuenta no tiene el paquete,
 * al tocarla se explica qué hay que habilitar en vez de llamar a la API (que igual contestaría 403).
 *
 * Uso: al inicio del método que dispara la función,
 *   if (!this.exigir_agentes_ia('asignar imágenes automáticamente')) { return }
 *
 * `hasExtencion` devuelve undefined mientras auth/me no resolvió: se lee como «no tiene».
 */
export default {
	methods: {
		/**
		 * Verifica que la cuenta tenga «Agentes de IA»; si no, muestra el aviso.
		 *
		 * @param {String} funcion Nombre de la función, para el texto del aviso.
		 * @return {Boolean} true si puede seguir; false si se mostró el aviso.
		 */
		exigir_agentes_ia(funcion) {
			if (this.hasExtencion('agentes_ia')) {
				return true
			}

			// Desde $root: si el menú se desmonta con el aviso abierto, el aviso no se cierra solo.
			this.$root.$bvModal.msgBoxOk(
				'Para poder ' + funcion + ' tenés que habilitar el paquete de Agentes de IA en tu cuenta. ' +
				'Si te interesa, escribinos y te lo activamos.',
				{
					title: 'Función de Agentes de IA',
					okTitle: 'Entendido',
					centered: true,
				}
			)
			return false
		},
	},
}
