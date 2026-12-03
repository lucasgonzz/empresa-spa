<template>
	<div class="lotes-articulos">

		<p class="lotes-articulos__ayuda">
			Buscá un artículo para que su stock se controle por lote y vencimiento. Cuando lo activás, lo que ya
			tenía en stock queda en un lote «Sin identificar» en cada depósito, y de ahí en adelante cada
			compra, venta y movimiento descuenta primero del lote que vence antes.
		</p>

		<b-form-group
		class="lotes-articulos__buscador"
		label="Artículo">
			<search-component
			id="lotes-articulo-a-controlar"
			model_name="article"
			:model="modelo_de_busqueda"
			:prop="{key: 'article_id', text: 'Artículo', search_from_api: true}"
			placeholder="Buscar un artículo"
			search_from_api
			:save_if_not_exist="false"
			@setSelected="al_elegir_articulo"
			@clearSelected="al_quitar_articulo"></search-component>
		</b-form-group>

		<div
		v-if="articulo"
		class="lotes-articulos__tarjeta"
		data-testid="lotes-articulo-tarjeta">

			<div class="lotes-articulos__nombre">
				{{ articulo.name }}
			</div>

			<div class="lotes-articulos__estado">
				<b-badge
				:variant="articulo.usa_lotes ? 'success' : 'light'">
					{{ articulo.usa_lotes ? 'Controla lotes y vencimientos' : 'No controla lotes' }}
				</b-badge>
			</div>

			<!-- Los artículos con variantes todavía no pueden llevar lotes (lo valida también la API). -->
			<b-alert
			v-if="tiene_variantes"
			show
			variant="warning"
			class="m-t-10 m-b-0">
				Los artículos con variantes todavía no pueden llevar lotes.
			</b-alert>

			<template v-else>

				<!-- Vida útil: opcional; la usa el cálculo del vencimiento sugerido de lo que se produce. -->
				<b-form-group
				class="lotes-articulos__vida-util m-t-15 m-b-0"
				label="Vida útil (días)"
				description="Opcional. Cuántos días dura el artículo desde que se produce o se recibe.">
					<b-form-input
					type="number"
					min="0"
					step="1"
					placeholder="Sin vida útil"
					data-testid="lotes-vida-util"
					v-model="vida_util_dias"></b-form-input>
				</b-form-group>

				<div class="lotes-articulos__acciones">
					<b-button
					v-if="!articulo.usa_lotes"
					variant="primary"
					class="btn-modulo"
					data-testid="lotes-activar"
					:disabled="guardando"
					@click="cambiar_usa_lotes(1)">
						Controlar por lote y vencimiento
					</b-button>
					<template v-else>
						<b-button
						variant="primary"
						class="btn-modulo m-r-10"
						data-testid="lotes-guardar-vida-util"
						:disabled="guardando || !vida_util_cambio"
						@click="guardar_vida_util">
							Guardar vida útil
						</b-button>
						<b-button
						variant="outline-secondary"
						class="btn-modulo"
						data-testid="lotes-desactivar"
						:disabled="guardando"
						@click="confirmar_desactivar">
							Dejar de controlar por lote
						</b-button>
					</template>
				</div>

			</template>

		</div>

	</div>
</template>
<script>
/*
	Prender y apagar "Controla lotes y vencimientos" de un artículo (extensión `lotes_vencimientos`).

	Se hace desde acá y no desde el formulario del artículo porque, al prender, la API crea el lote
	«Sin identificar» de cada depósito con el stock que ya hay: es una operación propia
	(`PUT api/article-lots/article/{id}/usa-lotes`), no un campo más del artículo.
*/
export default {
	components: {
		SearchComponent: () => import('@/common-vue/components/search/Index'),
	},
	data() {
		return {
			/* Modelo vacío que le pasamos al buscador: solo lo usa para saber qué hay elegido. */
			modelo_de_busqueda: { article_id: 0 },
			/* Artículo elegido en el buscador (null: ninguno). */
			articulo: null,
			/* Hay un pedido en vuelo: el botón queda deshabilitado (candado del doble clic). */
			guardando: false,
			/* Vida útil en días que se está escribiendo (texto del input; vacío = sin vida útil). */
			vida_util_dias: '',
		}
	},
	computed: {
		/**
		 * ¿El artículo elegido tiene variantes?
		 *
		 * @returns {Boolean}
		 */
		tiene_variantes() {
			return !!(this.articulo && this.articulo.article_variants && this.articulo.article_variants.length)
		},
		/**
		 * Vida útil escrita, como número entero de días (null si el campo está vacío o no es válido).
		 *
		 * @returns {Number|null}
		 */
		vida_util_a_enviar() {
			let dias = parseInt(this.vida_util_dias, 10)
			return dias > 0 ? dias : null
		},
		/**
		 * ¿La vida útil escrita es distinta de la que el artículo ya tiene guardada?
		 *
		 * @returns {Boolean}
		 */
		vida_util_cambio() {
			if (!this.articulo) {
				return false
			}
			let guardada = parseInt(this.articulo.vida_util_dias, 10)
			return this.vida_util_a_enviar !== (guardada > 0 ? guardada : null)
		},
	},
	methods: {
		/**
		 * Guarda el artículo que se eligió en el buscador.
		 *
		 * @param {Object} resultado Lo que emite el buscador ({ model, ... }).
		 * @returns {void}
		 */
		al_elegir_articulo(resultado) {
			if (!resultado || !resultado.model) {
				return
			}
			this.articulo = resultado.model
			this.vida_util_dias = this.articulo.vida_util_dias ? String(this.articulo.vida_util_dias) : ''
		},
		/**
		 * Olvida el artículo elegido (el botón de limpiar del buscador).
		 *
		 * @returns {void}
		 */
		al_quitar_articulo() {
			this.articulo = null
			this.vida_util_dias = ''
		},
		/**
		 * Pide confirmación antes de apagar los lotes de un artículo: los lotes quedan guardados,
		 * pero el stock deja de repartirse por lote.
		 *
		 * @returns {void}
		 */
		confirmar_desactivar() {
			let self = this
			this.$bvModal.msgBoxConfirm(
				'Los lotes de este artículo quedan guardados, pero el stock deja de repartirse por lote. ' +
				'Si lo volvés a activar, la diferencia que haya queda en «Sin identificar».',
				{
					title: 'Dejar de controlar por lote',
					okTitle: 'Dejar de controlar',
					cancelTitle: 'Cancelar',
					okVariant: 'danger',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.cambiar_usa_lotes(0)
				}
			})
		},
		/**
		 * Guarda solo la vida útil del artículo (sin tocar si controla lotes): la API acepta el
		 * pedido sin `usa_lotes`.
		 *
		 * @returns {void}
		 */
		guardar_vida_util() {
			if (this.guardando || !this.articulo) {
				return
			}
			let self = this
			let dias = this.vida_util_a_enviar
			this.guardando = true
			this.$store.commit('auth/setMessage', 'Guardando la vida útil')
			this.$store.commit('auth/setLoading', true)
			this.$api.put('article-lots/article/' + this.articulo.id + '/usa-lotes', { vida_util_dias: dias }, { skip_global_error_event: true })
			.then(function() {
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$set(self.articulo, 'vida_util_dias', dias)
				self.$toast.success('Se guardó la vida útil')
			})
			.catch(function(err) {
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				let mensaje = err && err.response && err.response.data && err.response.data.message
				self.$toast.error(mensaje ? mensaje : 'No se pudo guardar la vida útil')
			})
		},
		/**
		 * Prende (1) o apaga (0) el control por lote del artículo elegido.
		 *
		 * @param {Number} usa_lotes 1 para activar, 0 para desactivar.
		 * @returns {void}
		 */
		cambiar_usa_lotes(usa_lotes) {
			if (this.guardando || !this.articulo) {
				return
			}
			let self = this
			this.guardando = true
			this.$store.commit('auth/setMessage', usa_lotes ? 'Activando lotes' : 'Desactivando lotes')
			this.$store.commit('auth/setLoading', true)
			/* Al prender se manda también la vida útil escrita (opcional); al apagar no se toca. */
			let datos = { usa_lotes: usa_lotes }
			if (usa_lotes) {
				datos.vida_util_dias = this.vida_util_a_enviar
			}
			this.$api.put('article-lots/article/' + this.articulo.id + '/usa-lotes', datos, { skip_global_error_event: true })
			.then(function() {
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$set(self.articulo, 'usa_lotes', usa_lotes)
				if (usa_lotes) {
					self.$set(self.articulo, 'vida_util_dias', datos.vida_util_dias)
				}
				/* Los artículos que el Listado ya tiene cargados también se enteran del cambio. */
				self.$store.dispatch('article_lot/actualizar_usa_lotes_en_articulos', {
					article_id: self.articulo.id,
					usa_lotes: usa_lotes,
				})
				self.$toast.success(usa_lotes ? 'El artículo ahora controla lotes y vencimientos' : 'El artículo dejó de controlar lotes')
				/* Al prender se creó el lote «Sin identificar»: la lista de lotes cambió. */
				self.$store.dispatch('article_lot/recargar')
			})
			.catch(function(err) {
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				let mensaje = err && err.response && err.response.data && err.response.data.message
				self.$toast.error(mensaje ? mensaje : 'No se pudo cambiar el control por lote')
			})
		},
	},
}
</script>
<style lang="sass">
.lotes-articulos
	max-width: 640px

	&__ayuda
		color: var(--color-text-secondary)
		font-size: 0.95rem
		margin-bottom: 16px

	&__buscador
		max-width: 420px

	&__tarjeta
		margin-top: 12px
		padding: 16px
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__nombre
		font-size: 1.15rem
		font-weight: 600
		color: var(--color-text-primary)
		overflow-wrap: anywhere

	&__estado
		margin-top: 6px

	&__vida-util
		max-width: 260px

	&__acciones
		margin-top: 14px
</style>
