/**
 * Conexión de Facebook e Instagram (Meta) del comercio (misión meta-conexion-clientes).
 *
 * Lo usa el orquestador `components/abm/integraciones/meta/Index.vue`. Sigue el patrón de
 * `mercado_libre_conexion.js` y habla sólo con empresa-api (contrato C1):
 *
 * - `GET  integraciones/meta`            estado de la conexión.
 * - `GET  integraciones/meta/connect`    `{url}` de permiso de Meta (se abre en pestaña nueva).
 * - `GET  integraciones/meta/activos`    Páginas (con Instagram) y cuentas publicitarias.
 * - `PUT  integraciones/meta/seleccion`  `{pagina_id, cuenta_publicitaria_id}`.
 * - `POST integraciones/meta/disconnect` desconecta.
 *
 * Todos los pedidos van con `skip_global_error_event` y `skip_global_validation_toast`: cada
 * error se muestra con su propio aviso (el `message` del backend) y sin las banderas el
 * interceptor de main.js mostraría además el aviso genérico.
 */
export default {
	data() {
		return {
			// Estado de la conexión (respuesta `conexion` de la API); null hasta la primera consulta
			meta_conexion: null,
			// Páginas de Facebook disponibles, con su Instagram vinculado
			meta_paginas: [],
			// Cuentas publicitarias disponibles
			meta_cuentas_publicitarias: [],
			// Id de la Página elegida en el select (null = ninguna)
			meta_pagina_id: null,
			// Id de la cuenta publicitaria elegida en el select (null = ninguna)
			meta_cuenta_publicitaria_id: null,
			// true desde que el dueño tocó "Conectar" hasta que vuelve a esta pestaña
			meta_esperando_vuelta: false,
		}
	},
	mounted() {
		window.addEventListener('focus', this.al_volver_a_la_pestana_meta)
	},
	beforeDestroy() {
		window.removeEventListener('focus', this.al_volver_a_la_pestana_meta)
	},
	methods: {
		/**
		 * Prende el indicador global de carga con un mensaje.
		 *
		 * @param {String} mensaje Texto que ve el usuario mientras espera.
		 * @returns {void}
		 */
		prender_carga_meta(mensaje) {
			this.$store.commit('auth/setMessage', mensaje)
			this.$store.commit('auth/setLoading', true)
		},

		/**
		 * Apaga el indicador global de carga y vacía el mensaje.
		 *
		 * @returns {void}
		 */
		apagar_carga_meta() {
			this.$store.commit('auth/setLoading', false)
			this.$store.commit('auth/setMessage', '')
		},

		/**
		 * Consulta el estado de la conexión y lo deja en `meta_conexion`. Si hay una Página o cuenta
		 * publicitaria ya guardadas, preselecciona los selects.
		 *
		 * @returns {Promise}
		 */
		cargar_conexion_meta() {
			let self = this
			self.prender_carga_meta('Consultando tu conexión con Facebook e Instagram')

			return self.$api.get('integraciones/meta', {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function respuesta_conexion(res) {
				self.apagar_carga_meta()
				self.meta_conexion = res.data.conexion
				self.preseleccionar_meta()
			})
			.catch(function error_conexion(err) {
				self.apagar_carga_meta()
				console.log(err)
				self.$toast.error(self.mensaje_de_error_meta(err, 'No se pudo consultar la conexión con Facebook e Instagram'))
			})
		},

		/**
		 * Pide la URL de permiso de Meta y la abre en una pestaña nueva.
		 *
		 * La pestaña se abre ANTES del pedido, en el mismo click: si se abriera recién en el
		 * `.then()`, el navegador la trataría como ventana emergente no pedida y la bloquearía.
		 * Si igual no deja abrirla, se usa esta misma pestaña.
		 *
		 * @returns {void}
		 */
		conectar_meta() {
			let self = this
			// Pestaña en blanco abierta dentro del click del usuario
			let ventana = window.open('', '_blank')
			if (ventana) {
				// La pestaña nueva no tiene por qué poder tocar esta (equivale a rel="noopener")
				ventana.opener = null
			}

			self.prender_carga_meta('Conectando con Facebook e Instagram')

			return self.$api.get('integraciones/meta/connect', {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function respuesta_connect(res) {
				self.apagar_carga_meta()

				if (!res.data || !res.data.url) {
					self.cerrar_ventana_meta(ventana)
					self.$toast.error('No se pudo iniciar la conexión con Facebook e Instagram')
					return
				}

				self.meta_esperando_vuelta = true

				if (ventana) {
					ventana.location.href = res.data.url
					self.$toast.info('Se abrió Facebook en otra pestaña. Aceptá los permisos y volvé acá.', {
						duration: 8000,
					})
				} else {
					window.location.href = res.data.url
				}
			})
			.catch(function error_connect(err) {
				self.apagar_carga_meta()
				self.cerrar_ventana_meta(ventana)
				self.meta_esperando_vuelta = false
				console.log(err)
				// 409 no_disponible / sin_credencial_admin traen su message para el dueño
				self.$toast.error(self.mensaje_de_error_meta(err, 'No se pudo iniciar la conexión con Facebook e Instagram'))
			})
		},

		/**
		 * Trae las Páginas (con Instagram y seguidores) y las cuentas publicitarias disponibles.
		 *
		 * @returns {Promise}
		 */
		cargar_activos_meta() {
			let self = this
			self.prender_carga_meta('Buscando tus Páginas y cuentas publicitarias')

			return self.$api.get('integraciones/meta/activos', {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function respuesta_activos(res) {
				self.apagar_carga_meta()
				self.meta_paginas = res.data.paginas || []
				self.meta_cuentas_publicitarias = res.data.cuentas_publicitarias || []
			})
			.catch(function error_activos(err) {
				self.apagar_carga_meta()
				console.log(err)
				self.$toast.error(self.mensaje_de_error_meta(err, 'No se pudieron traer tus Páginas y cuentas publicitarias'))
			})
		},

		/**
		 * Guarda la Página y la cuenta publicitaria elegidas (null desvincula).
		 *
		 * @returns {Promise}
		 */
		guardar_seleccion_meta() {
			let self = this
			// Cuerpo del PUT del contrato C1
			let cuerpo = {
				pagina_id: self.meta_pagina_id,
				cuenta_publicitaria_id: self.meta_cuenta_publicitaria_id,
			}
			self.prender_carga_meta('Guardando la selección de Facebook e Instagram')

			return self.$api.put('integraciones/meta/seleccion', cuerpo, {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function respuesta_seleccion(res) {
				self.apagar_carga_meta()
				self.meta_conexion = res.data.conexion
				self.$toast.success('Selección guardada')
			})
			.catch(function error_seleccion(err) {
				self.apagar_carga_meta()
				console.log(err)
				self.$toast.error(self.mensaje_de_error_meta(err, 'No se pudo guardar la selección'))
			})
		},

		/**
		 * Desconecta Facebook e Instagram (previa confirmación).
		 *
		 * @returns {Promise|void}
		 */
		desconectar_meta() {
			let self = this
			if (!confirm('¿Seguro que querés desconectar Facebook e Instagram? El sistema deja de acceder a tus cuentas de Meta hasta que vuelvas a conectarlas. Tus publicaciones y anuncios no se borran.')) {
				return
			}

			self.prender_carga_meta('Desconectando Facebook e Instagram')

			return self.$api.post('integraciones/meta/disconnect', {}, {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function respuesta_disconnect(res) {
				self.apagar_carga_meta()
				self.meta_conexion = res.data.conexion
				self.meta_paginas = []
				self.meta_cuentas_publicitarias = []
				self.meta_pagina_id = null
				self.meta_cuenta_publicitaria_id = null
				self.$toast.success('Facebook e Instagram desconectados')
			})
			.catch(function error_disconnect(err) {
				self.apagar_carga_meta()
				console.log(err)
				self.$toast.error(self.mensaje_de_error_meta(err, 'No se pudo desconectar Facebook e Instagram'))
			})
		},

		/**
		 * Al volver a esta pestaña después de tocar "Conectar", recarga el estado (y los activos si
		 * quedó conectada) para mostrar la conexión nueva sin recargar la página.
		 *
		 * @returns {Promise|void}
		 */
		al_volver_a_la_pestana_meta() {
			let self = this
			if (!self.meta_esperando_vuelta) {
				return
			}
			self.meta_esperando_vuelta = false
			return self.cargar_conexion_meta()
		},

		/**
		 * Deja en los selects lo que ya está guardado en la conexión.
		 *
		 * @returns {void}
		 */
		preseleccionar_meta() {
			let conexion = this.meta_conexion
			if (!conexion) {
				return
			}
			this.meta_pagina_id = conexion.pagina ? conexion.pagina.id : null
			this.meta_cuenta_publicitaria_id = conexion.cuenta_publicitaria ? conexion.cuenta_publicitaria.id : null
		},

		/**
		 * Cierra la pestaña en blanco que se abrió para Meta cuando el pedido falló.
		 *
		 * @param {Window|null} ventana
		 * @returns {void}
		 */
		cerrar_ventana_meta(ventana) {
			if (ventana && !ventana.closed) {
				ventana.close()
			}
		},

		/**
		 * Texto legible de un error de la API: el `message` del backend o uno genérico.
		 *
		 * @param {Object} err Error de axios.
		 * @param {String} generico Texto a usar si la API no mandó ninguno.
		 * @returns {String}
		 */
		mensaje_de_error_meta(err, generico) {
			if (err && err.response && err.response.data && err.response.data.message) {
				return err.response.data.message
			}
			return generico
		},
	},
}
