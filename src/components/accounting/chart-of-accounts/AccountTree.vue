<template>
	<div class="contab-arbol">

		<div class="contab-arbol__herramientas">
			<b-button
			size="sm"
			variant="outline-secondary"
			class="btn-modulo"
			data-testid="contabilidad-arbol-expandir"
			@click="expandir_todo">
				Expandir todo
			</b-button>
			<b-button
			size="sm"
			variant="outline-secondary"
			class="btn-modulo"
			data-testid="contabilidad-arbol-contraer"
			@click="contraer_todo">
				Contraer todo
			</b-button>
		</div>

		<ul class="contab-arbol__lista">
			<li
			v-for="fila in filas_visibles"
			:key="'cuenta-' + fila.cuenta.id"
			class="contab-arbol__fila"
			:class="{
				'contab-arbol__fila--agrupadora': fila.es_agrupadora,
				'contab-arbol__fila--inactiva': !fila.activa,
			}"
			:data-testid="'contabilidad-cuenta-' + fila.cuenta.code">

				<div
				class="contab-arbol__nombre"
				:style="{ paddingLeft: (fila.nivel * 20) + 'px' }">

					<!-- Las agrupadoras con hijas se pliegan; el resto deja el hueco para alinear. -->
					<button
					v-if="fila.tiene_hijas"
					type="button"
					class="contab-arbol__plegar"
					:aria-label="colapsadas[fila.cuenta.id] ? 'Expandir ' + fila.cuenta.name : 'Contraer ' + fila.cuenta.name"
					@click="alternar(fila.cuenta.id)">
						<i
						class="bi"
						:class="colapsadas[fila.cuenta.id] ? 'bi-chevron-right' : 'bi-chevron-down'"></i>
					</button>
					<span
					v-else
					class="contab-arbol__plegar contab-arbol__plegar--hueco"></span>

					<span class="contab-arbol__codigo">{{ fila.cuenta.code }}</span>
					<span class="contab-arbol__texto">{{ fila.cuenta.name }}</span>
				</div>

				<div class="contab-arbol__marcas">
					<b-badge variant="light">{{ tipo(fila.cuenta.type) }}</b-badge>
					<b-badge
					v-if="fila.es_agrupadora"
					variant="secondary"
					title="Agrupa a otras cuentas: no se asienta directamente.">
						Agrupadora
					</b-badge>
					<b-badge
					v-if="Number(fila.cuenta.is_system) == 1"
					variant="info"
					title="Una operación automática usa esta cuenta: se puede renombrar, pero no borrar.">
						De sistema
					</b-badge>
					<b-badge
					v-if="!fila.activa"
					variant="warning">
						Desactivada
					</b-badge>
				</div>

				<div
				v-if="puede_editar"
				class="contab-arbol__acciones">
					<b-button
					v-if="fila.es_agrupadora"
					size="sm"
					variant="outline-primary"
					class="btn-modulo btn-modulo--fila"
					title="Agregar una cuenta dentro de esta"
					:data-testid="'contabilidad-cuenta-sub-' + fila.cuenta.code"
					@click="$emit('nueva', fila.cuenta)">
						+ Subcuenta
					</b-button>
					<b-button
					size="sm"
					variant="outline-secondary"
					class="btn-modulo btn-modulo--fila"
					:data-testid="'contabilidad-cuenta-editar-' + fila.cuenta.code"
					@click="$emit('editar', fila.cuenta)">
						Editar
					</b-button>
					<b-button
					v-if="Number(fila.cuenta.is_system) != 1"
					size="sm"
					variant="outline-danger"
					class="btn-modulo btn-modulo--fila"
					:data-testid="'contabilidad-cuenta-borrar-' + fila.cuenta.code"
					@click="$emit('borrar', fila.cuenta)">
						Borrar
					</b-button>
				</div>

			</li>
		</ul>

	</div>
</template>
<script>
import { etiqueta_de_tipo } from '@/store/accounting'

/*
	Plan de cuentas en árbol: cada cuenta con su código, nombre, tipo y marcas (agrupadora, de
	sistema, desactivada), sangrada según su cuenta padre y plegable.

	Eventos:
	- nueva: se pidió una cuenta nueva (viaja la cuenta padre, o null para una de primer nivel).
	- editar: se pidió editar una cuenta.
	- borrar: se pidió borrar una cuenta.
*/
export default {
	props: {
		/* ¿El usuario puede editar el plan? Sin eso no se ofrecen las acciones de alta, edición y borrado. */
		puede_editar: {
			type: Boolean,
			default: false,
		},
		/* Plan completo, ordenado por código. */
		cuentas: {
			type: Array,
			required: true,
		},
	},
	data() {
		return {
			/* Cuentas plegadas: { id: true }. */
			colapsadas: {},
		}
	},
	computed: {
		/**
		 * Todas las filas con su nivel (profundidad en la cadena de cuentas padre), si agrupan y si tienen hijas.
		 *
		 * @returns {Array}
		 */
		filas() {
			let por_id = {}
			let con_hijas = {}
			this.cuentas.forEach(function(cuenta) {
				por_id[cuenta.id] = cuenta
				if (cuenta.parent_id) {
					con_hijas[cuenta.parent_id] = true
				}
			})
			let filas = []
			this.cuentas.forEach(function(cuenta) {
				/* Se sube por la cadena de padres (con tope por si hubiera un ciclo en datos viejos). */
				let nivel = 0
				let actual = cuenta
				while (actual.parent_id && por_id[actual.parent_id] && nivel < 12) {
					nivel++
					actual = por_id[actual.parent_id]
				}
				filas.push({
					cuenta: cuenta,
					nivel: nivel,
					es_agrupadora: Number(cuenta.is_postable) == 0,
					activa: Number(cuenta.is_active) == 1,
					tiene_hijas: !!con_hijas[cuenta.id],
				})
			})
			return filas
		},
		/**
		 * Filas que se ven: las que no tienen ningún ancestro plegado.
		 *
		 * @returns {Array}
		 */
		filas_visibles() {
			let colapsadas = this.colapsadas
			let por_id = {}
			this.cuentas.forEach(function(cuenta) {
				por_id[cuenta.id] = cuenta
			})
			return this.filas.filter(function(fila) {
				let padre_id = fila.cuenta.parent_id
				let vueltas = 0
				while (padre_id && por_id[padre_id] && vueltas < 12) {
					if (colapsadas[padre_id]) {
						return false
					}
					padre_id = por_id[padre_id].parent_id
					vueltas++
				}
				return true
			})
		},
	},
	methods: {
		/**
		 * @param {String} tipo
		 * @returns {String} Nombre del tipo de cuenta en castellano.
		 */
		tipo(tipo) {
			return etiqueta_de_tipo(tipo)
		},
		/**
		 * Pliega o despliega una cuenta agrupadora.
		 *
		 * @param {Number} cuenta_id
		 * @returns {void}
		 */
		alternar(cuenta_id) {
			this.$set(this.colapsadas, cuenta_id, !this.colapsadas[cuenta_id])
		},
		/**
		 * Despliega todas las cuentas.
		 *
		 * @returns {void}
		 */
		expandir_todo() {
			this.colapsadas = {}
		},
		/**
		 * Pliega todas las cuentas agrupadoras que tienen hijas.
		 *
		 * @returns {void}
		 */
		contraer_todo() {
			let colapsadas = {}
			this.filas.forEach(function(fila) {
				if (fila.tiene_hijas) {
					colapsadas[fila.cuenta.id] = true
				}
			})
			this.colapsadas = colapsadas
		},
	},
}
</script>
<style lang="sass">
.contab-arbol
	&__herramientas
		display: flex
		gap: 8px
		margin-bottom: 10px

	&__lista
		list-style: none
		margin: 0
		padding: 0
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		overflow: hidden

	&__fila
		display: flex
		flex-wrap: wrap
		align-items: center
		justify-content: space-between
		gap: 6px 12px
		padding: 8px 12px
		border-top: 1px solid var(--color-border-secondary)
		color: var(--color-text-primary)
		&:first-child
			border-top: none
		&--agrupadora
			background: var(--bg-section)
			font-weight: 600
		&--inactiva
			opacity: 0.6

	&__nombre
		display: flex
		align-items: center
		gap: 6px
		flex: 1 1 260px
		min-width: 0

	&__plegar
		flex: 0 0 22px
		width: 22px
		padding: 0
		border: none
		background: transparent
		color: var(--color-text-secondary)
		&--hueco
			display: inline-block

	&__codigo
		color: var(--color-text-secondary)
		font-variant-numeric: tabular-nums
		white-space: nowrap

	&__texto
		overflow-wrap: anywhere

	&__marcas
		display: flex
		flex-wrap: wrap
		gap: 4px

	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 6px
</style>
