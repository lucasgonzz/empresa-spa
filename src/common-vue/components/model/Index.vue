<template>
	<div
	v-if="model">

	    <confirm
	    @confirmed="model_deleted"
	    :not_show_delete_text="not_show_delete_text"
	    :text="delete_text"
	    :model_name="model_name"
	    :show_compensar_caja_checkbox="confirm_compensar_caja"
	    :actions="[model_name+'/delete']"
	    :id="'delete-'+model_name"></confirm>

		<b-modal
		@hidden="onModalClosed"
		:size="size"
		scrollable
		:id="modal_id || model_name"
		:data-modelo-en-edicion="model.id ? model_name : null"
		:ignore-enforce-focus-selector="['surchage', 'discount', 'article'].includes(model_name) ? '.driver-popover.tour-soporte' : null"
		:data-tour="ancla_tour_modal">

			<template #modal-title>
				<slot name="model_modal_title">
					{{ title }}
				</slot>
			</template>
			
			<slot 
			name="model_modal_header"
			:model="model"></slot>
			
			<btn-pdf
			class="m-b-15"
			v-if="show_btn_pdf"
			:model_name="model_name"
			:model="model"></btn-pdf>

			<model-form
			ref="formulario"
			@save="save"
			@has_many_deleted="has_many_deleted"
			@has_many_saved="has_many_saved"
			:show_btn_remove_belongs_to_many="show_btn_remove_belongs_to_many"
			:has_many_parent_model="has_many_parent_model"
			:has_many_parent_model_name="has_many_parent_model_name"
			:has_many_prop="has_many_prop"
			:model="model"
			:model_name="model_name"
			:properties="properties"
			:actions_after_save="actions_after_save"
			:show_btn_delete="show_btn_delete"
			:check_permissions="check_permissions"
			:check_can_delete="check_can_delete">
				<template v-slot:belongs="slotProps">
					<slot name="belongs" :model="slotProps.model"></slot>
				</template> 
				<template v-slot:default="slotProps">
					<slot :model="slotProps.model"></slot>
				</template>
				<!-- Reenvio del punto de extension de ModelForm (ver el comentario ahi). -->
				<template v-slot:prop_extras="slotProps">
					<slot name="prop_extras" :prop="slotProps.prop" :model="slotProps.model"></slot>
				</template>

				<template
				v-for="prop in properties"
				v-slot:[prop.key]>
					<!--
						Fix (grupo 202, prompt 03): `props` no expone `model` porque
						ModelForm.vue declara el slot como `<slot :name="prop.key">`, sin
						bindear nada. `model` ya es un prop propio de este componente (el
						mismo que se le pasa a <model-form :model="model">), asi que se
						reenvia ese en vez del scope inexistente. No rompe a nadie: antes
						este binding siempre llegaba `undefined`.
					-->
					<slot :name="prop.key" :model="model"></slot>

				</template>

				<template
			        v-for="item in has_many_slot_items(properties)"
			        v-slot:[item.slot_name]="props"
			    >
					<slot 
						:name="item.slot_name"
					></slot>
				</template>



			</model-form>

			<template v-slot:modal-footer>
				<slot 
				v-if="!from_has_many"
				name="buttons">
					<div
					class="w-100">
						<!--
							Avisos de validación al guardar (check): persisten hasta un guardado exitoso.
						-->
						<b-alert
						v-if="save_check_alert_message"
						show
						:variant="save_check_alert_variant"
						class="model-modal-footer__alerta">
							{{ save_check_alert_message }}
						</b-alert>

						<!--
							Footer en flex y no en b-btn-group: el group pegaba los botones borde con
							borde y les comia los radios internos, asi que la fila se leia como una
							barra de bloques soldados. Y sobre todo dejaba pegadas dos acciones de
							sentido opuesto -una destructiva y una confirmatoria-, que es justo la
							geometria que hace facil errarle al clic. Ahora Eliminar queda a la
							izquierda y las acciones de guardado a la derecha.
						-->
						<div class="model-modal-footer">
						<btn-delete
						v-if="!papelera && _show_btn_delete"
						class="model-modal-footer__eliminar"
						:solo_emitir_delete="solo_emitir_delete"
						@press_delete_btn="press_delete_btn"
						:has_many_prop="has_many_prop"
						:has_many_parent_model_name="has_many_parent_model_name"
						:model_name="model_name"
						:model="model"
						:dusk="'btn_eliminar_'+model_name"
						:modal="'delete-'+model_name"></btn-delete>

						<div v-if="!papelera && can_save" class="model-modal-footer__acciones">
							<btn-loader
							:block="false"
							class="model-modal-footer__guardar-abierto"
							variant="outline-primary"
							@clicked="save"
							:data-testid="'btn-guardar-abierto-'+model_name"
							:prop_to_send_on_emit="{close: false}"
							:loader="loading && guardado_sin_cerrar"
							:disabled="guardado_en_curso || loading || (model_name == 'provider_order' && compra_guardado_en_curso)"
							text="Guardar"></btn-loader>
							<btn-loader
							:block="false"
							class="model-modal-footer__guardar"
							@clicked="save"
							:dusk="'btn_guardar_'+model_name"
							:data-testid="'btn-guardar-'+model_name"
							:data-tour="ancla_tour_guardar"
							:prop_to_send_on_emit="{close: true}"
							:loader="loading && !guardado_sin_cerrar"
							:disabled="guardado_en_curso || loading || (model_name == 'provider_order' && compra_guardado_en_curso)"
							text="Guardar y cerrar"></btn-loader>
						</div>

						<!-- Restaurar usa el mismo chasis del footer pero conserva su verde: no lleva
						     la clase __guardar, que es la que fuerza el azul de la accion primaria. -->
						<btn-loader
						:block="false"
						class="model-modal-footer__restaurar"
						v-if="papelera && show_btn_restaurar"
						variant="success"
						@clicked="restaurar"
						:prop_to_send_on_emit="{close: true}"
						:loader="restaurando"
						text="Restaurar"></btn-loader>
						</div>
					</div>
				</slot>
			</template>
		</b-modal>

	</div>
</template>
<script>
import Confirm from '@/common-vue/components/Confirm'
import BtnLoader from '@/common-vue/components/BtnLoader'
import BtnDelete from '@/common-vue/components/BtnDelete'
import BtnPdf from '@/common-vue/components/BtnPdf'

import ModelForm from '@/common-vue/components/model/ModelForm'
import { collect_laravel_validation_messages } from '@/utils/laravel_validation_toast'
import { numero_de_modelo } from '@/common-vue/helpers/numero_de_modelo'
import { ANCLA_MODAL, ANCLA_BOTON_GUARDAR, ancla_de } from '@/common-vue/tours/anclas-por-modelo'

export default {
	name: 'ModelIndex',
	props: {
		model_name: {
			type: String,
		},
		// Id del `b-modal`. Default null → cae al `model_name`, que es el comportamiento de
		// siempre. Hace falta uno distinto solo cuando este componente se monta suelto (sin el
		// `view-component` que lo envuelve en las pantallas de listado — ya hay precedente en
		// `current-acounts/Index.vue`, que lo hace para `budget`/`order_production`/
		// `provider_order`) Y puede convivir con OTRA instancia del mismo `model_name` ya
		// montada en la misma página: dos `<b-modal>` con el mismo id reciben el mismo evento
		// de `$bvModal.show()` y se abren los dos a la vez.
		modal_id: {
			type: String,
			default: null,
		},
		model_prop: {
			type: Object,
			default: null,
		},
		from_has_many: {
			type: Boolean,
			default: false,
		},
		has_many_parent_model: {
			type: Object,
			default: null,
		},
		has_many_parent_model_name: {
			type: String,
			default: null,
		},
		has_many_prop: {
			type: Object,
			default: null
		},
		show_btn_pdf: {
			type: Boolean,
			default: false,
		},
		size: {
			type: String,
			default: 'lg',
		},
		actions_after_save: {
			type: Array,
			default: () => []
		},
		show_btn_delete: {
			type: Boolean,
			default: true,
		},
		show_btn_save: {
			type: Boolean,
			default: true,
		},
		/**
			Cuando esta en true, el guardado le pide al interceptor global de main.js que NO
			despache `errorEvent` por los errores de este formulario.

			Lo necesita un formulario cuyo backend puede devolver un 422 "de negocio" sin la clave
			`errors` de Laravel: el interceptor lo toma por error generico y saca un toast, y si
			ese caso ya se resuelve con un modal propio el usuario termina viendo el mismo texto
			dos veces. El alert del propio modal (`setSaveErrorFromApi`) sigue funcionando igual,
			asi que no se pierde ningun aviso.
		*/
		skip_global_error_event: {
			type: Boolean,
			default: false,
		},
		check_can_delete: Boolean,
		check_permissions: {
			type: Boolean,
			default: false,
		},
		show_btn_remove_belongs_to_many: {
			type: Boolean,
			default: true,
		},
		prop_to_send_on_save: {
			type: Object,
			default: null,
		},
		props_to_send_on_save: {
			type: Array,
			default: () => []
		},
		props_to_send_on_save_function: {
			type: String,
			default: null,
		},
		emit_on_saved_instead_continue: {
			type: Boolean,
			default: false,
		},
		not_show_delete_text: {
			type: Boolean,
			default: false,
		},
		delete_text: {
			type: String,
			default: null,
		},
		save_check_function: {
			type: String,
			default: null,
		},
		properties_to_show: {
			type: Array,
			default: () => null
		},
		papelera: {
			type: Boolean,
			default: false,
		},
		show_btn_restaurar: {
			type: Boolean,
			default: true,
		},
		solo_emitir_delete: {
			type: Boolean,
			default: null,
		},
		/**
		 * Si es true, el modal de confirmación de borrado muestra la opción de compensar movimientos en caja (venta/gasto).
		 */
		confirm_compensar_caja: {
			type: Boolean,
			default: false,
		},
	},
	components: {
		Confirm,
		BtnPdf,

		ModelForm,
		BtnLoader,
		BtnDelete,
	},
	data() {
		return {
			guardado_sin_cerrar: false,
			guardado_en_curso: false,
			restaurando: false,
			compra_guardado_en_curso: false,
			compra_envio_iniciado: false,
			compra_confirmada: false,
			compra_temporizador: null,
			compra_modelo_enviado: null,
			/* Mensaje de error/advertencia del chequeo previo a guardar (visible sobre los botones). */
			save_check_alert_message: '',
			/* Variante Bootstrap del alert (danger, warning, etc.). */
			save_check_alert_variant: 'danger',
			/**
				Props extra para el PROXIMO envio y nada mas. Las setea `guardar_de_nuevo_con()`
				y se limpian apenas vuelve la respuesta, sea buena o mala.

				🔴 Van en un data del componente y NO pegadas al modelo del store a proposito: el
				modelo del store lo comparten el listado, el buscador y cualquier otra vista, y una
				bandera de un reintento puntual que quede ahi viaja en todos los guardados
				siguientes sin que nadie se entere.
			*/
			extra_props_del_proximo_guardado: {},
		}
	},
	computed: {
		/**
		 * Ancla `data-tour` del modal de formulario, segun el modelo.
		 *
		 * @returns {String|null}
		 */
		ancla_tour_modal() {
			return ancla_de(ANCLA_MODAL, this.model_name)
		},
		/**
		 * Ancla `data-tour` del boton "Guardar y cerrar".
		 *
		 * 🔴 Tiene valor propio por modelo y no uno solo compartido: el tour del clip 4.2 hace dos
		 * guardados seguidos —el costo extra y despues la compra— y el segundo es el que reparte
		 * el flete. Los dos salen de este mismo boton, asi que con un valor unico el paso que
		 * espera el guardado de la compra se resolveria contra el del modal hijo, que todavia
		 * esta en el DOM.
		 *
		 * @returns {String|null}
		 */
		ancla_tour_guardar() {
			return ancla_de(ANCLA_BOTON_GUARDAR, this.model_name)
		},

		loading: {
			set(value) {
				this.$store.commit('auth/setLoading', value)
			},
			get() {
				return this.$store.state.auth.loading
			}
		},
		_show_btn_delete() {
			// console.log('_show_btn_delete:')
			// console.log('check_can_delete: '+this.check_can_delete)
			// console.log('check_permissions: '+this.check_permissions)
			// console.log('show_btn_delete: '+this.show_btn_delete)
			if (this.show_btn_delete && (this.check_can_delete || this.check_permissions)) {
				// console.log('Chequeando permisos para eliminar '+this.model_name)
				return this.can(this.model_name+'.delete')
			}
			// console.log('NO SE ESTAN CHEQUEANDO permisos para eliminar '+this.model_name)
			return this.show_btn_delete
		},
		can_save() {
			// console.log('check_permissions: '+this.check_permissions)
			// console.log('show_btn_save: '+this.show_btn_save)
			if (!this.show_btn_save) {
				return false 
			}
			if (this.check_permissions) {
				if (!this.model.id) {
					return this.can(this.model_name+'.store')
				} else if (this.model.id) {
					return this.can(this.model_name+'.update')
				}
			}
			return true 
		},
		model() {
			if (this.model_prop) {
				return this.model_prop 
			}
			if (this.hasFullReactivity(this.model_name)) {
				return this.modelStoreFromName(this.model_name)
			} else {
				let model = this.modelStoreFromName(this.model_name)
				return {
					...model
				}
			}
		},
		properties() {
			if (this.properties_to_show) {
				return this.properties_to_show
			}
			return this.modelPropertiesFromName(this.model_name)
		},
		title() {
			if (this.model.id) {
				let text = 'Actualizar '+this.singular(this.model_name).toLowerCase()
				let prop_title = this.prop_to_show_in_modal_title(this.model_name)
				if (prop_title) {
					let referencia = this.model[prop_title]
					if (referencia !== null && typeof referencia !== 'undefined' && String(referencia).trim() !== '') {
						text += ' '+referencia
					}
				} else {
					let numero = numero_de_modelo(this.model, this.modelPropertiesFromName(this.model_name))
					if (numero !== '') text += ' N° '+numero
				}
				return text
			}
			return this.create_spanish(this.model_name)
		},

	},
	mounted() {
		/*
			Contraparte de `<model_name>:save-error`: la pantalla que se quedo con un error puede
			pedir que se vuelva a guardar con props extra. Ver `guardar_de_nuevo_con`.
		*/
		this.$root.$on(this.model_name + ':save-retry', this.guardar_de_nuevo_con)
	},
	beforeDestroy() {
		if (this.compra_temporizador) clearTimeout(this.compra_temporizador)
		/*
			🔴 El $off es obligatorio, no higiene. `$root` vive toda la sesion: sin esto, cada vez
			que se monta un formulario queda otro listener pegado y un solo evento dispara N
			guardados.
		*/
		this.$root.$off(this.model_name + ':save-retry', this.guardar_de_nuevo_con)
	},
	watch: {
		/*
			🔴 El listener de `<model_name>:save-retry` se arma en `mounted()` con el nombre de ESE
			momento, pero hay pantallas que reusan esta misma instancia y le cambian el modelo: el ABM
			(`common-vue/views/Abm.vue`) intercambia el `model_name` del view-component con las
			solapas sin volver a montar nada. Sin este watch el listener se quedaba con el nombre
			de la solapa con la que se entro (ej. `category:save-retry`): un `price_type:save-retry`
			no lo escuchaba nadie (el boton "Sincronizar articulos" de la lista de precios no
			guardaba), y al salir el `$off` del `beforeDestroy` sacaba el nombre nuevo y dejaba el
			viejo colgado de una instancia destruida (mision sincronizar-margen-lista-precios,
			1/10/2026). Se mueve el listener al nombre nuevo cada vez que cambia.
		*/
		model_name(nuevo, viejo) {
			this.$root.$off(viejo + ':save-retry', this.guardar_de_nuevo_con)
			this.$root.$on(nuevo + ':save-retry', this.guardar_de_nuevo_con)
		},
	},
	methods: {
		/**
		 * Vuelve a guardar el modelo agregandole props que no salen del formulario.
		 *
		 * Es el segundo tiempo del hook de `<model_name>:save-error`: una pantalla se queda con un
		 * 422, le muestra al usuario una decision, y si el usuario elige seguir, pide el reintento
		 * con la bandera que corresponda (ej: `{ ignorar_limite_credito: true }`).
		 *
		 * Las props valen SOLO para ese envio: se limpian apenas vuelve la respuesta.
		 *
		 * @param {Object} extra_props Claves a mezclar en el payload de este unico guardado.
		 * @returns {void}
		 */
		guardar_de_nuevo_con(extra_props) {
			this.extra_props_del_proximo_guardado = extra_props || {}

			this.save({ close: !this.guardado_sin_cerrar })
		},
		has_many_deleted() {
			this.$emit('has_many_deleted')
		},
		has_many_saved(model) {
			this.$emit('has_many_saved', model)
		},
		press_delete_btn() {
			this.$emit('press_delete_btn')
		},
		restaurar() {
			if (confirm('¿Seguro que quiere restaurar este elemento?')) {
				
				this.restaurando = true
				this.$api.put('papelera/restaurar/'+this.model_name+'/'+this.model.id)
				.then(res => {
					this.restaurando = false
					this.$toast.success('Restaurado') 
					this.$bvModal.hide(this.model_name)
					this.$store.dispatch('papelera/'+this.model_name+'/getModels')

				})
				.catch(err => {
					this.restaurando = false
					this.$toast.error('Error al restaurar')
				})
			}
		},
		onModalClosed() {
			this.$refs?.formulario?.clear_request_changes()
			if (!this.compra_guardado_en_curso) this.clearSaveCheckAlert()
			this.$root.$emit(this.model_name+'-modal-closed');
		},
		/**
		 * Muestra un aviso de validación sobre los botones Guardar del modal.
		 * @param {string} message - Texto a mostrar al usuario.
		 * @param {string} variant - Variante de b-alert (p. ej. danger, warning).
		 */
		setSaveCheckAlert(message, variant) {
			if (!message) {
				return
			}
			this.save_check_alert_message = message
			this.save_check_alert_variant = variant || 'danger'
		},
		/**
		 * Oculta el aviso de validación al guardar (tras guardado exitoso o al cerrar el modal).
		 */
		clearSaveCheckAlert() {
			this.save_check_alert_message = ''
			this.save_check_alert_variant = 'danger'
		},
		/**
		 * Muestra en el alert del modal el mensaje devuelto por la API (p. ej. validación 422).
		 *
		 * @param {import('axios').AxiosError} err Error de la petición de guardado.
		 * @return {void}
		 */
		setSaveErrorFromApi(err) {
			const response = err && err.response
			if (!response || !response.data) {
				this.setSaveCheckAlert('No se pudo guardar. Intente nuevamente.')
				return
			}
			const data = response.data
			const validation_messages = collect_laravel_validation_messages(data)
			if (validation_messages.length) {
				this.setSaveCheckAlert(validation_messages.join(' '))
				return
			}
			if (typeof data.message === 'string' && data.message.trim().length) {
				this.setSaveCheckAlert(data.message.trim())
				return
			}
			this.setSaveCheckAlert('No se pudo guardar. Intente nuevamente.')
		},
		model_deleted() {
			// alert('emitiendo model_deleted desde Index')
			this.$emit('modelDeleted')
		},
		save(info = { close: true }) {
			let self = this
			const es_compra = this.model_name == 'provider_order'
			if (this.guardado_en_curso || this.loading) return Promise.resolve()
			if (es_compra) {
				if (this.compra_guardado_en_curso) {
					return Promise.resolve()
				}
				// El loading global puede apagarse por un pedido accesorio que falla. El POST de
				// una compra sigue siendo único aunque ese otro pedido libere la pantalla.
				this.compra_guardado_en_curso = true
				this.compra_envio_iniciado = false
				this.compra_confirmada = false
			}
			this.guardado_sin_cerrar = info.close === false
			this.guardado_en_curso = true
			return Promise.resolve().then(() => self.check()).then(isValid => {
			// this.setPropsValues()}
			console.log('se mando check')
			console.log('llego esto de check:')
			console.log(isValid)

			if (!isValid) {
				/*
					El guardado no llega a salir, asi que las props extra de un reintento no se
					consumen. Si quedaran, viajarian en el proximo guardado de esta instancia sin
					que nadie lo haya pedido.
				*/
				this.extra_props_del_proximo_guardado = {}
				if (es_compra) this.terminar_guardado_compra()
			}

			if (isValid && !this.loading) {
				/* Validación OK: se oculta el aviso hasta que falle un chequeo posterior. */
				this.clearSaveCheckAlert()
				console.log('mandando solicitud')
				this.$store.commit('auth/setMessage', 'Guardando')
				this.loading = true 
				const modelo_enviado = this.model
				let route = this.route_model_name()
				// let model_to_send = this.model 
				let model_to_send = this.getModelToSend()

				/*
					Props extra de un reintento puntual (ver `guardar_de_nuevo_con`). Se mezclan
					recien aca, en el payload, y no en el modelo: ver el comentario de
					`extra_props_del_proximo_guardado`.
				*/
				if (Object.keys(this.extra_props_del_proximo_guardado).length) {
					model_to_send = {
						...model_to_send,
						...this.extra_props_del_proximo_guardado,
					}
				}

				/* Config de axios de este envio. Ver la prop `skip_global_error_event`. */
				let config_del_envio = {
					// Compras da su propio aviso: el toast genérico invita a reintentar,
					// pero una respuesta perdida no demuestra que la escritura falló.
					skip_global_error_event: es_compra || this.skip_global_error_event,
					// Navegar no deshace una escritura que ya recibió el servidor.
					skip_navigation_cancel: es_compra,
				}
				this.iniciar_espera_de_compra(es_compra)

				// console.log('model_to_send:')
				// console.log(model_to_send)
				if (this.model.id) {
					return this.$api.put(route+'/'+this.model.id, model_to_send, config_del_envio)
					.then(res => {
						this.confirmar_guardado_compra(res, es_compra)
						this.extra_props_del_proximo_guardado = {}
						this.loading = false
						if (es_compra && this.model !== modelo_enviado) {
							this.$store.commit('provider_order/add', res.data.model)
							this.$toast.success('Compra actualizada')
							return
						}
						this.clearSaveCheckAlert()
						this.$toast.success('Actualizado')
						if (this.has_many_parent_model) {
							let index = this.has_many_parent_model[this.has_many_prop.key].findIndex(model => {
								return model.id == this.model.id 
							})
							if (index != -1) {
								this.has_many_parent_model[this.has_many_prop.key].splice(index, 1, res.data.model)
							} else {
								this.has_many_parent_model[this.has_many_prop.key].push(res.data.model)
								this.setModel(this.has_many_parent_model, this.has_many_parent_model_name, [], info.close, info.close)
							}
						} else {
							if (this.model_name == 'user') {
								this.$store.commit('auth/setUser', res.data.model)
								// alert('asd')
								console.log('Volviendo a cargar AUTH')
					        	this.$store.dispatch('auth/me')
							} else {
								this.$store.commit(this.replaceGuion(this.model_name)+'/add', res.data.model)
								// console.log('se agrego este '+this.model_name+': ')
								// console.log(res.data.model)
							}
						}
						this.actualizar_posiciones_de_listas(res.data, model_to_send)
						this.finalizar_guardado(info, res.data.model, modelo_enviado)
						// false: es una actualizacion, no un alta (ver callActions).
						this.callActions(res.data.model, false)
						this.guardado_sin_cerrar = false
					})
					.catch(err => {
						this.extra_props_del_proximo_guardado = {}
						console.log(err)
						this.loading = false
						this.$store.commit('auth/setMessage', '')

						/*
							Hook para que una pantalla puntual se quede con un error de guardado y
							lo resuelva a su manera (por ejemplo, un modal de decision en vez de un
							alert). `$root.$emit` es sincronico en Vue 2, asi que el que escucha
							alcanza a marcar `manejado.valor` antes de que siga esta linea.

							🔴 Es ADITIVO: sin nadie escuchando el evento, `manejado.valor` queda
							en false y el comportamiento es exactamente el de siempre. No cambia
							nada para los demas formularios.
						*/
						let manejado = { valor: false }

						this.$root.$emit(this.model_name + ':save-error', err, manejado)

						if (!manejado.valor) {
							this.setSaveErrorFromApi(err)
						}
						this.atender_error_de_compra(err, es_compra)
						this.recargar_listas_si_cambio(err)
					})
				} else {
					return this.$api.post(route, model_to_send, config_del_envio)
					.then(res => {
						this.confirmar_guardado_compra(res, es_compra)
						this.extra_props_del_proximo_guardado = {}
						this.loading = false
						// Una respuesta tardía actualiza el listado, pero no cierra ni limpia
						// otra compra que el usuario haya abierto mientras esperaba.
						if (es_compra && this.model !== modelo_enviado) {
							this.$store.commit('provider_order/add', res.data.model)
							this.$toast.success('Compra guardada')
							return
						}
						this.clearSaveCheckAlert()
						this.$toast.success('Guardado')
						let created_model = res.data.model 
						if (!this.emit_on_saved_instead_continue) {
							if (this.has_many_parent_model) {
								
								this.$set(this.has_many_parent_model, this.has_many_prop.key, this.has_many_parent_model[this.has_many_prop.key].concat([created_model]))
									
								console.log('Se agrego al parent model '+this.has_many_prop.key)
								
								console.log('has_many_parent_model:')
								console.log(this.has_many_parent_model)
								
								if (!this.has_many_parent_model.id) {
									if (this.has_many_parent_model.childrens) {
										this.has_many_parent_model.childrens.push({
											model_name: this.has_many_prop.has_many.model_name,
											temporal_id: created_model.temporal_id
										})
										console.log('se agrego el temporal id '+created_model.temporal_id)
									} else {
										this.has_many_parent_model.childrens = []
										console.log('se creo la prop childrens')
										this.has_many_parent_model.childrens.push({
											model_name: this.has_many_prop.has_many.model_name,
											temporal_id: created_model.temporal_id
										})
										// console.log('se agrego el id '+created_model.temporal_id)
									}
								} 
							this.setModel(this.has_many_parent_model, this.has_many_parent_model_name, [], info.close, info.close)

							} else {
								this.$store.commit(this.replaceGuion(this.model_name)+'/add', created_model)
							}
						}	
						this.actualizar_posiciones_de_listas(res.data, model_to_send)
						this.finalizar_guardado(info, created_model, modelo_enviado)
						// true: es un alta (ver callActions).
						this.callActions(created_model, true)
						this.guardado_sin_cerrar = false
					})
					.catch(err => {
						this.extra_props_del_proximo_guardado = {}
						console.log('Error catch')
						console.log(err)
						this.loading = false
						this.$store.commit('auth/setMessage', '')

						/*
							Mismo hook que en el PUT. Va en las dos ramas a proposito: la prop y el
							evento estan documentados como del FORMULARIO, no del metodo HTTP. Una
							pantalla que use el gancho al crear y no al actualizar se caeria sin
							ruido.
						*/
						let manejado = { valor: false }

						this.$root.$emit(this.model_name + ':save-error', err, manejado)

						if (!manejado.valor) {
							this.setSaveErrorFromApi(err)
						}
						this.atender_error_de_compra(err, es_compra)
						this.recargar_listas_si_cambio(err)
					})
				}
			} else {
				if (es_compra) this.terminar_guardado_compra()
			}
			}).catch(err => {
				self.loading = false
				self.$store.commit('auth/setMessage', '')
				self.extra_props_del_proximo_guardado = {}
				self.setSaveErrorFromApi(err)
				self.atender_error_de_compra(err, es_compra)
			}).finally(() => {
				this.guardado_en_curso = false
			})
		},
		iniciar_espera_de_compra(es_compra) {
			if (!es_compra) return
			this.compra_envio_iniciado = true
			this.compra_modelo_enviado = this.model
			// El plazo libera la interfaz, NO aborta ni reintenta la compra: el servidor
			// puede seguir procesándola. El candado local permanece hasta tener respuesta.
			this.compra_temporizador = setTimeout(() => {
				this.loading = false
				this.$store.commit('auth/setMessage', '')
				this.setSaveCheckAlert('Seguimos esperando la confirmación de la compra. Podés consultar el listado en otra pestaña. No vuelvas a cargarla: todavía puede guardarse. Conservá el comprobante y el detalle antes de cerrar esta pestaña.', 'warning')
			}, 60000)
		},
		terminar_guardado_compra() {
			if (this.compra_temporizador) clearTimeout(this.compra_temporizador)
			this.compra_temporizador = null
			this.compra_guardado_en_curso = false
		},
		confirmar_guardado_compra(res, es_compra) {
			if (!es_compra) return
			if (!res || !res.data || !res.data.model || !res.data.model.id) {
				throw new Error('La respuesta no confirmó la compra guardada')
			}
			// Conservar la identidad ANTES de los efectos de interfaz: si alguno falla,
			// el formulario ya no puede repetir el alta de una compra que sí se confirmó.
			this.$set(this.compra_modelo_enviado, 'id', res.data.model.id)
			this.compra_confirmada = true
			this.terminar_guardado_compra()
			this.clearSaveCheckAlert()
		},
		atender_error_de_compra(err, es_compra) {
			if (!es_compra) return
			if (this.compra_temporizador) clearTimeout(this.compra_temporizador)
			this.compra_temporizador = null
			const status = err && err.response && err.response.status
			if (!this.compra_envio_iniciado || this.compra_confirmada || (status >= 400 && status < 500 && status != 408)) {
				this.terminar_guardado_compra()
				return
			}
			// Incluso un 500 puede venir de armar la respuesta DESPUÉS del commit. Sin
			// confirmación no hay reintento seguro: no se libera otro POST a ciegas.
			this.setSaveCheckAlert('No pudimos confirmar si la compra se guardó. Antes de volver a cargarla, revisá el listado en otra pestaña y consultá a soporte si no aparece. Conservá el comprobante y el detalle antes de cerrar esta pestaña.', 'warning')
		},
		route_model_name() {
			
			let route_string = this.$store.state[this.model_name].route_string

			if (typeof route_string != 'undefined' && route_string != '') {
				return route_string
			}

			return this.routeString(this.model_name)
		},
		finalizar_guardado(info, model, modelo_enviado) {
			if (this.model === modelo_enviado) {
				this.$refs?.formulario?.clear_request_changes()
			}
			if (info.close) {
				setTimeout(() => {
					this.$bvModal.hide(this.modal_id || this.model_name)
				}, 100)
			} else if (model && model.id && !this.model_prop && this.model === modelo_enviado) {
				// El alta pasa a edición con el ID devuelto, sin reabrir el modal.
				const formulario = JSON.parse(JSON.stringify(model))
				const properties = this.preparar_propiedades_del_modelo(formulario, this.model_name)
				this.$store.commit(this.model_name+'/setModel', { model: formulario, properties })
			}
		},
		actualizar_posiciones_de_listas(data, model_to_send) {
			if (this.model_name !== 'price_type' || !model_to_send.orden_listas) return
			if (Array.isArray(data.posiciones_listas)) {
				this.$store.commit('price_type/setPosiciones', data.posiciones_listas)
			} else {
				this.$store.dispatch('price_type/getModels')
			}
		},
		recargar_listas_si_cambio(err) {
			if (this.model_name === 'price_type' && err.response?.data?.errors?.orden_listas) {
				this.$refs.formulario?.set_selected_group_title('General')
				this.$store.dispatch('price_type/getModels')
			}
		},
		getModelToSend() {
			let model_to_send = {
				...this.model,
				...this.$refs?.formulario?.request_changes,
			}
			/*
			 * `model_id` le dice a la API de qué padre cuelga lo que se guarda.
			 *
			 * Misión soporte-t243-m79 (ticket 243, Ferretotal): en el modal de un has_many (la factura
			 * dentro de la compra, la alícuota dentro de la factura) el padre real es
			 * `has_many_parent_model`. Antes se mandaba siempre `selected_model` del store del hijo, pero
			 * ese valor solo lo escribe `create()` al tocar "Agregar" y nadie lo limpia: quedaba la ÚLTIMA
			 * compra donde se agregó una factura, y al guardar una factura de otra compra la API la
			 * reubicaba ahí. Si el padre todavía no tiene id (compra nueva sin guardar) no se manda nada:
			 * la API genera el temporal_id y el padre engancha al hijo al guardarse.
			 * Sin padre has_many se conserva el comportamiento de siempre (selected_model del store).
			 */
			if (this.has_many_parent_model) {
				model_to_send.model_id = this.has_many_parent_model.id
			} else {
				let store = this.$store.state[this.model_name]
				if (typeof store != 'undefined') {
					let selected_model = this.$store.state[this.model_name].selected_model 
					if (typeof selected_model != 'undefined') {
						model_to_send.model_id = selected_model.id 
					}
				}
			}

			if (this.prop_to_send_on_save) {
				model_to_send[this.prop_to_send_on_save.key] = this.prop_to_send_on_save.value
			}

			if (this.props_to_send_on_save.length) {

				this.props_to_send_on_save.forEach(prop_to_send => {

					model_to_send[prop_to_send.key] = prop_to_send.value
				}) 
			}

			if (this.props_to_send_on_save_function) {
				model_to_send = this[this.props_to_send_on_save_function](model_to_send)
			}

			// Algunos endpoints (ej: sale-tax) esperan la relacion belongs_to_many como un array plano de ids
			// (ej: "article_ids") en lugar del array de objetos completos que usa la convencion generica de
			// belongs_to_many (GeneralHelper::attachModels en el backend). El modelo declara esto con la
			// propiedad `send_belongs_to_many_ids_as` en la definicion del belongs_to_many.
			this.properties.forEach(prop => {
				if (prop.belongs_to_many && prop.send_belongs_to_many_ids_as && Array.isArray(this.model[prop.key])) {
					let related_ids = []
					this.model[prop.key].forEach(related_model => {
						related_ids.push(related_model.id)
					})
					model_to_send[prop.send_belongs_to_many_ids_as] = related_ids
				}
			})

			// if (this.model_name == 'expense') {
			// 	model_to_send.payment_methods = this.$store.state.expense.selected_payment_methods.map(payment_method => {
			// 		return {
			// 			id: payment_method.id,
			// 			amount: payment_method.amount,
			// 			caja_id: payment_method.caja_id,
			// 		}
			// 	})
			// }

			return model_to_send
		},
		setPropsValues() {
			this.properties.forEach(prop => {
				if (
					(prop.type == 'text' 
					|| prop.type == 'textarea' 
					|| prop.type == 'date' 
					// || prop.type == 'checkbox' 
					|| prop.type == 'select')

					&& typeof prop.not_show_on_form == 'undefined' && typeof prop.show_only_if_is_created == 'undefined') {
				
					let input = document.getElementById(this.model_name+'-'+prop.key)

					if (input) {
						this.model[prop.key] = input.value
					} 

				}
			})
		},
		async check() {
		    return new Promise((resolve) => {
		        let ok = true;
		        let numero = null;

		        this.properties.forEach(prop => {
		            if (prop.required) {
						/*
							Misión sucursal-siempre (23/10/2026): un campo que el formulario NO muestra (su
							v_if_function da false) no se exige, porque no hay cómo completarlo. Es lo que
							saca el "Deposito" de las compras y de las promociones con una sola sucursal
							(mostrar_campo_de_sucursal en src/mixins/model_functions.js).
						*/
						let oculto_por_v_if = !!(
							prop.v_if_function
							&& typeof this[prop.v_if_function] == 'function'
							&& !this[prop.v_if_function](prop, this.model)
						)
						if (
							oculto_por_v_if
							|| (
								typeof prop.required_if_models_length != 'undefined'
								&& !this.modelsStoreFromName(prop.required_if_models_length).length
							)
						) {

		            	} else {

			                if (ok && this.propType(prop, this.model) == 'select' && this.model[prop.key] == 0) {
			                    this.setSaveCheckAlert('Ingrese ' + this.propText(prop));
			                    ok = false;
			                } else if (ok && this.model[prop.key] == '') {
			                    this.setSaveCheckAlert('Ingrese ' + this.propText(prop));
			                    ok = false;
			                }
		            	}
		            }

		            if (
		            	prop.check_length
		            	&& typeof this.model[prop.key] != 'undefined' 
		            	&& this.model[prop.key] != ''
		            	&& this.model[prop.key] !== null
		            ) {
		            	let input = document.getElementById(this.model_name+'-'+prop.key)

		            	if (input) {

			            	if (input.value.length != prop.check_length) {
			            		this.setSaveCheckAlert('El campo '+this.propText(prop)+' debe tener '+prop.check_length+' caracteres')
			            		ok = false	
			            	}
		            	}
		            }

		            if ((prop.type == 'number' || prop.filter_type == 'number') && this.model[prop.key]) {
		                numero = '' + this.model[prop.key];
		                if (numero.includes(',')) {
		                    numero = numero.replace(',', '.');
		                    this.model[prop.key] = numero;
		                }
		            }
		        });

		        this.checkRelationsFiltered();
		        if (this.save_check_function) {
		        	console.log('save_check_function:')
		        	console.log(this.save_check_function)
		            ok = this[this.save_check_function]();
		            if (!ok && !this.save_check_alert_message) {
		            	this.setSaveCheckAlert('No se pudo guardar. Revise los datos ingresados.')
		            }
		        }

		        /*
		         * Validación adicional: chequeo de repetidos al momento de CREAR.
		         * Esto asegura que el usuario no pueda crear duplicados si no presionó Enter
		         * o si no se disparó blur en el input antes de guardar.
		         */
		        if (ok) {
		        	let is_creating_model = !this.model || !this.model.id
		        	if (is_creating_model) {
		        		/* Resolver usuario owner (si el autenticado es empleado). */
		        		let auth_user = this.$store && this.$store.state && this.$store.state.auth ? this.$store.state.auth.user : null
		        		let owner_user = auth_user && auth_user.owner ? auth_user.owner : auth_user

		        		/*
		        		 * Ejecuta chequeos en serie (uno por vez) para mantener el flujo simple
		        		 * y evitar múltiples requests simultáneas.
		        		 */
		        		let props_to_check = this.properties.filter(p => {
		        			return p && p.use_to_check_if_is_repeat
		        		})

		        		let check_next_prop = (index) => {
		        			if (!ok || index >= props_to_check.length) {
		        				console.log('termino check: ')
		        				console.log(ok)
		        				resolve(ok)
		        				return
		        			}

		        			let prop = props_to_check[index]

		        			/* Caso particular: permitir `provider_code` repetido en artículos según configuración. */
		        			if (
		        				this.model_name == 'article'
		        				&& prop.key == 'provider_code'
		        				&& owner_user
		        				&& Number(owner_user.usa_provider_codes_repetidos) === 1
		        			) {
		        				check_next_prop(index + 1)
		        				return
		        			}

		        			/* Si no hay valor cargado, no se chequea. */
		        			let current_value = this.model && this.model[prop.key] != null ? String(this.model[prop.key]) : ''
		        			if (current_value.trim() == '') {
		        				check_next_prop(index + 1)
		        				return
		        			}

		        			/* Chequeo por API (si corresponde), o local si el prop así lo define. */
		        			if (prop.chequear_buscando_desde_api) {
		        				let filters = [
		        					{
		        						type: 'text',
		        						igual_que: current_value.toLowerCase(),
		        						key: prop.key,
		        					},
		        				]

		        				this.$store.commit('auth/setMessage', 'Chequeando ' + this.propText(prop))
		        				this.$store.commit('auth/setLoading', true)

		        				this.$api.post('search/' + this.model_name, { filters })
		        				.then(res => {
		        					this.$store.commit('auth/setLoading', false)
		        					let models = res && res.data && res.data.models ? res.data.models : []
		        					if (models.length) {
		        						/* Si existe repetido, se bloquea el guardado. */
		        						ok = false
		        						this.setSaveCheckAlert(
		        							'Ya hay un ' + this.singular(this.model_name) + ' con este ' + this.propText(prop),
		        							'warning'
		        						)
		        						let input = document.getElementById(this.model_name + '-' + prop.key)
		        						if (input) {
		        							setTimeout(() => {
		        								input.focus()
		        							}, 150)
		        						}
		        					}
		        					check_next_prop(index + 1)
		        				})
		        				.catch(err => {
		        					this.$store.commit('auth/setLoading', false)
		        					/*
		        					 * Si falla el chequeo, por seguridad bloqueamos el guardado para no crear duplicados
		        					 * sin poder validar.
		        					 */
		        					ok = false
		        					this.setSaveCheckAlert('Error al chequear repetidos')
		        					console.log(err)
		        					check_next_prop(index + 1)
		        				})
		        			} else {
		        				/* Chequeo local contra store (fallback). */
		        				let models_store = this.modelsStoreFromName(this.model_name)
		        				let finded = models_store.find(model => {
		        					return model[prop.key] && String(model[prop.key]).toLowerCase() == current_value.toLowerCase()
		        				})
		        				if (typeof finded != 'undefined') {
		        					ok = false
		        					this.setSaveCheckAlert(
		        						'Ya hay un ' + this.singular(this.model_name) + ' con este ' + this.propText(prop),
		        						'warning'
		        					)
		        					let input = document.getElementById(this.model_name + '-' + prop.key)
		        					if (input) {
		        						setTimeout(() => {
		        							input.focus()
		        						}, 150)
		        					}
		        				}
		        				check_next_prop(index + 1)
		        			}
		        		}

		        		check_next_prop(0)
		        		return
		        	}
		        }

		        console.log('termino check: ')
		        console.log(ok)
		        resolve(ok); // Retorna true o false
		    });
		},
		checkRelationsFiltered() {
			let relations_filtered = this.$store.state[this.model_name].relations_filtered
			if (typeof relations_filtered != 'undefined' && relations_filtered.length) {
				relations_filtered.forEach(relation_filtered => {
					this.removeRelationFiltered(this.model_name, this.model, relation_filtered)
				})
				this.$store.commit(this.model_name+'/setDeletedModelsFromRelationFiltered', [])
			}
		},
		/**
		 * Corre las acciones de despues de guardar y avisa al padre con `modelSaved`.
		 *
		 * El segundo argumento del evento, `{ es_nuevo }`, es ADITIVO (mision
		 * cliente-desde-arca-en-vender, 4/10/2026): los listeners de siempre declaran un solo
		 * parametro y lo ignoran. Hace falta porque `modelSaved` sale tanto del POST como del PUT,
		 * y el buscador de cliente de Vender (search/Index.vue con `elegir_al_crear`) tiene que
		 * distinguirlos: elige solo al cliente recien creado. El PUT lo dispara tambien el chip del
		 * cliente ya elegido (search/SelectedInfo.vue abre su formulario para editarlo), y ahi no
		 * hay nada que elegir.
		 *
		 * @param {Object} model Modelo que devolvio la API.
		 * @param {Boolean} es_nuevo true si vino del POST (alta), false si vino del PUT.
		 * @returns {void}
		 */
		callActions(model, es_nuevo) {
			this.actions_after_save.forEach(action => {
				this.$store.dispatch(action)
			})
			this.$emit('modelSaved', model, { es_nuevo: !!es_nuevo })
		}
	},
}
</script>
<style lang="sass">
@import '@/sass/_custom.scss'
// 7/9/2026 -- aca habia un @if/@else sobre $theme, que es una variable de COMPILACION fijada en
// 'light' en _custom.scss: la rama oscura NUNCA se emitio.
//
// La rama muerta (`.modal-content { background: #1d1d1d !important }` y `.modal-header,
// .modal-header > .close { color: ... !important }`) se BORRO sin reemplazo: _dark_theme.sass ya
// resuelve `.modal-content`, `.modal-header` y `.close` para todos los modales del sistema.
//
// 🔴 Lo que si estaba VIVO es la rama @else, y era el defecto mas caro del archivo: ese
// `color: rgba(0, 0, 0, .6) !important` se aplica a TODOS los modales del sistema y, por ser
// !important, le ganaba al `html.dark-mode .modal-content { color: var(--color-text-primary) }`
// del tema -- un !important le gana a cualquier declaracion normal por mas especificidad que
// tenga. O sea: en modo oscuro el texto de cada modal seguia saliendo negro sobre fondo oscuro.
//
// Se resuelve con contraparte de tiempo de ejecucion en vez de con `var(--token, <literal>)`:
// --color-text-primary vale #212529 en claro y este literal da #666 sobre blanco, asi que el
// fallback moveria de forma VISIBLE el gris de todos los modales en modo claro, que es lo unico
// que no se puede tocar. Con el `html.dark-mode` de abajo --(0,2,1) contra (0,1,0), los dos con
// !important-- el modo claro queda exactamente igual que hoy y el oscuro se arregla.
.modal-content
	color: rgba(0, 0, 0, .6) !important

html.dark-mode .modal-content
	color: var(--color-text-primary) !important

.modal-body
	.b-form-datepicker
		// margin-bottom: 250px
	// min-height: 500px

// Footer del modal generico de formulario (10/8/2026).
//
// Todas las reglas van anidadas bajo .model-modal-footer a proposito: este <style> es global
// (tiene que alcanzar el interior de btn-loader y btn-delete, que son componentes hijos), y sin
// ese anidado el chasis se le filtraria a los 147 usos de btn-loader del sistema. Por el mismo
// motivo el estilo entra por la clase contenedora y NO se toca BtnLoader.vue ni BtnDelete.vue.
//
// Los colores salen todos de custom properties de _dark_theme.sass, sin fallbacks del tipo
// var(--x, #hex): un fallback tapa una variable faltante y deja el modo oscuro roto sin que
// nadie se entere.
.model-modal-footer
	display: flex
	flex-wrap: wrap
	align-items: center
	gap: 10px
	width: 100%

	.btn
		height: 38px
		padding: 0 18px
		border-radius: 10px
		font-size: 0.875rem
		font-weight: 600
		line-height: 1
		display: inline-flex
		align-items: center
		justify-content: center
		gap: 8px
		border: 1px solid transparent
		transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease

		&:focus-visible
			outline: none
			// Mismo anillo de foco que BtnAccion.vue del modulo de Cajas.
			box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.25)

		&:disabled
			opacity: 0.6
			cursor: default

	// Eliminar: fantasma con acento rojo, no rojo lleno. Dos acciones de igual peso visual
	// hacen que no se destaque ninguna, que es lo que el grupo 371 ya corrigio en Cajas.
	//
	// Se pisan tambien :hover, :focus y :active porque Bootstrap pinta .btn-danger en cada uno
	// por separado: cubriendo solo el estado normal, el boton volvia a ponerse rojo lleno al
	// apretarlo. Alcanza con la especificidad de dos clases (.model-modal-footer__eliminar.btn)
	// contra la de una (.btn-danger): no hace falta ningun !important.
	.model-modal-footer__eliminar.btn,
	.model-modal-footer__eliminar.btn:focus,
	.model-modal-footer__eliminar.btn:not(:disabled):not(.disabled):active
		background: transparent
		border-color: var(--color-border)
		color: var(--btn-peligro-texto)

	.model-modal-footer__eliminar.btn:hover
		background: var(--btn-peligro-fondo)
		border-color: var(--btn-peligro-borde)
		color: var(--btn-peligro-texto)

	.model-modal-footer__acciones
		display: flex
		gap: 8px
		margin-left: auto

	.model-modal-footer__guardar-abierto.btn
		border-color: var(--color-primary)

	@media (max-width: 575px)
		.btn
			padding: 0 10px

	.model-modal-footer__guardar.btn,
	.model-modal-footer__guardar.btn:focus,
	.model-modal-footer__guardar.btn:not(:disabled):not(.disabled):active
		background: var(--color-primary)
		border-color: var(--color-primary)
		color: #fff

	.model-modal-footer__guardar.btn:hover
		// brightness en vez de un token de azul oscuro: --color-primary vale distinto en claro
		// y en oscuro, y un hex de hover fijo se pelearia con uno de los dos.
		filter: brightness(0.94)
		background: var(--color-primary)
		border-color: var(--color-primary)
		color: #fff

	// Restaurar (papelera): mismo chasis, conserva su verde de Bootstrap.
	.model-modal-footer__restaurar
		margin-left: auto

// El alert de validacion vive arriba de los botones, fuera del flex.
.model-modal-footer__alerta
	border-radius: 10px
	border: none
	font-size: 0.875rem
	padding: 0.6rem 0.9rem
	margin-bottom: 12px
</style>
