<template>
	<div>

		<!--
			El modal sigue montado aunque el botón ya no lo abra siempre: en created() inicializa las preferencias
			de columnas del módulo (cache global o API) y guarda lo que se edita sobre la tabla. Sólo se abre en
			teléfono, en la papelera y en las pantallas cuya tabla no se edita en el lugar.
		-->
		<modal-component
		ref="preferences_modal"
		:model_name="model_name"
		:preference_scope="preference_scope"
		:keep_module_filters="keep_module_filters"></modal-component>

		<!-- Un solo icono, del set de Bootstrap Icons como el resto de la barra. Antes eran DOS
		     iconos apilados dentro del mismo boton (ojo + lista), el unico caso asi de toda la
		     barra, y el par no decia "elegir columnas".
		     Si la tabla de esta pantalla se puede editar en el lugar, el boton la pone en modo edicion
		     y mientras tanto pasa a ser el de acento "Listo" (guarda y vuelve a la normalidad). -->
		<b-button
		class="props-to-show-btn"
		:class="editing ? 'toolbar-btn--acento' : 'toolbar-btn--icono'"
		size="sm"
		:title="editing ? 'Guardar las columnas y salir de la edición' : 'Editar las columnas de la tabla'"
		data-testid="btn-props-to-show"
		@click="on_button_click">
			<template v-if="editing">
				<i class="bi bi-check-lg"></i>
				<span class="props-to-show-btn__text">Listo</span>
			</template>
			<i
			v-else
			class="bi bi-layout-three-columns"></i>
		</b-button>
	</div>
</template>
<script>
import {
	bootstrap_module_column_preferences_if_needed,
	props_to_show_modal_id,
	table_column_preference_cache_is_loaded,
} from '@/common-vue/helpers/column_preferences_helper'
import {
	choose_button_action,
	props_to_show_restore_commit,
	rows_changed,
	should_clear_filters,
	snapshot_props_to_show,
	table_key,
} from '@/common-vue/helpers/column_editing'
import {
	close_session,
	get_session,
	has_editable_table,
	open_session,
} from '@/common-vue/helpers/column_editing_session'

export default {
	props: {
		model_name: String,
		/**
		 * Ámbito de vista de la tabla (ej. 'por_entregar'): columnas propias de esa pantalla,
		 * separadas de las del listado principal del modelo. Ver la prop homónima en Modal.vue.
		 */
		preference_scope: {
			type: String,
			default: null,
		},
		/* Ver la prop homónima en Modal.vue: guardar columnas no limpia filtros ni recarga el listado del modelo. */
		keep_module_filters: {
			type: Boolean,
			default: false,
		},
	},
	computed: {
		// Tiene que ser el mismo id que arma Modal.vue: con ámbito lleva el sufijo, porque el
		// listado de Ventas y Por Entregar montan cada uno su modal sobre el mismo modelo.
		modal_id() {
			return props_to_show_modal_id(this.model_name, this.preference_scope)
		},
		/**
		 * Clave de la tabla que este botón gobierna (modelo + ámbito).
		 *
		 * @returns {string}
		 */
		session_key() {
			return table_key(this.model_name, this.preference_scope)
		},
		/**
		 * true mientras la tabla de esta pantalla está en modo edición.
		 *
		 * @returns {boolean}
		 */
		editing() {
			return !!get_session(this.session_key)
		},
		/**
		 * true si hay una tabla montada que se puede editar en el lugar.
		 *
		 * @returns {boolean}
		 */
		table_available() {
			return has_editable_table(this.session_key)
		},
	},
	data() {
		return {
			// true mientras se espera que baje el caché de preferencias para poder abrir la edición (nota c).
			loading_preferences: false,
		}
	},
	components: {
		ModalComponent: () => import('@/common-vue/components/view/header/props-to-show/Modal'),
	},
	beforeDestroy() {
		// Salir de la pantalla en plena edición guarda, igual que tocar "Listo".
		if (this.editing) {
			this.finish_editing()
		}
	},
	methods: {
		/**
		 * Toque del botón: según el estado edita sobre la tabla, guarda y sale, o abre la ventana de siempre.
		 *
		 * @returns {void}
		 */
		on_button_click() {
			let modal = this.$refs.preferences_modal
			let modal_ready = !!(modal && typeof modal.sync_config_rows_only === 'function' && typeof modal.save_rows === 'function')
			let action = choose_button_action({
				editing: this.editing,
				table_available: this.table_available && modal_ready,
				is_mobile: !!this.is_mobile,
			})
			if (action === 'finish') {
				this.finish_editing()
			} else if (action === 'start') {
				this.start_editing_when_ready()
			} else {
				this.$bvModal.show(this.modal_id)
			}
		},
		/**
		 * Abre la edición sólo cuando el caché de preferencias de columnas ya bajó. Con el caché frío las filas de la
		 * sesión saldrían de los defaults del modelo y, si el usuario cambiara algo y guardara, pisaría su preferencia
		 * guardada. Mientras baja no se abre nada y los toques extra se ignoran. Si no pudo bajar, no se abre.
		 *
		 * @returns {void}
		 */
		start_editing_when_ready() {
			if (table_column_preference_cache_is_loaded(this.$store)) {
				this.start_editing()
				return
			}
			if (this.loading_preferences) {
				return
			}
			let self = this
			this.loading_preferences = true
			if (this.$toast && this.$toast.info) {
				this.$toast.info('Cargando las columnas guardadas…')
			}
			this.$store.dispatch('table_column_preference/getModels')
			.then(function () {
				self.loading_preferences = false
				if (table_column_preference_cache_is_loaded(self.$store)) {
					self.start_editing()
				} else if (self.$toast && self.$toast.error) {
					self.$toast.error('No se pudieron cargar las columnas guardadas. Probá de nuevo en un momento.')
				}
			})
			.catch(function () {
				self.loading_preferences = false
				if (self.$toast && self.$toast.error) {
					self.$toast.error('No se pudieron cargar las columnas guardadas. Probá de nuevo en un momento.')
				}
			})
		},
		/**
		 * Abre la sesión de edición con las filas actuales de la preferencia (las mismas que muestra el modal).
		 * Antes de abrirla (la tabla aplica la vista previa apenas la ve abierta) toma una foto de las columnas que el
		 * store del módulo muestra hoy, para devolverlas si la sesión se cierra sin guardar.
		 *
		 * @returns {void}
		 */
		start_editing() {
			let modal = this.$refs.preferences_modal
			modal.sync_config_rows_only()
			let store_snapshot = snapshot_props_to_show(this.$store.state[this.model_name], this.preference_scope)
			open_session(this.session_key, modal.config_rows, store_snapshot)
		},
		/**
		 * Termina la edición: si no cambió nada sólo cierra la sesión (no hay PUT) y la tabla vuelve a las columnas que
		 * tenía antes de entrar (la vista previa no se guardó); si cambió, guarda con el mismo guardado de siempre. Los
		 * filtros se limpian y el listado se recarga SÓLO si se sacó alguna columna.
		 *
		 * @returns {void}
		 */
		finish_editing() {
			let session = get_session(this.session_key)
			if (!session) {
				return
			}
			let initial_rows = session.initial_rows
			let rows = session.rows
			let modal = this.$refs.preferences_modal
			close_session(this.session_key)
			if (!rows_changed(initial_rows, rows) || !modal) {
				// Nada que guardar: lo que se ve al salir tiene que ser lo guardado, no la vista previa.
				this.restore_preview_snapshot(session)
				return
			}
			modal.save_rows(rows, { clear_filters: should_clear_filters(initial_rows, rows) })
		},
		/**
		 * Al salir sin cambios deja la tabla mostrando lo guardado: devuelve la foto tomada al abrir la sesión, SÓLO si
		 * el store todavía tiene lo que puso la vista previa (si otro escribió en el medio, eso es más nuevo), y después
		 * vuelve a correr el arranque normal de preferencias por si la guardada llegó durante la edición.
		 *
		 * @param {{store_snapshot: (Object|null), preview_props: (Array|null|undefined)}} session Sesión que se cierra.
		 * @returns {void}
		 */
		restore_preview_snapshot(session) {
			let restore = props_to_show_restore_commit(
				session.store_snapshot,
				this.preference_scope,
				this.$store.state ? this.$store.state[this.model_name] : undefined,
				session.preview_props
			)
			if (restore) {
				this.$store.commit(this.model_name + '/' + restore.mutation, restore.payload)
			}
			// Guardado por typeof igual que en el hook de destrucción del mixin: el reintento es un paso opcional del cierre.
			if (typeof this.reapply_saved_preferences === 'function') {
				this.reapply_saved_preferences()
			}
		},
		/**
		 * Vuelve a correr el arranque normal de preferencias del módulo: si quedó sin columnas y el caché de preferencias
		 * (y las dependencias del módulo) ya están listos, aplica la guardada; sin preferencia guardada no aplica defaults. Si el módulo ya tiene columnas no hace nada.
		 *
		 * @returns {void}
		 */
		reapply_saved_preferences() {
			let preference_type = this.preference_scope ? 'table_' + this.preference_scope : 'table'
			bootstrap_module_column_preferences_if_needed(this.$store, this.model_name, preference_type, { only_when_saved: true })
		},
	},
}
</script>
<style lang="sass">
// Con el texto "Listo" el botón deja de ser un cuadrado de solo icono: ícono y texto en línea.
.props-to-show-btn
	.props-to-show-btn__text
		margin-left: 6px
		font-weight: 600
</style>
