<template>
	<!--
		Sección «Conexiones» del modal de configuración del asistente (misión asistente-mcp, 22/9/2026; movida
		desde ConfiguracionAgente.vue por la misión config-asistente-consumo-plan, 14/12/2026).

		Dos tarjetas: Claude y ChatGPT.

		Claude es la conexión MCP de siempre, tal cual: el dueño genera una clave de conexión (POST
		api/mcp/conexion), la ve UNA sola vez con la configuración lista para pegar en Claude Code, Claude
		Desktop o la API de Anthropic, y puede revocarla. Contra un API viejo (404 en el GET) la tarjeta dice
		"Tu sistema todavía no tiene esta función" y el resto del modal sigue andando.

		ChatGPT es el componente ChatgptConnection (misión mcp-chatgpt-oauth, 14/12/2026): se conecta por OAuth
		desde la app de ChatGPT, sin clave. Contra un API viejo (404) su tarjeta dice «Disponible próximamente».

		Seis estados de la tarjeta de Claude, excluyentes, en este orden de prioridad (ver el computed
		`mcp_estado`): clave recién generada (se ve UNA vez, con los tres ejemplos para pegar) > API viejo sin
		la función > cargando > error de carga > conectada > sin conexión.

		🔴 La clave y los ejemplos viven en el estado LOCAL de este componente (`mcp_token`, `mcp_ejemplos`),
		nunca en el store, y se vacían al destruirse la sección (el modal es lazy: al cerrarlo se destruye): el
		API la devuelve una sola vez y acá tampoco se persiste en ningún lado del navegador.

		🔴 "Revocar" confirma con un SEGUNDO CLIC inline y no con $bvModal.msgBoxConfirm: el modal está forzado
		a z-index 1066 (ver Index.vue) y BootstrapVue le da a un segundo modal `base + índice` (1041 con el CSS
		de Bootstrap, modal-manager.js), así que el cuadro de confirmación quedaría DETRÁS del modal que lo
		disparó, sin poder clickearlo.
	-->
	<div class="connections">
		<div
		ref="conexion"
		class="connections__claude"
		data-testid="config-agente-conexion-mcp">
			<div class="connections__titulo">
				<span class="connections__logo"><i class="bi bi-chat-square-text" aria-hidden="true"></i></span>
				<div>
					<h6>Claude</h6>
					<p class="connections__intro">
				Con una clave de conexión, Claude Desktop, Claude Code o cualquier app compatible
				con MCP usa tu asistente con los datos de tu negocio. La clave se muestra una sola
				vez.
			</p>
				</div>
			</div>

			<!-- Clave recién generada: se ve una sola vez, con la configuración lista para pegar. -->
			<template v-if="mcp_estado == 'clave_nueva'">
				<div class="connections__campo">
					<p class="connections__etiqueta">Tu clave de conexión</p>
					<div class="connections__clave">
						<input
						type="text"
						class="form-control connections__input"
						:value="mcp_token"
						readonly
						spellcheck="false"
						aria-label="Clave de conexión"
						data-testid="config-agente-mcp-clave"
						@focus="seleccionar_todo"
						@click="seleccionar_todo">
						<b-button
						size="sm"
						variant="primary"
						data-testid="config-agente-mcp-copiar-clave"
						@click="copiar(mcp_token)">
							Copiar
						</b-button>
					</div>
					<p class="connections__aviso">Copiala ahora: no se vuelve a mostrar.</p>
				</div>

				<div
				v-if="mcp_url"
				class="connections__campo">
					<p class="connections__etiqueta">Servidor</p>
					<div class="connections__url">
						<input
						type="text"
						class="form-control connections__input"
						:value="mcp_url"
						readonly
						spellcheck="false"
						aria-label="URL del servidor"
						@focus="seleccionar_todo"
						@click="seleccionar_todo">
						<b-button
						size="sm"
						variant="outline-secondary"
						@click="copiar(mcp_url)">
							Copiar
						</b-button>
					</div>
				</div>

				<div
				v-if="ejemplos.length"
				class="connections__ejemplos">
					<div
					v-for="ejemplo in ejemplos"
					:key="ejemplo.clave"
					class="connections__ejemplo">
						<button
						type="button"
						class="connections__ejemplo-titulo"
						:class="{ 'connections__ejemplo-titulo--abierto': ejemplo_abierto == ejemplo.clave }"
						:aria-expanded="ejemplo_abierto == ejemplo.clave ? 'true' : 'false'"
						:aria-controls="'config-agente-mcp-ejemplo-' + ejemplo.clave"
						:data-testid="'config-agente-mcp-ejemplo-' + ejemplo.clave"
						@click="alternar_ejemplo(ejemplo.clave)">
							<i class="bi bi-chevron-right" aria-hidden="true"></i>
							{{ ejemplo.titulo }}
						</button>
						<b-collapse
						:id="'config-agente-mcp-ejemplo-' + ejemplo.clave"
						:visible="ejemplo_abierto == ejemplo.clave">
							<div class="connections__ejemplo-cuerpo">
								<pre class="connections__codigo">{{ ejemplo.texto }}</pre>
								<!-- Ayuda del bloque (hoy: el header anthropic-beta del ejemplo de la API), solo si el API la mandó. -->
								<p
								v-if="ejemplo.nota"
								class="connections__ayuda">
									{{ ejemplo.nota }}
								</p>
								<b-button
								size="sm"
								variant="outline-secondary"
								@click="copiar(ejemplo.texto)">
									Copiar
								</b-button>
							</div>
						</b-collapse>
					</div>
				</div>

				<div class="connections__acciones">
					<button
					type="button"
					class="connections__link"
					data-testid="config-agente-mcp-ocultar-clave"
					@click="olvidar_clave">
						Ya la copié, ocultar
					</button>
				</div>
			</template>

			<!-- API viejo: la ruta no existe. El resto del modal sigue andando. -->
			<p
			v-else-if="mcp_estado == 'no_disponible'"
			class="connections__nota"
			data-testid="config-agente-mcp-no-disponible">
				Tu sistema todavía no tiene esta función.
			</p>

			<p
			v-else-if="mcp_estado == 'cargando'"
			class="connections__nota">
				Consultando la conexión…
			</p>

			<!-- Un 403, un 500 o un corte de red (el 404 del API viejo no llega acá). -->
			<p
			v-else-if="mcp_estado == 'error'"
			class="connections__nota">
				No pudimos consultar la conexión.
				<button
				type="button"
				class="connections__link"
				@click="cargar_conexion">
					Reintentar
				</button>
			</p>

			<!-- Conectada: desde cuándo, último uso, la URL del servidor y las dos acciones. -->
			<template v-else-if="mcp_estado == 'conectada'">
				<p
				class="connections__estado"
				data-testid="config-agente-mcp-conectada">
					<span>
						<i class="bi bi-check-circle-fill" aria-hidden="true"></i>
						Conectada<template v-if="mcp_desde"> desde {{ mcp_desde }}</template>
					</span>
					<small v-if="mcp_conexion.ultimo_uso_at">
						Último uso: {{ fecha_con_hora(mcp_conexion.ultimo_uso_at) }}
					</small>
					<small v-else>Todavía no se usó.</small>
				</p>

				<div
				v-if="mcp_url"
				class="connections__campo">
					<p class="connections__etiqueta">Servidor</p>
					<div class="connections__url">
						<input
						type="text"
						class="form-control connections__input"
						:value="mcp_url"
						readonly
						spellcheck="false"
						aria-label="URL del servidor"
						data-testid="config-agente-mcp-url"
						@focus="seleccionar_todo"
						@click="seleccionar_todo">
						<b-button
						size="sm"
						variant="outline-secondary"
						data-testid="config-agente-mcp-copiar-url"
						@click="copiar(mcp_url)">
							Copiar
						</b-button>
					</div>
				</div>

				<!--
					El permiso «Puede importar Excel» de la clave (misión mcp-listas-excel): deja que la automatización
					conectada actualice artículos subiendo un Excel. Va apagado en una clave nueva. Sólo aparece si el API
					lo informa (un API viejo no manda `puede_importar_excel`: no hay nada que prender).
				-->
				<div
				v-if="mcp_permiso_disponible"
				class="connections__campo">
					<b-form-checkbox
					v-model="mcp_permiso_importar"
					switch
					:disabled="mcp_guardando_permiso"
					data-testid="config-agente-mcp-permiso-importar"
					@change="cambiar_permiso_importar">
						Puede importar Excel
					</b-form-checkbox>
					<p class="connections__ayuda">
						Permite que la automatización conectada actualice artículos subiendo un Excel. Una importación a la vez.
					</p>
				</div>

				<div
				v-if="!mcp_confirmando_revocacion"
				class="connections__acciones">
					<btn-loader
					:loader="mcp_generando"
					:block="false"
					size="sm"
					variant="outline-secondary"
					text="Generar una clave nueva"
					data-testid="config-agente-mcp-generar"
					@clicked="generar_clave"></btn-loader>
					<button
					type="button"
					class="connections__link connections__link--peligro"
					:disabled="mcp_generando"
					data-testid="config-agente-mcp-revocar"
					@click="pedir_revocar">
						Revocar
					</button>
					<p class="connections__ayuda">
						Al generar una clave nueva, la anterior deja de funcionar.
					</p>
				</div>

				<!-- El segundo clic de Revocar (ver el comentario de la sección). -->
				<div
				v-else
				class="connections__confirmacion">
					<span>¿Revocás la conexión? Las apps que la usan dejan de funcionar.</span>
					<div class="connections__acciones">
						<btn-loader
						:loader="mcp_revocando"
						:block="false"
						size="sm"
						variant="danger"
						text="Sí, revocar"
						data-testid="config-agente-mcp-confirmar-revocar"
						@clicked="revocar"></btn-loader>
						<button
						type="button"
						class="connections__link"
						:disabled="mcp_revocando"
						@click="cancelar_revocar">
							Cancelar
						</button>
					</div>
				</div>
			</template>

			<!-- Sin conexión: un solo botón. -->
			<div
			v-else
			class="connections__acciones">
				<btn-loader
				:loader="mcp_generando"
				:block="false"
				size="sm"
				text="Generar clave de conexión"
				data-testid="config-agente-mcp-generar"
				@clicked="generar_clave"></btn-loader>
			</div>
		</div>

		<!-- ChatGPT: su propia tarjeta (misión mcp-chatgpt-oauth). La copia de la URL la resuelve copiar() de acá. -->
		<chatgpt-connection @copiar="copiar"></chatgpt-connection>
	</div>
</template>
<script>
// moment es lo que el sistema ya usa para fechas (el mixin global `date()` lo envuelve, pero
// devuelve DD/MM/YY y acá la ficha va con el año entero: dd/mm/aaaa).
import moment from 'moment'
export default {
	components: {
		BtnLoader: () => import('@/common-vue/components/BtnLoader'),
		ChatgptConnection: () => import('@/components/asistente-ia/config/ChatgptConnection'),
	},
	data() {
		return {
			// Conexión MCP (misión asistente-mcp, 22/9/2026): estado local de la cuarta sección.
			// "Cargando" no tiene bandera propia: `mcp_estado` lo deriva de que todavía no haya
			// ficha en el store (con una ficha de una apertura anterior se muestra esa mientras se
			// refresca por detrás).
			mcp_error_de_carga: false,
			mcp_generando: false,
			mcp_revocando: false,
			// Permiso «Puede importar Excel» (misión mcp-listas-excel): el valor del switch y si se está guardando.
			// Se copia de la ficha del store (ver el watcher de `mcp_conexion`) y vuelve atrás si guardar falla.
			mcp_permiso_importar: false,
			mcp_guardando_permiso: false,
			// El segundo clic de "Revocar" (ver el comentario de la sección en el template: acá
			// no va msgBoxConfirm).
			mcp_confirmando_revocacion: false,
			// 🔴 La clave y los ejemplos que devuelve el POST viven SOLO acá, y se vacían al destruirse
			// la sección, o sea al cerrar el modal (beforeDestroy). El store guarda la ficha sin ellos.
			mcp_token: null,
			mcp_ejemplos: null,
			// Cuál de los bloques plegables de ejemplos está abierto: uno por vez, o ninguno.
			ejemplo_abierto: null,
		}
	},
	computed: {
		/**
		 * La ficha de la conexión MCP del store: { activa, nombre, creada_at, ultimo_uso_at, url }
		 * o null si todavía no se pidió. Nunca trae la clave (ver el comentario del store).
		 *
		 * @returns {Object|null}
		 */
		mcp_conexion() {
			return this.$store.state.ai_chat.mcp_conexion
		},
		mcp_no_disponible() {
			return this.$store.state.ai_chat.mcp_conexion_no_disponible
		},
		/**
		 * El estado de la sección de conexión, uno solo por vez. La clave recién generada le gana
		 * a todo (se muestra una sola vez y no puede taparla un refresco); después el API viejo;
		 * la carga y su error solo mientras NO haya ficha (con una ficha de una apertura anterior
		 * se muestra esa y se refresca por detrás, sin parpadeo).
		 *
		 * @returns {String} 'clave_nueva' | 'no_disponible' | 'cargando' | 'error' | 'conectada' | 'sin_conexion'
		 */
		mcp_estado() {
			if (this.mcp_token) {
				return 'clave_nueva'
			}
			if (this.mcp_no_disponible) {
				return 'no_disponible'
			}
			if (!this.mcp_conexion) {
				return this.mcp_error_de_carga ? 'error' : 'cargando'
			}
			return this.mcp_conexion.activa ? 'conectada' : 'sin_conexion'
		},
		mcp_url() {
			return this.mcp_conexion && this.mcp_conexion.url ? this.mcp_conexion.url : null
		},
		/**
		 * true si el API informó el permiso «Puede importar Excel» en la ficha (un API viejo no lo manda).
		 *
		 * @returns {Boolean}
		 */
		mcp_permiso_disponible() {
			return !!this.mcp_conexion && typeof this.mcp_conexion.puede_importar_excel == 'boolean'
		},
		mcp_desde() {
			return this.mcp_conexion ? this.fecha_corta(this.mcp_conexion.creada_at) : ''
		},
		/**
		 * Los bloques de configuración lista para pegar, en el orden en que los va a buscar el
		 * dueño. Solo los que el API mandó como texto: si un API futuro suma o saca uno, acá no
		 * se rompe nada.
		 *
		 * @returns {Array} [{ clave, titulo, texto, nota }] (nota: string o null)
		 */
		ejemplos() {
			let self = this
			let bloques = [
				{ clave: 'claude_code', titulo: 'Claude Code' },
				{ clave: 'claude_desktop', titulo: 'Claude Desktop' },
				{ clave: 'anthropic_api', titulo: 'API de Anthropic' },
			]
			let lista = []
			bloques.forEach(function (bloque) {
				let texto = self.mcp_ejemplos ? self.mcp_ejemplos[bloque.clave] : null
				if (typeof texto == 'string' && texto != '') {
					// La nota de un bloque (hoy solo `anthropic_api_nota`: el aviso del header
					// `anthropic-beta`, porque ese ejemplo es JSON puro y el header no entra ahí) va
					// como texto de ayuda debajo del snippet, y SOLO si el API la mandó como string
					// no vacío. Un API viejo no la manda y no cambia nada.
					let nota = self.mcp_ejemplos[bloque.clave + '_nota']
					lista.push({
						clave: bloque.clave,
						titulo: bloque.titulo,
						texto: texto,
						nota: typeof nota == 'string' && nota != '' ? nota : null,
					})
				}
			})
			return lista
		},
	},
	watch: {
		/**
		 * La ficha de la conexión cambió (se abrió el modal, se generó una clave nueva, se revocó, se guardó el
		 * permiso): el switch de «Puede importar Excel» muestra lo que dice el API.
		 */
		mcp_conexion: {
			immediate: true,
			handler(ficha) {
				this.mcp_permiso_importar = !!ficha && ficha.puede_importar_excel === true
			},
		},
	},
	/**
	 * Al armarse la sección (el modal es lazy: pasa en cada apertura): pide la ficha de la conexión MCP fresca.
	 */
	mounted() {
		this.cargar_conexion()
	},
	/**
	 * Al destruirse la sección (el modal lazy la destruye al cerrarse: por Guardar, Cancelar, la X o Escape)
	 * la clave se olvida: el API la devolvió una sola vez y acá tampoco queda viva en memoria mientras el
	 * modal está cerrado.
	 */
	beforeDestroy() {
		this.olvidar_clave()
	},
	methods: {
		/**
		 * Pide la ficha de la conexión MCP. Un 404 de un API viejo NO llega acá como error (el
		 * store lo convierte en `mcp_conexion_no_disponible` y resuelve); lo que sí llega es un
		 * 403, un 500 o un corte de red, y eso se muestra como "No pudimos consultar" con un
		 * Reintentar, para que la sección no diga "Consultando…" para siempre.
		 */
		cargar_conexion() {
			let self = this
			this.mcp_error_de_carga = false
			this.$store.dispatch('ai_chat/fetchMcpConexion')
				.catch(function (err) {
					self.mcp_error_de_carga = true
					console.log(err)
				})
		},
		/**
		 * Vacía lo que solo puede verse una vez: la clave, sus ejemplos, el bloque abierto y el
		 * segundo clic de Revocar. Es también el "Ya la copié, ocultar" de la clave nueva.
		 */
		olvidar_clave() {
			this.mcp_token = null
			this.mcp_ejemplos = null
			this.ejemplo_abierto = null
			this.mcp_confirmando_revocacion = false
		},
		/**
		 * Genera una clave de conexión (la primera, o una nueva: el API revoca la anterior). La
		 * clave y los ejemplos quedan en el estado local para mostrarse UNA vez; la ficha sin
		 * ellos ya la dejó en el store la acción.
		 */
		generar_clave() {
			let self = this
			if (this.mcp_generando) {
				return
			}
			this.mcp_generando = true
			this.mcp_confirmando_revocacion = false
			this.$store.dispatch('ai_chat/crearMcpConexion')
				.then(function (data) {
					self.mcp_generando = false
					if (!data || !data.token) {
						self.$toast.error('El sistema no devolvió la clave. Probá de nuevo.')
						return
					}
					self.mcp_token = data.token
					self.mcp_ejemplos = data.ejemplos && typeof data.ejemplos == 'object' ? data.ejemplos : null
					self.ejemplo_abierto = null
				})
				.catch(function (err) {
					self.mcp_generando = false
					console.log(err)
					self.$toast.error(self.mensaje_del_api(err, 'No pudimos generar la clave. Probá de nuevo.'))
				})
		},
		/**
		 * Guarda el permiso «Puede importar Excel» de la clave. El switch ya cambió de lado (v-model): si el API
		 * no lo guarda, vuelve a su valor anterior y avisa. Mientras guarda queda deshabilitado.
		 *
		 * @param {Boolean} puede El valor nuevo del switch.
		 */
		cambiar_permiso_importar(puede) {
			let self = this
			if (this.mcp_guardando_permiso) {
				return
			}
			this.mcp_guardando_permiso = true
			this.$store.dispatch('ai_chat/cambiarPermisoImportarExcelMcp', puede)
				.then(function () {
					self.mcp_guardando_permiso = false
				})
				.catch(function (err) {
					self.mcp_guardando_permiso = false
					self.mcp_permiso_importar = !puede
					console.log(err)
					self.$toast.error('No se pudo guardar el permiso')
				})
		},
		pedir_revocar() {
			this.mcp_confirmando_revocacion = true
		},
		cancelar_revocar() {
			this.mcp_confirmando_revocacion = false
		},
		/**
		 * Revoca la conexión (es el segundo clic). La clave deja de autenticar en el acto y la
		 * ficha del store pasa a `activa: false`, con lo que la sección vuelve al botón de generar.
		 */
		revocar() {
			let self = this
			if (this.mcp_revocando) {
				return
			}
			this.mcp_revocando = true
			this.$store.dispatch('ai_chat/revocarMcpConexion')
				.then(function () {
					self.mcp_revocando = false
					self.olvidar_clave()
					self.$toast.success('Conexión revocada')
				})
				.catch(function (err) {
					self.mcp_revocando = false
					console.log(err)
					self.$toast.error(self.mensaje_del_api(err, 'No pudimos revocar la conexión. Probá de nuevo.'))
				})
		},
		alternar_ejemplo(clave) {
			this.ejemplo_abierto = this.ejemplo_abierto == clave ? null : clave
		},
		/**
		 * Un campo de solo lectura se selecciona entero al tocarlo, así Ctrl+C también sirve.
		 */
		seleccionar_todo(event) {
			if (event && event.target && typeof event.target.select == 'function') {
				event.target.select()
			}
		},
		/**
		 * Copia al portapapeles y avisa con un toast. navigator.clipboard no existe fuera de
		 * HTTPS y puede estar bloqueado por permisos, así que queda el camino viejo del textarea
		 * (mismo criterio que el código de vinculación de sale-print-buttons).
		 *
		 * @param {String} texto
		 */
		copiar(texto) {
			let self = this
			if (!texto) {
				return
			}
			if (navigator.clipboard && navigator.clipboard.writeText) {
				navigator.clipboard.writeText(texto)
					.then(function () {
						self.$toast.success('Copiado')
					})
					.catch(function () {
						self.copiar_con_textarea_temporal(texto)
					})
				return
			}
			this.copiar_con_textarea_temporal(texto)
		},
		/**
		 * El camino viejo: un textarea temporal + execCommand('copy'). Se cuelga ADENTRO del
		 * modal (this.$refs.conexion) y no de <body>: BootstrapVue devuelve el foco al modal en
		 * cuanto algo de afuera lo toma, y sin foco en el textarea no hay selección que copiar.
		 *
		 * @param {String} texto
		 */
		copiar_con_textarea_temporal(texto) {
			let contenedor = this.$refs.conexion || document.body
			let textarea = document.createElement('textarea')
			textarea.value = texto
			textarea.setAttribute('readonly', '')
			textarea.setAttribute('aria-hidden', 'true')
			textarea.style.position = 'absolute'
			textarea.style.left = '-9999px'
			textarea.style.top = '0'
			contenedor.appendChild(textarea)
			textarea.select()
			try {
				document.execCommand('copy')
				this.$toast.success('Copiado')
			} catch (error) {
				this.$toast.error('No se pudo copiar. Seleccioná el texto a mano y copialo con Ctrl+C.')
			}
			contenedor.removeChild(textarea)
		},
		/**
		 * El mensaje del API si lo mandó (403 del gate, 422, etc.), o el genérico. Un 401 se
		 * traduce: Laravel manda "Unauthenticated." crudo, y lo que el dueño puede hacer con eso
		 * es volver a entrar (con la sesión caída, el resto del modal tampoco va a andar).
		 *
		 * @param {Object} err
		 * @param {String} generico
		 * @returns {String}
		 */
		mensaje_del_api(err, generico) {
			let response = err && err.response ? err.response : null
			if (response && response.status == 401) {
				return 'Tu sesión venció. Volvé a entrar y probá de nuevo.'
			}
			return response && response.data && response.data.message
				? response.data.message
				: generico
		},
		/**
		 * dd/mm/aaaa a partir de un ISO del API (con la Z: moment lo pasa a hora local).
		 * Vacío si no hay fecha o no se entiende, para que la ficha no muestre "Invalid date".
		 *
		 * @param {String|null} valor
		 * @returns {String}
		 */
		fecha_corta(valor) {
			if (!valor) {
				return ''
			}
			let fecha = moment(valor)
			return fecha.isValid() ? fecha.format('DD/MM/YYYY') : ''
		},
		/**
		 * dd/mm/aaaa HH:mm, mismo criterio que fecha_corta.
		 *
		 * @param {String|null} valor
		 * @returns {String}
		 */
		fecha_con_hora(valor) {
			if (!valor) {
				return ''
			}
			let fecha = moment(valor)
			return fecha.isValid() ? fecha.format('DD/MM/YYYY HH:mm') : ''
		},
	},
}
</script>
<style lang="sass">
// Las dos tarjetas de «Conexiones»: Claude (con su ficha MCP, que tiene estado y acciones) y ChatGPT
// (con su propio componente). Mismo molde visual: borde, radio y fondo de tarjeta, todo con tokens del tema, así
// el modo oscuro sale solo.
.connections
	display: flex
	flex-direction: column
	gap: 14px
	min-width: 0

	&__claude, &__chatgpt
		display: flex
		flex-direction: column
		gap: 12px
		min-width: 0
		padding: 16px
		border-radius: 12px
		border: 1.5px solid var(--color-border)
		background: var(--bg-card)

	// ChatGPT con el API viejo («Disponible próximamente»): la tarjeta se ve atenuada, sin hover ni acción.
	&__chatgpt--proximamente
		background: var(--bg-section)

	// Encabezado de cada tarjeta: el ícono y, al lado, el nombre con su frase.
	&__titulo
		display: flex
		align-items: flex-start
		gap: 12px
		min-width: 0

		h6
			font-size: .98rem
			font-weight: 700
			color: var(--color-text-primary)
			margin: 0 0 4px 0

	&__logo
		display: flex
		align-items: center
		justify-content: center
		flex: 0 0 38px
		width: 38px
		height: 38px
		border-radius: 10px
		background: var(--config-panel-activo-bg)
		color: var(--config-panel-activo-texto)
		font-size: 1.1rem

	// La etiqueta «Disponible próximamente» al lado de ChatGPT.
	&__etiqueta-proximamente
		display: inline-block
		margin-left: 6px
		padding: 2px 8px
		border-radius: 20px
		background: var(--config-panel-nav-hover)
		color: var(--color-text-secondary)
		font-size: .7rem
		font-weight: 600
		vertical-align: middle

	&__intro
		font-size: .8rem
		line-height: 1.35
		color: var(--color-text-secondary)
		margin: 0

	// Cargando / no disponible / error: una línea discreta, sin caja.
	&__nota
		font-size: .85rem
		color: var(--color-text-secondary)
		margin: 0

	// "Conectada desde…" con el tilde en el único verde del tema que tiene contraparte oscura
	// (--caja-abierta-acento, el mismo del resultado de una tarjeta de AccionCard), y el último
	// uso debajo, atenuado.
	&__estado
		display: flex
		flex-direction: column
		gap: 2px
		font-size: .9rem
		font-weight: 600
		color: var(--color-text-primary)
		margin: 0

		i
			color: var(--caja-abierta-acento)
			margin-right: 4px

		small
			font-size: .8rem
			font-weight: 400
			color: var(--color-text-secondary)

	&__campo
		display: flex
		flex-direction: column
		gap: 4px
		min-width: 0

	&__etiqueta
		font-size: .72rem
		letter-spacing: .04em
		text-transform: uppercase
		color: var(--color-text-secondary)
		margin: 0

	// La clave y la URL comparten el molde: un campo de solo lectura que ocupa el ancho y el
	// botón Copiar pegado a la derecha. El `min-width: 0` del input es lo que evita que un token
	// largo empuje el botón fuera del modal a 375 px. El input es un `form-control` del sistema:
	// sólo se le pone la tipografía monoespaciada, que le sirve a una clave.
	&__clave, &__url
		display: flex
		align-items: center
		gap: 8px
		min-width: 0

	&__input
		flex: 1 1 auto
		min-width: 0
		font-family: SFMono-Regular, Menlo, Consolas, monospace
		text-overflow: ellipsis

	&__aviso
		font-size: .8rem
		color: var(--btn-peligro-texto)
		margin: 0

	// Los botones se envuelven a la línea siguiente cuando no entran (375 px), nunca desbordan.
	&__acciones
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px 14px

	&__ayuda
		flex-basis: 100%
		font-size: .75rem
		color: var(--color-text-secondary)
		margin: 0

	// Un botón que se lee como texto (Revocar, Reintentar, Cancelar, ocultar la clave): sin
	// fondo, sin borde y sin la sombra que common-vue/sass/_inputs.sass le pone a todo <button>.
	&__link
		background: none
		border: none
		padding: 0
		box-shadow: none
		font-size: .85rem
		color: var(--color-primary)

		&:hover
			text-decoration: underline

		&:disabled
			opacity: .5
			cursor: default
			text-decoration: none

		&--peligro
			color: var(--btn-peligro-texto)

		// Un link que va alineado a la izquierda de una columna (no se estira) y no se parte.
		&--izquierda
			align-self: flex-start

	// Los pasos para conectar en ChatGPT: lista ordenada, con la sangría justa para que el número no se corte a 375 px.
	&__pasos
		margin: 0
		padding-left: 20px
		font-size: .85rem
		line-height: 1.45
		color: var(--color-text-primary)

		li + li
			margin-top: 4px

	// El segundo clic de Revocar: la pregunta y los dos botones, en una caja atenuada.
	&__confirmacion
		display: flex
		flex-direction: column
		gap: 10px
		padding: 10px 12px
		border-radius: 10px
		font-size: .85rem
		color: var(--color-text-primary)
		background: var(--bg-section)
		border: 1px solid var(--color-border-secondary)

	// Los bloques plegables de configuración lista para pegar: una lista con renglones
	// separados por una línea, sin caja adentro de la caja.
	&__ejemplos
		display: flex
		flex-direction: column
		min-width: 0
		border-top: 1px solid var(--color-border-secondary)

	&__ejemplo
		min-width: 0
		border-bottom: 1px solid var(--color-border-secondary)

	&__ejemplo-titulo
		display: flex
		align-items: center
		gap: 8px
		width: 100%
		padding: 10px 0
		background: none
		border: none
		box-shadow: none
		text-align: left
		font-size: .88rem
		font-weight: 600
		color: var(--color-text-primary)

		i
			font-size: .75rem
			color: var(--color-text-secondary)
			transition: transform .15s ease

		&--abierto i
			transform: rotate(90deg)

	&__ejemplo-cuerpo
		display: flex
		flex-direction: column
		align-items: flex-start
		gap: 8px
		padding: 0 0 12px 0

	// El snippet: se envuelve y se parte donde haga falta (una URL o una clave no tienen
	// espacios), así NUNCA desborda el modal a 375 px ni genera scroll horizontal. Sin
	// overflow-x: si algo no entra, se parte; no se esconde ni se scrollea. El `overflow: visible`
	// pisa el `overflow: auto` que el reboot de Bootstrap le pone a todo <pre>.
	&__codigo
		width: 100%
		max-width: 100%
		margin: 0
		padding: 10px 12px
		border-radius: 8px
		border: 1px solid var(--color-border-secondary)
		background: var(--bg-section)
		color: var(--color-text-primary)
		font-family: SFMono-Regular, Menlo, Consolas, monospace
		font-size: .8rem
		line-height: 1.45
		white-space: pre-wrap
		word-break: break-all
		overflow-wrap: anywhere
		overflow: visible

@media (prefers-reduced-motion: reduce)
	.connections__ejemplo-titulo i
		transition: none
</style>
