<template>
	<div class="lotes-tabla">

		<div
		v-if="loading && !lotes.length"
		class="text-center m-t-20 m-b-20">
			<b-spinner></b-spinner>
		</div>

		<b-alert
		v-else-if="!lotes.length"
		show
		variant="info"
		data-testid="lotes-vacio">
			No hay lotes con estos filtros.
		</b-alert>

		<template v-else>

			<!--
				responsive: en tablet la tabla scrollea dentro de su caja en vez de apretar las columnas.
				En teléfono se esconden las columnas por depósito y queda como lista (artículo, lote,
				vence, saldo): ver el sass de abajo. Tocar una fila abre el detalle del lote.
			-->
			<div class="tabla-modulo-wrapper">
				<b-table
				responsive
				hover
				table-class="tabla-modulo lotes-tabla__tabla"
				:fields="fields"
				:items="lotes"
				:tbody-tr-class="clase_de_fila"
				primary-key="id"
				@row-clicked="abrir">

					<template #cell(article_name)="data">
						<strong>{{ data.item.article_name }}</strong>
					</template>

					<template #cell(code)="data">
						<span v-if="data.item.is_unidentified">
							Sin identificar
							<i
							class="bi bi-question-circle text-muted m-l-5"
							title="Stock que ya estaba cargado antes de usar lotes, o que salió sin indicar de qué lote."></i>
						</span>
						<span v-else>{{ data.item.code }}</span>
					</template>

					<template #cell(expiration_date)="data">
						<div v-if="data.item.expiration_date">
							{{ fecha_corta(data.item.expiration_date) }}
							<div
							class="lotes-tabla__dias"
							:class="'lotes-tabla__dias--' + data.item.estado">
								{{ texto_de_dias(data.item.dias) }}
							</div>
						</div>
						<span
						v-else
						class="text-muted">
							Sin vencimiento
						</span>
					</template>

					<template #cell(depositos)="data">
						<div
						v-for="saldo in data.item.saldos"
						:key="'saldo-' + data.item.id + '-' + saldo.address_id"
						class="lotes-tabla__deposito">
							<span class="text-muted">{{ saldo.address_name || 'Sin depósito' }}</span>
							<strong>{{ numero_es(saldo.amount) }}</strong>
						</div>
					</template>

					<template #cell(saldo_total)="data">
						<strong>{{ numero_es(data.item.saldo_total) }}</strong>
					</template>

				</b-table>
			</div>

			<!-- Capsula de paginación del sistema (misma forma que la de ofertas y el Display). -->
			<div
			v-if="paginacion.total"
			class="paginacion-modulo m-t-15">
				<div class="paginacion-modulo__barra">
					<span class="paginacion-modulo__meta">
						{{ numero_es(paginacion.total) }} {{ palabra_resultados(paginacion.total) }}
					</span>
					<template v-if="paginacion.total > paginacion.per_page">
						<span
						class="paginacion-modulo__separador"
						aria-hidden="true"></span>
						<b-pagination
						class="paginacion-modulo__pages m-0"
						pills
						v-model="pagina_actual"
						:total-rows="paginacion.total"
						:per-page="paginacion.per_page"></b-pagination>
					</template>
				</div>
			</div>

		</template>

	</div>
</template>
<script>
import { palabra_resultados } from '@/utils/textos_busqueda'
import { fecha_corta, texto_de_dias } from '@/store/article_lot'

/*
	Tabla de lotes con saldo: artículo, lote, vencimiento (con los días que faltan), saldo por
	depósito y saldo total. Los vencidos van con un tinte rojo suave y los que vencen en los
	próximos 30 días en ámbar, con los tokens de color del sistema (modo oscuro incluido).
	La fila entera es clickeable: abre el detalle del lote (padre).
*/
export default {
	computed: {
		lotes() {
			return this.$store.state.article_lot.models
		},
		paginacion() {
			return this.$store.state.article_lot.paginacion
		},
		loading() {
			return this.$store.state.article_lot.loading
		},
		/**
		 * Página actual: al cambiarla desde la paginación se pide esa página a la API.
		 */
		pagina_actual: {
			get() {
				return this.paginacion.page
			},
			set(valor) {
				if (valor != this.paginacion.page) {
					this.$store.dispatch('article_lot/cargar', { page: valor })
				}
			},
		},
		/**
		 * Columnas. "Por depósito" solo existe con dos o más sucursales; en teléfono se esconde
		 * con la clase `lotes-tabla__col-deposito` (ver sass).
		 *
		 * @returns {Array}
		 */
		fields() {
			let columnas = [
				{ key: 'article_name', label: 'Artículo' },
				{ key: 'code', label: 'Lote' },
				{ key: 'expiration_date', label: 'Vence' },
			]
			if (this.muestra_sucursales) {
				columnas.push({
					key: 'depositos',
					label: 'Por depósito',
					class: 'lotes-tabla__col-deposito',
				})
			}
			columnas.push({ key: 'saldo_total', label: 'Saldo', class: 'text-right' })
			return columnas
		},
	},
	methods: {
		/**
		 * @param {Number} cantidad
		 * @returns {String} «resultado» o «resultados».
		 */
		palabra_resultados(cantidad) {
			return palabra_resultados(cantidad)
		},
		/**
		 * @param {String|null} fecha
		 * @returns {String} Fecha en DD/MM/AAAA.
		 */
		fecha_corta(fecha) {
			return fecha_corta(fecha)
		},
		/**
		 * @param {Number|null} dias
		 * @returns {String} Cuánto falta (o cuánto pasó) del vencimiento.
		 */
		texto_de_dias(dias) {
			return texto_de_dias(dias)
		},
		/**
		 * Clase de la fila según el estado del lote: vencido (rojo) o por vencer (ámbar).
		 *
		 * @param {Object} lote Fila de la tabla.
		 * @returns {String}
		 */
		clase_de_fila(lote) {
			if (!lote) {
				return ''
			}
			return 'lotes-fila lotes-fila--' + lote.estado
		},
		/**
		 * Avisa al padre qué lote se eligió para abrir su detalle.
		 *
		 * @param {Object} lote Fila clickeada.
		 * @returns {void}
		 */
		abrir(lote) {
			this.$emit('abrir', lote)
		},
	},
}
</script>
<style lang="sass">
.lotes-tabla
	&__tabla
		// Piso de ancho: abajo de esto las celdas se parten. Con `responsive` dispara el scroll
		// interno de la caja en tablet (en teléfono se anula más abajo y queda como lista).
		min-width: 680px

	&__dias
		font-size: 0.8rem
		color: var(--color-text-secondary)
		&--vencido
			color: var(--color-text-danger-strong, #9c3a36)
			font-weight: 600
		&--por_vencer
			color: var(--color-text-warning-strong, #7a5b00)
			font-weight: 600

	&__deposito
		display: flex
		justify-content: space-between
		gap: 12px

// Las filas clickeables llevan el cursor de mano. El tinte va en el <td> y no en el <tr> porque
// _tables.sass y _dark_theme.sass pintan el <tr> con !important (ver _controles_modulo.sass).
.tabla-modulo-wrapper .tabla-modulo .lotes-fila
	cursor: pointer

.tabla-modulo-wrapper .tabla-modulo .lotes-fila--vencido td
	background: var(--bg-danger-soft, #fdecec)

.tabla-modulo-wrapper .tabla-modulo .lotes-fila--por_vencer td
	background: var(--bg-warning-soft, #fff8e1)

// Teléfono: lista de artículo, lote, vence y saldo total (sin columnas por depósito).
@media (max-width: 575.98px)
	.lotes-tabla
		&__tabla
			min-width: 0
		&__col-deposito
			display: none
</style>
