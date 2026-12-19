<template>
	<div class="opciones-grupos">
		<update
		@update="update"
		:loading="loading"
		:model_name="model_name"></update>

		<confirm
		:id="model_name+'-delete-models'"
		:text="delete_text"
		emit="deleteModels"
		@deleteModels="deleteModels"></confirm>

		<!-- Grupo SELECCIÓN: botón activar/quitar selección + dropdown de seleccionados, combinados en un solo button-group -->
		<div class="btn-group opciones-grupos__group" role="group">
			<btn-seleccion
			:ask_selectable="ask_selectable"
			:model_name="model_name"></btn-seleccion>

			<options-dropdown
			:show_actualizar_option="show_actualizar_option"
			:check_permissions="check_permissions"
			@setUpdate="setUpdate"
			@setDelete="setDelete"
			:model_name="model_name">
				<template #options_drop_down>
					<slot name="options_drop_down"></slot>
				</template>

				<template #options_drop_down_seleccion>
					<slot name="options_drop_down_seleccion"></slot>
				</template>
			</options-dropdown>
		</div>

		<!-- Grupo FILTROS: dropdown de filtrados + botón limpiar filtros, combinados en un solo button-group -->
		<div
		v-if="!papelera"
		class="btn-group opciones-grupos__group opciones-grupos__group--filtros"
		role="group">
			<options-dropdown
			:papelera="papelera"
			:show_actualizar_option="show_actualizar_option"
			:check_permissions="check_permissions"
			@setUpdate="setUpdate"
			@setDelete="setDelete"
			from_filter
			:model_name="model_name">
				<template #options_drop_down>
					<slot name="options_drop_down"></slot>
				</template>

				<template #options_drop_down_filtro>
					<slot name="options_drop_down_filtro"></slot>
				</template>
			</options-dropdown>

			<btn-restart-filter
			:papelera="papelera"
			:model_name="model_name"></btn-restart-filter>
		</div>
	</div>
</template>
<script>
export default {
	props: {
		model_name: String,
		check_permissions: Boolean,
		show_actualizar_option: Boolean,
		papelera: {
			type: Boolean,
			default: false,
		},
		/** Habilita el modo selección múltiple (viene desde grupo-estado); lo consume btn-seleccion. */
		ask_selectable: Boolean,
	},
	components: {
		Update: () => import('@/common-vue/components/view/header/opciones-filtrados-seleccion/Update'),
		Confirm: () => import('@/common-vue/components/Confirm'),
		OptionsDropdown: () => import('@/common-vue/components/view/header/opciones-filtrados-seleccion/OptionsDropdown'),
		BtnSeleccion: () => import('@/common-vue/components/view/header/BtnSeleccion'),
		BtnRestartFilter: () => import('@/common-vue/components/view/header/BtnRestartFilter'),
	},
	computed: {
		delete_text() {
			if (this.from_filter) {
				return this.$store.state[this.model_name].total_filter_results+' '+this.plural(this.model_name)
			}
			return this.$store.state[this.model_name].selected.length+' '+this.plural(this.model_name)
		},
		selecteds_id() {
			return this.$store.state[this.model_name].selected.map(model => {
				return model.id
			})
		},
	},
	data() {
		return {
			is_from: '',
			from_filter: false,
			loading: false,
		}
	},
	methods: {
		/**
		 * Re-ejecuta el filtrado actual para reflejar el estado real del servidor.
		 * Se usa luego de eliminar (selección o por filtro) manteniendo el modo filtrado activo.
		 * Si lo que estaba en pantalla era el listado por defecto (prompt 04 del grupo 221, flag
		 * `listado_por_defecto` del store) el refresco tiene que ir por runListadoPorDefecto y no
		 * por runFilter: ese listado nunca vino de un formulario de filtros, vino del buscador
		 * general en modo silencioso, y runFilter no sabe reconstruir ese criterio.
		 */
		refresh_filter_results() {
			// Si la vista no está filtrada y la acción no fue "from_filter", no hay nada que refrescar.
			let is_filtered = this.$store.state[this.model_name].is_filtered
			if (!this.from_filter && !is_filtered) {
				return Promise.resolve()
			}

			// Listado por defecto activo: refresca por el mismo camino que lo armó, no por runFilter.
			if (this.$store.state[this.model_name].listado_por_defecto) {
				return this.$store.dispatch(this.model_name + '/runListadoPorDefecto', {
					page: 1,
				})
			}

			// Al eliminar puede cambiar la paginación; pedimos página 1 para evitar quedar parados en una página inválida.
			return this.$store.dispatch(this.model_name + '/runFilter', {
				page: 1,
			})
		},
		setUpdate(from_filter) {
			this.from_filter = from_filter
			this.$bvModal.show(this.model_name+'-update-models')
		},
		setDelete(from_filter) {
			this.from_filter = from_filter
			this.$bvModal.show(this.model_name+'-delete-models')
		},
		/**
		 * Encola la actualización masiva. Siempre avisa a la API que revise qué porcentaje del inventario
		 * alcanza (check_inventory_percentage); si pasa del 75% la API responde 422 con requires_confirmation
		 * y acá se le pregunta a la persona antes de reenviar la misma petición ya confirmada.
		 *
		 * @param {Object} form Campos a actualizar (update_form).
		 * @param {boolean} [confirmed] true cuando la persona ya confirmó el aviso de porcentaje.
		 * @returns {void}
		 */
		update(form, confirmed) {
			// Referencia al componente para usarla dentro de los callbacks.
			let self = this
			this.loading = true
			this.$store.commit('auth/setMessage', 'Encolando actualización masiva')
			this.$store.commit('auth/setLoading', true)

			this.$api.put('update/'+this.model_name, {
				from_filter: this.from_filter,
				filter_form: this.$store.state[this.model_name].filters,
				update_form: form,
				models_id: this.selecteds_id,
				// Pide a la API que revise el porcentaje de inventario afectado (sólo la mira en artículos).
				check_inventory_percentage: true,
				// true únicamente en el reenvío posterior a la confirmación de la persona.
				confirmed_massive: confirmed === true,
			}, {
				// El error se explica acá con su causa; evita que el aviso global lo repita en otro toast.
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(res => {
				this.loading = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')

				let queued_count = res.data.queued_count || 0
				this.$toast.success(
					'La actualización masiva se está procesando (' + queued_count + ' registros). Te avisaremos cuando termine.',
					{ duration: 5000 }
				)
				this.$bvModal.hide(this.model_name+'-update-models')
			})
			.catch(err => {
				this.loading = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')

				// La API pide confirmar porque la actualización afecta a más del 75% del inventario.
				if (err.response && err.response.status === 422 && err.response.data && err.response.data.requires_confirmation === true) {
					self.$bvModal.msgBoxConfirm(err.response.data.message, {
						title: 'Confirmá la actualización masiva',
						okTitle: 'Sí, actualizar',
						okVariant: 'primary',
						cancelTitle: 'Cancelar',
						centered: true,
					})
					.then(function (accepted) {
						// Si cancela no se envía nada: el modal de actualización queda abierto y sin loading.
						if (accepted) {
							self.update(form, true)
						}
					})
					return
				}

				// Mensaje con la causa real del rechazo (lo que respondió la API, o el motivo según el tipo de fallo).
				let message = this.get_update_error_message(err)
				this.$toast.error(message, { duration: 12000 })
				console.log(err)
			})
		},
		/**
		 * Arma el texto de error de la actualización masiva con la causa del fallo.
		 *
		 * @param {Object} err Error de axios.
		 * @returns {string} Mensaje para mostrar a la persona.
		 */
		get_update_error_message(err) {
			let base = 'No se pudo iniciar la actualización masiva. '
			if (!err.response) {
				return base + 'Causa: no hubo respuesta del servidor (revisá tu conexión o si tardó demasiado).'
			}
			let data = err.response.data
			if (data && data.message) {
				// Los 422 del helper ya traen el motivo completo; el resto se prefija con el contexto.
				return err.response.status === 422 ? data.message : base + 'Causa: ' + data.message
			}
			// Errores de validación de Laravel: { errors: { campo: [mensajes] } }
			if (data && data.errors) {
				let detalles = []
				Object.keys(data.errors).forEach(campo => {
					detalles.push([].concat(data.errors[campo]).join(' '))
				})
				return base + 'Causa: ' + detalles.join(' | ')
			}
			return base + 'Causa: el servidor respondió con el error ' + err.response.status + ' (' + (err.response.statusText || 'sin detalle') + ').'
		},
		/**
		 * Elimina los registros seleccionados o filtrados (entrada del modal de confirmación).
		 * Delega en send_delete_request sin la confirmación de "borrar todo".
		 *
		 * @returns {Promise}
		 */
		deleteModels() {
			return this.send_delete_request(false)
		},
		/**
		 * Arma y envía el PUT delete/<modelo>. Se usa para el pedido inicial y para el reintento
		 * cuando la API exige confirmar que el borrado alcanza a TODOS los registros activos.
		 *
		 * @param {boolean} confirm_delete_all true sólo en el reintento tras confirmar "Eliminar todo".
		 * @returns {Promise}
		 */
		send_delete_request(confirm_delete_all) {
			this.$store.commit('auth/setMessage', 'Eliminando '+this.plural(this.model_name))
			this.$store.commit('auth/setLoading', true)

			// Cuerpo del pedido; confirm_delete_all viaja sólo si el usuario ya lo confirmó.
			let payload = {
				from_filter: this.from_filter,
				filter_form: this.$store.state[this.model_name].filters,
				models_id: this.selecteds_id
			}
			if (confirm_delete_all === true) {
				payload.confirm_delete_all = true
			}

			return this.$api.put('delete/'+this.model_name, payload, {
				// El catch local es el único que avisa (modal de confirmación o toast con el motivo);
				// evita que el interceptor global repita el message del servidor en otro toast.
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(res => {
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')

				// Eliminación encolada: el listado se actualiza al recibir la notificación global.
				if (res.data.queued) {
					let queued_count = res.data.queued_count || 0
					this.$toast.success(
						'La eliminación se está procesando (' + queued_count + ' registros). Te avisaremos cuando termine.',
						{ duration: 5000 }
					)
					this.$store.commit(this.model_name+'/setSelected', [])
					this.$bvModal.hide(this.model_name+'-delete-models')
					return
				}

				/*
					Registros que la API se negó a eliminar: `not_deleted: [{id, message}]` (mision
					eliminar-sucursal-con-stock, 5/10/2026). Antes la SPA no lo leia y mostraba "eliminados" aunque
					la API hubiera rechazado todo (`models` vacio): con las sucursales, que tienen stock y
					empleados que decidir, pasaba siempre. Cambio ADITIVO y para cualquier modelo que respete
					rechazos: si la clave no viene (API vieja, o un modelo que no rechaza) no cambia nada.
				*/
				let no_eliminados = Array.isArray(res.data.not_deleted) ? res.data.not_deleted : []

				res.data.models.forEach(model => {
					this.$store.commit(this.model_name+'/setDelete', model)
					this.$store.commit(this.model_name+'/delete')
				})

				if (no_eliminados.length) {
					let motivo = no_eliminados[0].message ? no_eliminados[0].message : 'No se pudo eliminar.'
					if (no_eliminados.length > 1) {
						motivo += ' (y '+(no_eliminados.length - 1)+' más sin eliminar por otros motivos)'
					}
					this.$toast.warning(motivo, { duration: 10000 })
				}

				// "eliminados" solo si se elimino alguno: con todo rechazado el aviso de arriba es el unico.
				if (res.data.models.length || !no_eliminados.length) {
					this.$toast.success(this.plural(this.model_name)+' eliminados')
				}
				this.$store.commit(this.model_name+'/setSelected', [])
				// Cierra el modal de confirmación del delete (id = model_name + '-delete-models').
				this.$bvModal.hide(this.model_name+'-delete-models')

				// Refresca resultados filtrados si corresponde (selección en vista filtrada o eliminación por filtro).
				return this.refresh_filter_results()
			})
			.catch(err => {
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
				console.log(err)

				// Datos de la respuesta de error (si el servidor respondió).
				let error_data = err && err.response && err.response.data ? err.response.data : null

				// La API pide confirmar porque el borrado alcanza a todos los registros activos.
				if (error_data && error_data.code === 'delete_all_requires_confirmation') {
					return this.confirm_delete_all(error_data.message)
				}

				// Cualquier otro error: se muestra el motivo real del servidor; sin motivo, el genérico.
				let motivo = error_data && typeof err.response.data.message === 'string' && err.response.data.message.trim() !== ''
					? err.response.data.message
					: 'Error al eliminar '+this.plural(this.model_name)
				this.$toast.error(motivo, { duration: 10000 })
			})
		},
		/**
		 * Pide confirmación explícita para eliminar TODOS los registros y, si acepta, repite el
		 * pedido con confirm_delete_all: true. Si cancela no se envía nada.
		 *
		 * @param {string} message Texto que devolvió la API (explica el alcance del borrado).
		 * @returns {Promise}
		 */
		confirm_delete_all(message) {
			return this.$bvModal.msgBoxConfirm(message || 'Esta acción elimina todos los registros.', {
				title: 'Confirmá la eliminación de todo',
				okTitle: 'Eliminar todo',
				okVariant: 'danger',
				cancelTitle: 'Cancelar',
				centered: true,
			})
			.then(accepted => {
				if (accepted) {
					return this.send_delete_request(true)
				}
			})
		},
	}
}
</script>

<style lang="sass">

.opciones-grupos
	display: inline-flex
	align-items: center

	/* Grupo combinado (selección o filtros); sin margen propio, cada botón/dropdown va pegado */
	&__group
		margin: 0

		/* Separación entre el grupo de selección y el de filtros: solo margen, sin línea divisoria */
		&--filtros
			margin-left: 10px

// El menú de estos dos dropdowns y el diseño de sus ítems viven en
// src/sass/_menus_desplegables.sass desde la misión 28: son los mismos tres menús y tenían tres
// juegos de valores distintos. Acá queda solo el layout de los grupos de botones de la barra.
//
// (Comentarios con // y no con /* */ de varias líneas: en Sass indentado el */ suelto en su
// propio renglón se parsea como selector y el build se cae.)

</style>
