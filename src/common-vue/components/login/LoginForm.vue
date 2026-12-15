<template>
	<div
		class="login-form"
		:class="split_layout ? 'login-form--split' : 'login-form--modern'"
	>
		<div class="login-form__welcome">
			<!-- Título principal del formulario de acceso -->
			<h2 class="login-form__welcome-title">
				Bienvenido
			</h2>
			<!-- Subtítulo orientativo que describe la acción esperada -->
			<p class="login-form__welcome-text">
				Iniciá sesión para acceder a tu panel
			</p>
		</div>
		<!-- Campo de identificación por número de documento -->
		<div class="login-form__field">
			<label
				class="login-form__label"
				for="doc_number"
			>
				Numero de documento
			</label>
			<div class="login-form__input-row">
				<span
					class="login-form__input-icon"
					aria-hidden="true"
				>
					<svg
						class="login-form__icon-svg"
						viewBox="0 0 24 24"
						xmlns="http://www.w3.org/2000/svg"
					>
						<path fill="currentColor" d="M12 12a4 4 0 100-8 4 4 0 000 8zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5z" />
					</svg>
				</span>
				<b-form-input
					class="login-form__control"
					@keyup.enter="login"
					v-model="form.doc_number"
					name="doc_number"
					id="doc_number"
					dusk="doc_number"
					data-testid="login-doc-number"
					autocomplete="username"
					:placeholder="doc_number_placeholder"
				/>
			</div>
		</div>
		<div class="login-form__field">
			<label
				class="login-form__label"
				for="password"
			>
				Contraseña
			</label>
			<div class="login-form__input-row">
				<span
					class="login-form__input-icon"
					aria-hidden="true"
				>
					<svg
						class="login-form__icon-svg"
						viewBox="0 0 24 24"
						xmlns="http://www.w3.org/2000/svg"
					>
						<path fill="currentColor" d="M18 8h-1V6a5 5 0 10-10 0v2H6a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V10a2 2 0 00-2-2zM9 6a3 3 0 116 0v2H9V6z" />
					</svg>
				</span>
				<b-form-input
					class="login-form__control"
					@keyup.enter="login"
					v-model="form.password"
					name="password"
					id="password"
					type="password"
					dusk="password"
					data-testid="login-password"
					autocomplete="current-password"
					:placeholder="password_placeholder"
				/>
			</div>
		</div>
		<!-- Recordarme: solo en layout clásico (no aparece en split-screen del mockup) -->
		<div
			v-if="!split_layout"
			class="login-form__remember"
		>
			<b-form-checkbox
				v-model="form.remember"
				:value="1"
				:unchecked-value="0"
			>
				Recordarme
			</b-form-checkbox>
		</div>
		<btn-loader
			class="login-form__submit"
			:class="{ 'login-form__submit--with-arrow': split_layout }"
			@clicked="login"
			text="Iniciar sesión"
			name="login"
			data-testid="login-submit"
			:loader="loading"
			variant="primary"
		/>
		<!--
			Autodiagnóstico de conexión (misión servian-login-otro-dispositivo): aparece cuando el login falla
			sin respuesta del servidor. Dice la causa probable y deja copiar el detalle para soporte.
		-->
		<div
			v-if="diagnosticando || diagnostico"
			class="login-form__diagnostic"
			data-testid="login-diagnostico-conexion"
		>
			<b-alert
				show
				variant="warning"
				class="mb-0"
			>
				<div v-if="diagnosticando">
					Revisando la conexión…
				</div>
				<div v-else>
					<strong class="login-form__diagnostic-title">{{ diagnostico.titulo }}</strong>
					<p class="login-form__diagnostic-text">
						{{ diagnostico.mensaje }}
					</p>
					<ul class="login-form__diagnostic-steps">
						<li
							v-for="(paso, indice) in diagnostico.pasos"
							:key="indice"
						>
							{{ paso }}
						</li>
					</ul>
					<b-button
						size="sm"
						variant="outline-secondary"
						data-testid="login-diagnostico-copiar"
						@click="copiar_detalle_diagnostico"
					>
						{{ detalle_copiado ? 'Detalle copiado' : 'Copiar detalle para soporte' }}
					</b-button>
					<details
						ref="diagnostico_detalle_caja"
						class="login-form__diagnostic-details"
					>
						<summary>Detalle técnico</summary>
						<pre
							ref="diagnostico_detalle_texto"
							class="login-form__diagnostic-pre"
							data-testid="login-diagnostico-detalle"
						>{{ diagnostico.detalle }}</pre>
					</details>
				</div>
			</b-alert>
		</div>
		<!-- Recuperar contraseña: visible en los dos layouts (en el partido llevaba v-if y nunca se dibujaba) -->
		<div class="login-form__forgot-wrap">
			<b-link
				class="login-form__forgot-link"
				data-testid="login-olvide-mi-contrasena"
				:to="{ name: 'passwordReset', params: { view: 'email' } }"
			>
				Olvidé mi contraseña
			</b-link>
		</div>
		<!--
			Aparece cuando el candado de sesión única rechaza el login (otro dispositivo lo tiene
			tomado). El botón primario NO cierra sesión ahí a mano: dispara login-forzado, que
			expulsa a ese dispositivo por broadcast (ver src/mixins/broadcast.js) y loguea acá.
		-->
		<b-modal
			id="sesion-en-otro-dispositivo"
			title="Tu cuenta está en uso en otro dispositivo"
			:no-close-on-backdrop="true"
			centered
			hide-footer
			data-testid="modal-sesion-en-otro-dispositivo"
		>
			<p>
				Tu cuenta está siendo utilizada en otro dispositivo. Podés esperar
				{{ wait_minutes }} {{ wait_minutes == 1 ? 'minuto' : 'minutos' }}, o cerrar esa
				sesión ahora mismo para ingresar acá.
			</p>
			<div class="login-form__lock-modal-buttons">
				<b-button
					variant="secondary"
					data-testid="cancelar-forzar-login"
					@click="$bvModal.hide('sesion-en-otro-dispositivo')"
				>
					Cancelar
				</b-button>
				<b-button
					variant="danger"
					data-testid="forzar-login"
					:disabled="forcing_login"
					@click="forzar_login"
				>
					Cerrar la otra sesión e ingresar acá
				</b-button>
			</div>
		</b-modal>
	</div>
</template>
<script>
import BtnLoader from '@/common-vue/components/BtnLoader'
import { es_respuesta_de_actualizacion } from '@/utils/actualizacion_del_sistema'
import { es_respuesta_de_bloqueo } from '@/utils/sistema_bloqueado'
import { diagnosticar_conexion, es_error_de_red } from '@/utils/diagnostico_de_login'

export default {
	components: {
		BtnLoader,
	},
	props: {
		/**
		 * Activa el layout split-screen (mockup): sin recordarme. El enlace de recuperar contraseña
		 * se muestra en ambos layouts.
		 */
		split_layout: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		// Estado del formulario de login enviado al endpoint `login`
		return {
			form: {
				doc_number: '',
				password: '',
				remember: 0,
			},
			loading: false,
			/** Minutos que muestra el modal de candado tomado (user_last_activity_wait_minutes). */
			wait_minutes: 0,
			/** Evita doble click mientras /login-forzado está en vuelo. */
			forcing_login: false,
			/** Resultado del autodiagnóstico de conexión ({codigo, titulo, mensaje, pasos, detalle}) o null. */
			diagnostico: null,
			/** Verdadero mientras corren las pruebas del autodiagnóstico. */
			diagnosticando: false,
			/** Verdadero un momento después de copiar el detalle para soporte (cambia el texto del botón). */
			detalle_copiado: false,
			/** Número del último diagnóstico lanzado: descarta resultados viejos si se reintenta el login. */
			diagnostico_secuencia: 0,
		}
	},
	computed: {
		/**
		 * Placeholder del campo contraseña (tono alineado al mockup).
		 *
		 * @returns {string}
		 */
		password_placeholder() {
			return 'Ingresá tu contraseña'
		},
		/**
		 * Placeholder del documento según layout activo.
		 *
		 * @returns {string}
		 */
		doc_number_placeholder() {
			if (this.split_layout) {
				return 'Ingresá tu número de documento'
			}
			return 'Ingrese su Numero de documento'
		},
	},
	methods: {
		/**
		 * Sincroniza los valores del DOM con el formulario cuando el navegador autocompleta
		 * los campos sin disparar v-model (caso frecuente tras cerrar sesión y recargar).
		 *
		 * @returns {void}
		 */
		sync_autofill_values() {
			/** Campo de documento en el DOM. */
			const doc_number_input = document.getElementById('doc_number')
			/** Campo de contraseña en el DOM. */
			const password_input = document.getElementById('password')

			if (doc_number_input && doc_number_input.value) {
				this.form.doc_number = doc_number_input.value
			}
			if (password_input && password_input.value) {
				this.form.password = password_input.value
			}
		},
		/**
		 * Envía credenciales al backend y actualiza el store de autenticación si el login es válido.
		 *
		 * @returns {void}
		 */
		login() {
			this.sync_autofill_values()

			if (this.check() && !this.loading) {
				// Un nuevo intento borra el diagnóstico anterior (y descarta el que estuviera corriendo).
				this.diagnostico_secuencia++
				this.diagnostico = null
				this.diagnosticando = false
				this.detalle_copiado = false
				this.loading = true
				this.$axios.get('/sanctum/csrf-cookie')
					.then(() => {
						return this.$axios.post('login', this.form)
					})
					.then(res => {
						this.loading = false
						if (res.data.login) {
							this.aplicar_login_exitoso(res.data.user)
						} else if (res.data.user_last_activity) {
							// El modal reemplaza al toast: ya explica lo mismo y, a diferencia de
							// un toast que se autodestruye, deja la opción de forzar el ingreso.
							this.wait_minutes = res.data.user_last_activity_wait_minutes || 0
							this.$bvModal.show('sesion-en-otro-dispositivo')
						} else {
							this.$toast.error('Sus credenciales son incorrectas, controle que este ingresando desde el link correspondiente a su negocio: TU-NEGOCIO.comerciocity.com', {
								duration: 10000,
							})
						}
					})
					.catch(err => {
						console.log(err)
						this.loading = false
						/*
							Prueba gratuita vencida (misión prueba-experiencia-empresa, 3/11/2026): la API
							contesta 403 `prueba_vencida` y el interceptor de main.js ya mandó a «Tu prueba
							terminó». No es un error de ingreso.
						*/
						if (err && err.response && err.response.status === 403
							&& err.response.data && err.response.data.error === 'prueba_vencida') {
							return
						}
						/*
							Sistema en actualización (misión aviso-actualizacion-sistema, 25/11/2026): la API
							contesta 503 `sistema_actualizando` y el interceptor de main.js ya dejó el aviso en
							la tarjeta de arriba del formulario (mismo texto que manda la API). Es un estado
							normal, no un error de ingreso: sin toast.
						*/
						if (es_respuesta_de_actualizacion(err)) {
							return
						}
						// Sistema bloqueado por cobranza: el interceptor de main.js ya mandó a su pantalla; sin toast.
						if (es_respuesta_de_bloqueo(err)) {
							return
						}
						/*
							Falla de conexión (misión servian-login-otro-dispositivo, 15/12/2026): el pedido no obtuvo
							respuesta del servidor. «Recargá la página» no ayuda: se prueba el acceso a la API y se
							muestra la causa probable. El toast global de main.js («No pudimos conectarnos…») sigue.
						*/
						if (es_error_de_red(err)) {
							this.diagnosticar_falla_de_conexion()
							return
						}
						this.$toast.error('Error al ingresar. Recargá la página e intentá de nuevo.')
					})
			}
		},
		/**
		 * Corre el autodiagnóstico de conexión cuando el login falló sin respuesta del servidor y deja el
		 * resultado en `diagnostico`. No bloquea el formulario: `loading` ya volvió a false.
		 *
		 * @returns {void}
		 */
		diagnosticar_falla_de_conexion() {
			// Referencia al componente dentro de los callbacks de la promesa.
			let self = this
			// Número de este diagnóstico: si el usuario reintenta, el resultado viejo se descarta.
			let secuencia = ++this.diagnostico_secuencia
			this.diagnostico = null
			this.detalle_copiado = false
			this.diagnosticando = true
			// Dirección de la API sin la barra final ni el «/api» del final (el util agrega «/api/...»).
			let api_url = String(this.$axios.defaults.baseURL || '').replace(/\/+$/, '').replace(/\/api$/, '')
			diagnosticar_conexion({
				api_url: api_url,
				spa_url: window.location.origin,
				en_linea: navigator.onLine,
				user_agent: navigator.userAgent,
			}).then(function (resultado) {
				if (secuencia !== self.diagnostico_secuencia) {
					return
				}
				self.diagnostico = resultado
				self.diagnosticando = false
			})
		},
		/**
		 * Copia al portapapeles el detalle técnico del diagnóstico para mandarlo a soporte. Si el navegador
		 * no tiene portapapeles (o lo rechaza), abre «Detalle técnico» y deja el texto seleccionado.
		 *
		 * @returns {void}
		 */
		copiar_detalle_diagnostico() {
			if (!this.diagnostico) {
				return
			}
			// Referencia al componente dentro de los callbacks de la promesa.
			let self = this
			// Texto a copiar.
			let detalle = this.diagnostico.detalle
			if (navigator.clipboard && navigator.clipboard.writeText) {
				navigator.clipboard.writeText(detalle)
					.then(function () {
						self.detalle_copiado = true
					})
					.catch(function () {
						self.seleccionar_detalle_diagnostico()
					})
				return
			}
			this.seleccionar_detalle_diagnostico()
		},
		/**
		 * Abre «Detalle técnico» y selecciona su texto para que la persona lo copie con Ctrl+C.
		 *
		 * @returns {void}
		 */
		seleccionar_detalle_diagnostico() {
			// Caja desplegable y texto del detalle.
			let caja = this.$refs.diagnostico_detalle_caja
			let texto = this.$refs.diagnostico_detalle_texto
			if (!caja || !texto) {
				return
			}
			caja.open = true
			// Selección del contenido completo del <pre>.
			let rango = document.createRange()
			rango.selectNodeContents(texto)
			let seleccion = window.getSelection()
			seleccion.removeAllRanges()
			seleccion.addRange(rango)
		},
		/**
		 * Botón del modal "cuenta en uso en otro dispositivo": vuelve a mandar las mismas
		 * credenciales a /login-forzado, que expulsa al otro dispositivo por broadcast (el
		 * listener vive en src/mixins/broadcast.js) y loguea acá en la misma respuesta.
		 *
		 * @returns {void}
		 */
		forzar_login() {
			if (this.forcing_login) {
				return
			}
			this.forcing_login = true
			this.$axios.post('login-forzado', this.form)
				.then(res => {
					this.forcing_login = false
					if (res.data.login) {
						this.$bvModal.hide('sesion-en-otro-dispositivo')
						this.aplicar_login_exitoso(res.data.user)
					} else {
						this.$toast.error('No se pudo cerrar la otra sesión. Probá de nuevo en unos segundos.', {
							duration: 10000,
						})
					}
				})
				.catch(err => {
					console.log(err)
					this.forcing_login = false
					// Sistema en actualización: la tarjeta del login ya lo explica (ver login()).
					if (es_respuesta_de_actualizacion(err)) {
						this.$bvModal.hide('sesion-en-otro-dispositivo')
						return
					}
					// Sistema bloqueado por cobranza: el interceptor ya navegó a su pantalla (ver login()).
					if (es_respuesta_de_bloqueo(err)) {
						this.$bvModal.hide('sesion-en-otro-dispositivo')
						return
					}
					this.$toast.error('No se pudo cerrar la otra sesión. Probá de nuevo en unos segundos.')
				})
		},
		/**
		 * Ramas compartidas por login() y forzar_login() cuando el backend confirma `login: true`:
		 * el toast de modo mantenimiento (login maestro) y los commits al store de auth.
		 *
		 * @param {Object} user Usuario devuelto por /login o /login-forzado.
		 * @returns {void}
		 */
		aplicar_login_exitoso(user) {
			if (user && user.master_login_mode == 'login') {
				this.$toast.warning('Modo mantenimiento: no se descargaran articulos offline', {
					duration: 6000,
					position: 'top-right',
				})
			} else if (user && user.master_login_mode == 'login_full') {
				this.$toast.success('Modo mantenimiento full: se descargaran articulos offline', {
					duration: 6000,
					position: 'top-right',
				})
			}
			this.$store.commit('auth/setUser', user)
			this.$store.commit('auth/setAuthenticated', true)
		},
		/**
		 * Valida que existan credenciales antes de llamar al servidor.
		 *
		 * @returns {boolean}
		 */
		check() {
			if (this.form.doc_number == '') {
				this.$toast.error('Ingrese el Numero de documento')
				return false
			}
			if (this.form.password == '') {
				this.$toast.error('Ingrese la contraseña')
				return false
			}
			return true
		},
	},
}
</script>
<style lang="sass">
.login-form--modern
	padding: 2rem 1.75rem 1.75rem
	@media screen and (min-width: 768px)
		padding: 2.25rem 2rem 2rem

.login-form__welcome
	margin-bottom: 1.5rem

/* Título principal del bloque de bienvenida */
.login-form__welcome-title
	font-size: 1.5rem
	font-weight: 700
	color: var(--color-text-primary, #111827)
	margin: 0 0 0.4rem
	letter-spacing: -0.02em

/* Subtítulo descriptivo debajo del título */
.login-form__welcome-text
	font-size: 0.875rem
	color: var(--color-text-secondary, #6b7280)
	margin: 0

.login-form__field
	margin-bottom: 1.15rem

.login-form__label
	display: block
	font-size: 0.8rem
	font-weight: 600
	color: var(--color-text-primary, #111827)
	margin-bottom: 0.4rem

.login-form__input-row
	display: flex
	align-items: center
	background: var(--bg-section, #f3f4f6)
	border-radius: 10px
	padding: 0 0 0 0.65rem
	border: 1px solid transparent
	transition: border-color 0.15s ease, box-shadow 0.15s ease

.login-form__input-row:focus-within
	// Reemplazo del verde por azul para mantener consistencia visual en el login.
	border-color: rgba(0, 123, 255, 0.35)
	box-shadow: 0 0 0 3px rgba(0, 123, 255, 0.12)

.login-form__input-icon
	display: flex
	align-items: center
	justify-content: center
	color: var(--color-text-secondary, #9ca3af)
	flex-shrink: 0
	padding-right: 0.15rem

.login-form__icon-svg
	width: 20px
	height: 20px
	display: block

.login-form__control
	border: none !important
	background: transparent !important
	box-shadow: none !important
	padding-left: 0.35rem !important
	padding-right: 0.75rem !important
	height: 46px !important
	font-size: 0.95rem
	color: var(--color-text-primary, #111827)

.login-form__control:focus
	box-shadow: none !important

.login-form__remember
	margin-bottom: 1.25rem
	font-size: 0.875rem
	color: var(--color-text-secondary, #4b5563)

.login-form__remember .custom-control-label
	color: var(--color-text-secondary, #4b5563)

.login-form__submit.btn
	// background: #007bff !important
	// border-color: #007bff !important
	font-weight: 600
	padding-top: 0.65rem
	padding-bottom: 0.65rem
	border-radius: 10px
	margin-top: 0.15rem

// .login-form__submit.btn:hover,
// .login-form__submit.btn:focus
// 	background: #007a5a !important
// 	border-color: #007a5a !important

.login-form__submit.btn:disabled
	opacity: 0.7

.login-form__forgot-wrap
	text-align: center
	margin-top: 1rem

.login-form__forgot-link
	font-size: 0.875rem
	color: var(--color-text-secondary, #6b7280)
	text-decoration: none

.login-form__forgot-link:hover
	color: var(--color-primary, #007bff)
	text-decoration: underline

// Autodiagnóstico de conexión: bloque de aviso debajo del botón de ingreso
.login-form__diagnostic
	margin-top: 1rem
	font-size: 0.875rem

.login-form__diagnostic-text
	margin: 0.25rem 0 0.5rem

.login-form__diagnostic-steps
	// La lista hereda el centrado del formulario: se alinea a la izquierda con sus puntos por fuera.
	text-align: left
	list-style: disc outside
	padding-left: 1.25rem
	margin-bottom: 0.75rem

.login-form__diagnostic-details
	margin-top: 0.75rem

.login-form__diagnostic-pre
	white-space: pre-wrap
	word-break: break-word
	font-size: 0.75rem
	margin: 0.5rem 0 0

// ─── Layout split-screen (réplica del mockup de referencia) ───
.login-form--split
	padding: 0

.login-form--split .login-form__welcome
	margin-bottom: 2rem

.login-form--split .login-form__welcome-title
	font-size: 1.875rem
	font-weight: 700
	color: var(--color-text-primary, #111827)
	margin: 0 0 0.5rem
	letter-spacing: -0.03em

.login-form--split .login-form__welcome-text
	font-size: 0.9375rem
	font-weight: 400
	color: var(--color-text-secondary, #6b7280)
	margin: 0

.login-form--split .login-form__field
	margin-bottom: 1.35rem

.login-form--split .login-form__label
	font-size: 0.8125rem
	font-weight: 500
	color: var(--color-text-secondary, #6b7280)
	margin-bottom: 0.5rem

.login-form--split .login-form__input-row
	background: var(--bg-section, #ffffff)
	border: 1px solid var(--color-border, #e5e7eb)
	border-radius: 8px
	padding: 0 0 0 0.75rem
	box-shadow: none
	// Cuando el navegador autocompleta, pintar toda la fila (icono + input) de amarillo
	&:has(.login-form__control:-webkit-autofill),
	&:has(.login-form__control:autofill)
		background: #fff9c4

.login-form--split .login-form__input-row:focus-within
	border-color: rgba(0, 123, 255, 0.45)
	box-shadow: 0 0 0 3px rgba(0, 123, 255, 0.1)

.login-form--split .login-form__input-icon
	color: var(--color-text-secondary, #9ca3af)

.login-form--split .login-form__control
	height: 48px !important
	font-size: 0.9375rem
	color: var(--color-text-primary, #111827)

.login-form--split .login-form__control::placeholder
	color: var(--color-text-secondary, #9ca3af)

// Autocompletado del navegador: fondo amarillo uniforme en todo el campo
.login-form--split .login-form__control:-webkit-autofill,
.login-form--split .login-form__control:-webkit-autofill:hover,
.login-form--split .login-form__control:-webkit-autofill:focus,
.login-form--split .login-form__control:-webkit-autofill:active,
.login-form--split .login-form__control:autofill
	-webkit-box-shadow: 0 0 0 1000px #fff9c4 inset !important
	box-shadow: 0 0 0 1000px #fff9c4 inset !important
	-webkit-text-fill-color: #111827 !important
	caret-color: #111827
	transition: background-color 5000s ease-in-out 0s

.login-form--split .login-form__submit.btn
	background: var(--color-primary, #007bff) !important
	border-color: var(--color-primary, #007bff) !important
	font-size: 1rem
	font-weight: 600
	padding-top: 0.75rem
	padding-bottom: 0.75rem
	border-radius: 8px
	margin-top: 0.25rem

.login-form--split .login-form__submit.btn:hover,
.login-form--split .login-form__submit.btn:focus
	background: #0069d9 !important
	border-color: #0062cc !important

// Enlace «Olvidé mi contraseña» del layout partido: en el color de acento y con área de toque cómoda
.login-form--split .login-form__forgot-wrap
	margin-top: 1.25rem

.login-form--split .login-form__forgot-link
	display: inline-block
	padding: 0.25rem 0.5rem
	font-size: 0.9375rem
	font-weight: 500
	color: var(--color-primary, #007bff)

.login-form--split .login-form__forgot-link:hover
	color: #0062cc

// ─── Ajustes mobile (layout apilado del mockup) ───
@media screen and (max-width: 900px)
	.login-form--split .login-form__welcome
		margin-bottom: 1.75rem

	.login-form--split .login-form__welcome-title
		font-size: 1.625rem

	.login-form--split .login-form__label
		font-size: 0.6875rem
		font-weight: 600
		letter-spacing: 0.07em
		text-transform: uppercase
		color: var(--color-text-secondary, #6b7280)
		margin-bottom: 0.45rem

	.login-form--split .login-form__field
		margin-bottom: 1.25rem

	.login-form--split .login-form__submit.btn
		margin-top: 0.5rem
		padding-top: 0.8rem
		padding-bottom: 0.8rem

	// Flecha → en el botón de ingreso (solo mobile)
	.login-form--split .login-form__submit--with-arrow.btn:not(:disabled) span:last-child::after
		content: ' →'
		margin-left: 0.15rem

// Modal de "cuenta en uso en otro dispositivo": botones lado a lado en escritorio,
// apilados en un ancho angosto para que el texto de "Cerrar la otra sesión..." no se corte.
.login-form__lock-modal-buttons
	display: flex
	gap: 0.75rem
	justify-content: flex-end
	margin-top: 1.25rem
	@media screen and (max-width: 480px)
		flex-direction: column-reverse
</style>
