<template>
	<!--
		Tarjeta de ChatGPT de la sección «Conexiones» del modal de configuración del asistente (misión
		mcp-chatgpt-oauth, 14/12/2026).

		ChatGPT no usa una clave que se pega: el dueño agrega el servidor MCP en su app de ChatGPT, elige OAuth y
		autoriza con su documento y su contraseña del sistema. Esta tarjeta le da la dirección del servidor, los
		pasos, y una vez conectado muestra desde cuándo, el último uso, el permiso de importar Excel y el botón
		para desconectar.

		Cinco estados, excluyentes (ver el computed `estado`): API viejo sin la función («Disponible
		próximamente», sin botones) > cargando > error de carga (con «Reintentar») > conectada > sin conectar.
		La confirmación de «Desconectar» es una variante de «conectada» (dato `confirmando`).

		La ficha vive en el store (`ai_chat.mcp_chatgpt`): no hay claves ni tokens en esta pantalla.

		🔴 «Desconectar» confirma con un SEGUNDO CLIC inline y no con $bvModal.msgBoxConfirm, por el mismo motivo
		que «Revocar» en Connections.vue: el modal de configuración está forzado a z-index 1066 y un segundo modal
		de BootstrapVue quedaría DETRÁS, sin poder clickearlo.

		Los estilos de la tarjeta (`connections__*`) los define Connections.vue, que es el que monta este componente.

		Eventos: `copiar` (texto) -> el padre ya sabe copiar dentro del modal (textarea temporal incluido).
	-->
	<div
	class="connections__chatgpt"
	:class="{ 'connections__chatgpt--proximamente': estado == 'no_disponible' }"
	data-testid="config-asistente-chatgpt">
		<div class="connections__titulo">
			<span class="connections__logo"><i class="bi bi-robot" aria-hidden="true"></i></span>
			<div>
				<h6 v-if="estado == 'no_disponible'">ChatGPT <span class="connections__etiqueta-proximamente" data-testid="config-asistente-chatgpt-proximamente">Disponible próximamente</span></h6>
				<h6 v-else>ChatGPT</h6>
				<p
				v-if="estado == 'no_disponible'"
				class="connections__intro">
					ChatGPT pide otro tipo de conexión que estamos preparando.
				</p>
				<p
				v-else
				class="connections__intro">
					Usá tu asistente desde ChatGPT con los datos de tu negocio.
				</p>
			</div>
		</div>

		<!-- API viejo: la ruta no existe. Queda la etiqueta «Disponible próximamente» del título, sin botones. -->
		<p
		v-if="estado == 'cargando'"
		class="connections__nota">
			Consultando la conexión…
		</p>

		<!-- Un 403, un 500 o un corte de red (el 404 del API viejo no llega acá). -->
		<p
		v-else-if="estado == 'error'"
		class="connections__nota">
			No pudimos consultar la conexión.
			<button
			type="button"
			class="connections__link"
			data-testid="config-asistente-chatgpt-reintentar"
			@click="cargar_ficha">
				Reintentar
			</button>
		</p>

		<!-- Conectada: desde cuándo, último uso, permiso de Excel, cómo conectar de nuevo y Desconectar. -->
		<template v-else-if="estado == 'conectada'">
			<p
			class="connections__estado"
			data-testid="config-asistente-chatgpt-estado">
				<span>
					<i class="bi bi-check-circle-fill" aria-hidden="true"></i>
					Conectado<template v-if="desde"> desde {{ desde }}</template>
				</span>
				<small>{{ detalle_uso }}</small>
			</p>

			<div class="connections__campo">
				<b-form-checkbox
				v-model="permiso_importar"
				switch
				:disabled="guardando_permiso || confirmando"
				data-testid="config-asistente-chatgpt-permiso-importar"
				@change="cambiar_permiso_importar">
					Puede importar Excel
				</b-form-checkbox>
				<p class="connections__ayuda">
					Permite que ChatGPT actualice artículos subiendo un Excel. Si lo cambiás con ChatGPT abierto, tocá Actualizar en la app de ChatGPT para que vea el cambio.
				</p>
			</div>

			<!-- Para conectar desde otro navegador u otra cuenta de ChatGPT: la misma dirección y los mismos pasos. -->
			<div class="connections__campo">
				<button
				type="button"
				class="connections__link connections__link--izquierda"
				:aria-expanded="pasos_abiertos ? 'true' : 'false'"
				aria-controls="config-asistente-chatgpt-como-conectar"
				data-testid="config-asistente-chatgpt-ver-pasos"
				@click="pasos_abiertos = !pasos_abiertos">
					Ver cómo conectar
				</button>
				<b-collapse
				id="config-asistente-chatgpt-como-conectar"
				:visible="pasos_abiertos">
					<div class="connections__campo">
						<p class="connections__etiqueta">Servidor</p>
						<div class="connections__url">
							<input
							type="text"
							class="form-control connections__input"
							:value="url"
							readonly
							spellcheck="false"
							aria-label="URL del servidor"
							data-testid="config-asistente-chatgpt-url"
							@focus="seleccionar_todo"
							@click="seleccionar_todo">
							<b-button
							size="sm"
							variant="outline-secondary"
							data-testid="config-asistente-chatgpt-copiar-url"
							@click="copiar_url">
								Copiar
							</b-button>
						</div>
						<ol
						class="connections__pasos"
						data-testid="config-asistente-chatgpt-pasos">
							<li
							v-for="paso in pasos"
							:key="paso">{{ paso }}</li>
						</ol>
						<p class="connections__ayuda">
							Puede depender de tu plan de ChatGPT y de que el administrador de tu espacio lo permita (Business o Enterprise).
						</p>
					</div>
				</b-collapse>
			</div>

			<div
			v-if="!confirmando"
			class="connections__acciones">
				<button
				type="button"
				class="connections__link connections__link--peligro"
				data-testid="config-asistente-chatgpt-desconectar"
				@click="pedir_desconectar">
					Desconectar
				</button>
			</div>

			<!-- El segundo clic de Desconectar (ver el comentario del archivo). -->
			<div
			v-else
			class="connections__confirmacion">
				<span>¿Desconectar ChatGPT? Va a tener que autorizar de nuevo.</span>
				<div class="connections__acciones">
					<btn-loader
					:loader="desconectando"
					:block="false"
					size="sm"
					variant="danger"
					text="Sí, desconectar"
					data-testid="config-asistente-chatgpt-confirmar-desconectar"
					@clicked="desconectar"></btn-loader>
					<button
					type="button"
					class="connections__link"
					:disabled="desconectando"
					data-testid="config-asistente-chatgpt-cancelar-desconectar"
					@click="cancelar_desconectar">
						Cancelar
					</button>
				</div>
			</div>
		</template>

		<!-- Sin conectar: la dirección para copiar y los cinco pasos en ChatGPT. -->
		<template v-else-if="estado == 'sin_conectar'">
			<p
			class="connections__estado"
			data-testid="config-asistente-chatgpt-estado">
				<span>Sin conectar</span>
			</p>

			<div class="connections__campo">
				<p class="connections__etiqueta">Servidor</p>
				<div class="connections__url">
					<input
					type="text"
					class="form-control connections__input"
					:value="url"
					readonly
					spellcheck="false"
					aria-label="URL del servidor"
					data-testid="config-asistente-chatgpt-url"
					@focus="seleccionar_todo"
					@click="seleccionar_todo">
					<b-button
					size="sm"
					variant="outline-secondary"
					data-testid="config-asistente-chatgpt-copiar-url"
					@click="copiar_url">
						Copiar
					</b-button>
				</div>
			</div>

			<ol
			class="connections__pasos"
			data-testid="config-asistente-chatgpt-pasos">
				<li
				v-for="paso in pasos"
				:key="paso">{{ paso }}</li>
			</ol>
			<p class="connections__ayuda">
				Puede depender de tu plan de ChatGPT y de que el administrador de tu espacio lo permita (Business o Enterprise).
			</p>
		</template>
	</div>
</template>
<script>
// moment es lo que el sistema ya usa para fechas (acá la ficha va con el año entero: dd/mm/aaaa).
import moment from 'moment'
export default {
	name: 'ChatgptConnection',
	components: {
		BtnLoader: () => import('@/common-vue/components/BtnLoader'),
	},
	data() {
		return {
			// true si la última carga de la ficha falló con algo distinto de un 404/405 (ver cargar_ficha).
			error_de_carga: false,
			// Valor del switch «Puede importar Excel»: se copia de la ficha (watcher) y vuelve atrás si guardar falla.
			permiso_importar: false,
			guardando_permiso: false,
			// El segundo clic de «Desconectar» (ver el comentario del archivo: acá no va msgBoxConfirm).
			confirmando: false,
			desconectando: false,
			// El bloque plegable «Ver cómo conectar» de la tarjeta conectada.
			pasos_abiertos: false,
		}
	},
	computed: {
		/**
		 * Los pasos para conectar ChatGPT (guía oficial de OpenAI para servidores MCP personalizados). Una sola
		 * lista para las dos vistas (sin conectar y «Ver cómo conectar»).
		 *
		 * @returns {Array<String>}
		 */
		pasos() {
			return [
				'Entrá a chatgpt.com desde la computadora, en el navegador (desde la app del celular no se puede agregar).',
				'Andá a Aplicaciones (chatgpt.com/plugins) y tocá «+» → «Add custom MCP server» (en español, «Agregar servidor MCP personalizado»).',
				'Poné un nombre (por ejemplo «ComercioCity») y pegá la dirección de arriba.',
				'En autenticación elegí OAuth, aceptá el aviso y tocá «Create as a plugin».',
				'Instalá el plugin: se abre la pantalla de ComercioCity; poné tu documento y tu contraseña del sistema y tocá Permitir.',
				'Para usarlo, abrí una conversación nueva, escribí «@» y elegí ComercioCity.',
			]
		},
		/**
		 * La ficha de ChatGPT del store o null si todavía no se pidió.
		 *
		 * @returns {Object|null}
		 */
		ficha() {
			return this.$store.state.ai_chat.mcp_chatgpt
		},
		/**
		 * true si el API es viejo y no tiene la función (404/405).
		 *
		 * @returns {Boolean}
		 */
		no_disponible() {
			return this.$store.state.ai_chat.mcp_chatgpt_no_disponible
		},
		/**
		 * El estado de la tarjeta, uno solo por vez. «No disponible» le gana a todo (incluso a una ficha vieja
		 * que haya quedado en el store); la carga y su error sólo mientras NO haya ficha (con una ficha de una
		 * apertura anterior se muestra esa y se refresca por detrás, sin parpadeo).
		 *
		 * @returns {String} 'no_disponible' | 'cargando' | 'error' | 'conectada' | 'sin_conectar'
		 */
		estado() {
			if (this.no_disponible) {
				return 'no_disponible'
			}
			if (!this.ficha) {
				return this.error_de_carga ? 'error' : 'cargando'
			}
			return this.ficha.conectada ? 'conectada' : 'sin_conectar'
		},
		/**
		 * La dirección del servidor MCP que se pega en ChatGPT.
		 *
		 * @returns {String}
		 */
		url() {
			return this.ficha && this.ficha.url ? this.ficha.url : ''
		},
		/**
		 * dd/mm/aaaa desde cuándo está conectado (vacío si el API no mandó fecha).
		 *
		 * @returns {String}
		 */
		desde() {
			return this.ficha ? this.formatear_fecha(this.ficha.conectada_at, 'DD/MM/YYYY') : ''
		},
		/**
		 * dd/mm/aaaa HH:mm del último uso (vacío si todavía no se usó).
		 *
		 * @returns {String}
		 */
		ultimo_uso() {
			return this.ficha ? this.formatear_fecha(this.ficha.ultimo_uso_at, 'DD/MM/YYYY HH:mm') : ''
		},
		/**
		 * La línea de uso de la ficha conectada: «último uso dd/mm/aaaa HH:mm» o «todavía sin uso».
		 *
		 * @returns {String}
		 */
		detalle_uso() {
			return this.ultimo_uso ? 'último uso ' + this.ultimo_uso : 'todavía sin uso'
		},
	},
	watch: {
		/**
		 * La ficha cambió (se abrió el modal, se guardó el permiso, se desconectó): el switch muestra lo que
		 * dice el API y la confirmación de «Desconectar» se cierra si ya no hay conexión.
		 */
		ficha: {
			immediate: true,
			handler(ficha) {
				this.permiso_importar = !!ficha && ficha.puede_importar_excel === true
				if (!ficha || !ficha.conectada) {
					this.confirmando = false
				}
			},
		},
	},
	/**
	 * Al armarse la tarjeta (el modal es lazy: pasa en cada apertura) pide la ficha fresca.
	 */
	mounted() {
		this.cargar_ficha()
	},
	methods: {
		/**
		 * Pide la ficha de ChatGPT. Un 404 de un API viejo NO llega acá como error (el store lo convierte en
		 * `mcp_chatgpt_no_disponible` y resuelve); lo que sí llega es un 403, un 500 o un corte de red, y eso se
		 * muestra como «No pudimos consultar» con un Reintentar.
		 */
		cargar_ficha() {
			let self = this
			this.error_de_carga = false
			this.$store.dispatch('ai_chat/fetchMcpChatgpt')
				.catch(function (err) {
					self.error_de_carga = true
					console.log(err)
				})
		},
		/**
		 * Avisa al padre que copie la dirección del servidor (el padre ya resuelve el portapapeles dentro del modal).
		 */
		copiar_url() {
			this.$emit('copiar', this.url)
		},
		/**
		 * Un campo de sólo lectura se selecciona entero al tocarlo, así Ctrl+C también sirve.
		 *
		 * @param {Event} event
		 */
		seleccionar_todo(event) {
			if (event && event.target && typeof event.target.select == 'function') {
				event.target.select()
			}
		},
		/**
		 * Guarda el permiso «Puede importar Excel». El switch ya cambió de lado (v-model): si el API no lo
		 * guarda, vuelve a su valor anterior y avisa. Mientras guarda queda deshabilitado.
		 *
		 * @param {Boolean} puede El valor nuevo del switch.
		 */
		cambiar_permiso_importar(puede) {
			let self = this
			if (this.guardando_permiso) {
				return
			}
			this.guardando_permiso = true
			this.$store.dispatch('ai_chat/cambiarPermisoImportarExcelChatgpt', puede)
				.then(function () {
					self.guardando_permiso = false
				})
				.catch(function (err) {
					self.guardando_permiso = false
					self.permiso_importar = !puede
					console.log(err)
					self.$toast.error('No se pudo guardar el permiso')
				})
		},
		/**
		 * Primer clic de «Desconectar»: muestra la pregunta de confirmación.
		 */
		pedir_desconectar() {
			this.confirmando = true
		},
		/**
		 * Cierra la pregunta sin desconectar.
		 */
		cancelar_desconectar() {
			this.confirmando = false
		},
		/**
		 * Segundo clic: desconecta ChatGPT. Los tokens se revocan en el API y la tarjeta vuelve a «Sin conectar».
		 */
		desconectar() {
			let self = this
			if (this.desconectando) {
				return
			}
			this.desconectando = true
			this.$store.dispatch('ai_chat/desconectarMcpChatgpt')
				.then(function () {
					self.desconectando = false
					self.confirmando = false
					self.$toast.success('ChatGPT desconectado')
				})
				.catch(function (err) {
					self.desconectando = false
					console.log(err)
					self.$toast.error('No pudimos desconectar ChatGPT. Probá de nuevo.')
				})
		},
		/**
		 * Formatea un ISO del API con moment; vacío si no hay fecha o no se entiende (nunca «Invalid date»).
		 *
		 * @param {String|null} valor
		 * @param {String} formato Formato de moment.
		 * @returns {String}
		 */
		formatear_fecha(valor, formato) {
			if (!valor) {
				return ''
			}
			let fecha = moment(valor)
			return fecha.isValid() ? fecha.format(formato) : ''
		},
	},
}
</script>
