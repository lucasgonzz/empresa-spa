<template>
	<div class="business-hours">
		<h4 class="business-hours__titulo">Horarios de atención</h4>

		<p class="business-hours__help">
			Agregá los días en que atendés. Con «Todos los días» cargás un horario general; un día agregado aparte
			lo reemplaza. Cada día puede tener varios horarios (por ejemplo, mañana y tarde). Para marcar un día
			como cerrado, agregalo y quitale todos los horarios.
		</p>

		<b-alert v-if="error_message" show variant="danger">
			{{ error_message }}
			<b-button
			v-if="load_failed"
			class="btn-modulo ml-2"
			variant="outline-primary"
			@click="load">Reintentar</b-button>
		</b-alert>

		<p v-if="loading && !loaded" class="business-hours__help" role="status">Cargando tus horarios…</p>

		<template v-if="loaded">
			<p v-if="!can_edit" class="business-hours__help">
				Sólo el dueño o un administrador pueden cambiar los horarios.
			</p>
			<p v-if="!days.length" class="business-hours__help">Todavía no hay ningún día cargado.</p>

			<day-card
			v-for="day in days"
			:key="day.dia"
			:day="day"
			:label="day_label(day.dia)"
			:can_edit="can_edit"
			@add_range="add_range(day.dia)"
			@remove_range="remove_range(day.dia, $event)"
			@remove_day="remove_day(day.dia)"></day-card>

			<div v-if="can_edit && day_options.length > 1" class="business-hours__add">
				<b-form-select
				v-model="new_day"
				class="business-hours__add-select"
				:options="day_options"
				aria-label="Día a agregar"></b-form-select>
				<b-button
				class="btn-modulo"
				variant="outline-primary"
				:disabled="!new_day"
				@click="add_day(new_day)">Agregar día</b-button>
			</div>
		</template>

		<div v-if="!loaded || can_edit" class="business-hours__save">
			<b-button
			class="btn-modulo"
			variant="primary"
			:disabled="!loaded || saving"
			@click="save">Guardar</b-button>
		</div>

		<resolved-week
		v-if="loaded"
		:week="week"
		:has_data="has_data"></resolved-week>
	</div>
</template>
<script>
/**
 * ABM > Horarios (misión agente-empleados-horario-laboral, contrato C3 `GET|PUT business-hours`).
 *
 * Es el único de la carpeta que llama a la API. En pantalla sólo se frena el rango incompleto: el resto de las
 * reglas (superpuestos, cierre anterior a la apertura, etc.) las decide la API y se muestra su mensaje.
 */
export default {
	components: {
		DayCard: () => import('@/components/abm/horarios/DayCard'),
		ResolvedWeek: () => import('@/components/abm/horarios/ResolvedWeek'),
	},
	data() {
		return {
			/* Días cargados: [{dia, rangos: [{desde, hasta}]}]. */
			days: [],
			/* Claves de día en orden de presentación: [{key, label}], como las manda la API. */
			day_keys: [],
			/* La semana ya resuelta por la API (la que lee el agente). */
			week: [],
			/* ¿El negocio tiene horarios guardados? */
			has_data: false,
			/* ¿Quien mira puede guardar? */
			can_edit: false,
			/* Día elegido en el selector «Agregar día». */
			new_day: null,
			loading: false,
			/* true recién cuando hubo una carga buena: sin ella no se puede guardar. */
			loaded: false,
			load_failed: false,
			saving: false,
			error_message: '',
		}
	},
	computed: {
		/**
		 * Opciones del selector: los días que todavía no tienen tarjeta, con un primer renglón de ayuda.
		 *
		 * @returns {Array} Opciones {value, text}.
		 */
		day_options() {
			let self = this
			let options = [{ value: null, text: 'Elegí un día' }]
			this.day_keys.forEach(function (item) {
				if (!self.find_day(item.key)) {
					options.push({ value: item.key, text: item.label })
				}
			})
			return options
		},
	},
	created() {
		this.load()
	},
	methods: {
		/**
		 * Prende o apaga el indicador global de carga.
		 *
		 * @param {string} message Qué se está haciendo; vacío lo apaga.
		 */
		set_global_loading(message) {
			this.$store.commit('auth/setMessage', message)
			this.$store.commit('auth/setLoading', message !== '')
		},
		/**
		 * Vuelca en pantalla una respuesta de la API (la del GET y la del PUT tienen la misma forma).
		 *
		 * @param {Object} data Cuerpo del contrato C3.
		 */
		apply_response(data) {
			let days = []
			;(data.dias || []).forEach(function (day) {
				let ranges = []
				;(day.rangos || []).forEach(function (range) {
					ranges.push({ desde: range.desde, hasta: range.hasta })
				})
				days.push({ dia: day.dia, rangos: ranges })
			})
			this.day_keys = data.day_keys || []
			this.days = days
			this.sort_days()
			this.week = data.semana || []
			this.has_data = !!data.hay_dato
			this.can_edit = !!data.puede_editar
			this.new_day = null
			/* La ficha del empleado lee este dato. */
			this.$store.commit('business_hours/set_has_data', this.has_data)
		},
		/**
		 * Pide el horario guardado. Si falla, no queda nada para guardar y se ofrece reintentar.
		 *
		 * @returns {Promise}
		 */
		load() {
			let self = this
			this.loading = true
			this.load_failed = false
			this.error_message = ''
			this.set_global_loading('Cargando horarios')
			return this.$api.get('business-hours', { skip_global_error_event: true })
				.then(function (response) {
					self.set_global_loading('')
					self.loading = false
					self.apply_response(response.data)
					self.loaded = true
				})
				.catch(function () {
					self.set_global_loading('')
					self.loading = false
					self.loaded = false
					self.load_failed = true
					self.error_message = 'No pudimos cargar tus horarios. Probá de nuevo en un rato.'
				})
		},
		/**
		 * La tarjeta de un día, si está cargada.
		 *
		 * @param {string} key Clave del día.
		 * @returns {Object|undefined}
		 */
		find_day(key) {
			return this.days.find(function (day) {
				return day.dia === key
			})
		},
		/**
		 * Nombre visible de un día.
		 *
		 * @param {string} key Clave del día.
		 * @returns {string}
		 */
		day_label(key) {
			let found = this.day_keys.find(function (item) {
				return item.key === key
			})
			return found ? found.label : key
		},
		/** Ordena las tarjetas como la lista de días de la API («Todos los días» primero). */
		sort_days() {
			let order = []
			this.day_keys.forEach(function (item) {
				order.push(item.key)
			})
			this.days.sort(function (a, b) {
				return order.indexOf(a.dia) - order.indexOf(b.dia)
			})
		},
		/**
		 * Agrega la tarjeta de un día con un horario vacío para completar. Un día no se repite.
		 *
		 * @param {string} key Clave del día.
		 */
		add_day(key) {
			if (!key || this.find_day(key)) {
				return
			}
			this.days.push({ dia: key, rangos: [{ desde: '', hasta: '' }] })
			this.sort_days()
			this.new_day = null
		},
		/**
		 * Suma un horario vacío a un día.
		 *
		 * @param {string} key Clave del día.
		 */
		add_range(key) {
			this.find_day(key).rangos.push({ desde: '', hasta: '' })
		},
		/**
		 * Quita un horario de un día. Sin horarios, el día queda cerrado.
		 *
		 * @param {string} key Clave del día.
		 * @param {number} index Posición del horario.
		 */
		remove_range(key, index) {
			this.find_day(key).rangos.splice(index, 1)
		},
		/**
		 * Pregunta antes de una acción que borra.
		 *
		 * @param {string} message Qué va a pasar.
		 * @param {string} ok_title Texto del botón que confirma.
		 * @returns {Promise<boolean>}
		 */
		confirm_action(message, ok_title) {
			return this.$bvModal.msgBoxConfirm(message, {
				okTitle: ok_title,
				cancelTitle: 'Cancelar',
				okVariant: 'danger',
				centered: true,
			})
		},
		/**
		 * Quita la tarjeta de un día, con confirmación. No guarda: hace falta «Guardar».
		 *
		 * @param {string} key Clave del día.
		 * @returns {Promise}
		 */
		remove_day(key) {
			let self = this
			return this.confirm_action('¿Quitar ' + this.day_label(key) + ' y sus horarios?', 'Quitar')
				.then(function (ok) {
					if (ok) {
						self.days = self.days.filter(function (day) {
							return day.dia !== key
						})
					}
				})
		},
		/**
		 * ¿Algún horario tiene sólo una de las dos puntas (o ninguna)?
		 *
		 * @returns {boolean}
		 */
		has_incomplete_range() {
			return this.days.some(function (day) {
				return day.rangos.some(function (range) {
					return !range.desde || !range.hasta
				})
			})
		},
		/**
		 * Guarda. Sin una carga buena no hace nada: mandar una pantalla vacía borraría el horario del negocio.
		 * Por lo mismo, dejar sin días un negocio que tenía horarios se confirma antes.
		 *
		 * @returns {Promise}
		 */
		save() {
			let self = this
			if (!this.loaded || !this.can_edit || this.saving) {
				return Promise.resolve()
			}
			this.error_message = ''
			if (this.has_incomplete_range()) {
				this.error_message = 'Hay un horario sin completar. Poné desde y hasta, o quitalo.'
				return Promise.resolve()
			}
			if (this.has_data && !this.days.length) {
				return this.confirm_action('Vas a borrar todos los horarios del negocio. ¿Seguro?', 'Borrar horarios')
					.then(function (ok) {
						if (ok) {
							return self.send()
						}
					})
			}
			return this.send()
		},
		/**
		 * Manda los días a la API. Con error deja lo escrito y muestra el mensaje que vino.
		 *
		 * @returns {Promise}
		 */
		send() {
			let self = this
			this.saving = true
			this.set_global_loading('Guardando horarios')
			/* El error lo muestra esta pantalla. Ante un 422 el toast global se frena con su propia bandera. */
			return this.$api.put('business-hours', { dias: this.days }, { skip_global_error_event: true, skip_global_validation_toast: true })
				.then(function (response) {
					self.set_global_loading('')
					self.saving = false
					self.apply_response(response.data)
					self.$toast.success('Horarios guardados')
				})
				.catch(function (error) {
					self.set_global_loading('')
					self.saving = false
					let data = error && error.response ? error.response.data : null
					self.error_message = data && data.message ? data.message : 'No pudimos guardar los horarios. Probá de nuevo.'
				})
		},
	},
}
</script>
<style lang="sass">
.business-hours
	max-width: 640px
	margin: 0 auto
	padding: 0 12px 24px
	color: var(--color-text-primary)
	// La vista del ABM centra el texto; acá son párrafos y listas, que se leen a la izquierda.
	text-align: left

.business-hours__titulo
	margin: 12px 0
	text-align: center

.business-hours__help
	color: var(--color-text-secondary)

.business-hours__add
	display: flex
	flex-wrap: wrap
	gap: 8px
	margin-bottom: 12px

.business-hours__add-select
	flex: 1 1 180px
	width: auto
	min-width: 0

.business-hours__save
	display: flex
	justify-content: flex-end
	margin-bottom: 16px
</style>
