<template>
	<div>

		<resumen-caja></resumen-caja>	

		<movimientos-entre-cajas></movimientos-entre-cajas>	

		<aperturas></aperturas>

		<movimientos></movimientos>

		<liquidacion-config></liquidacion-config>

		<liquidacion-timeline></liquidacion-timeline>

		<sale-modal></sale-modal>

		<view-component
		:models_to_show="models_to_show"
		:mostrar_models_que_vinienen_por_prop_siempre="unidad_tesoreria !== null"
		show_models_if_empty
		model_name="caja">

		<template #horizontal_nav_center>
			<horizontal-nav-center></horizontal-nav-center>
		</template>

			<template #table_left_options="props">
				<table-buttons
				:caja="props.model"></table-buttons>
			</template>

			<!--
				Sucursal con su foto (misión foto-sucursal-y-asistente-configurable): la
				columna mostraba solo el nombre de calle; ahora va el avatar de la sucursal al
				lado. La foto sale de la sucursal del store (la misma que la tabla ya resuelve
				para el nombre), así que sin sucursal asignada la celda queda vacía como antes.
			-->
			<template #table-prop-address_id="props">
				<sucursal-con-foto
				v-if="props.model.address_id"
				:address="resolver_address(props.model)"
				tamano="sm"></sucursal-con-foto>
			</template>

			<!--
				El doble ! no es cosmetico: el backend puede mandar `abierta` como 1/0 y la prop
				esta declarada Boolean, con lo cual Vue tira un warning de tipo por cada fila.
			-->
			<template #table-prop-abierta="props">
				<estado-caja
				:abierta="!!props.model.abierta"></estado-caja>
			</template>

			<!--
				Permisos de la caja (misión cajas-permisos-claros): debajo de cada lista de empleados se ve el
				estado actual (qué pasa si queda vacía) y, debajo de la de Tesorería, la tabla con lo que ve y usa
				cada empleado. `prop_extras` es el punto de extensión ADITIVO de ModelForm: no reemplaza campos.
			-->
			<template #prop_extras="{ prop, model }">
				<permisos-caja
				:prop="prop"
				:model="model"></permisos-caja>
			</template>
		</view-component>
	</div>
</template>
<script>
import { ve_en_tesoreria } from '@/utils/visibilidad_de_caja'
import { cajas_a_mostrar } from '@/utils/cuentas_por_unidad'

export default {
	components: {
		ViewComponent: () => import('@/common-vue/components/view/Index'),
		HorizontalNavCenter: () => import('@/components/caja/components/horizontal-nav-center/Index'),
		TableButtons: () => import('@/components/caja/components/table-buttons/Index'),
		EstadoCaja: () => import('@/components/caja/components/EstadoCaja'),
		PermisosCaja: () => import('@/components/caja/components/permisos/Index'),
		SucursalConFoto: () => import('@/components/common/SucursalConFoto'),

		SaleModal: () => import('@/components/common/SaleModal'),
		MovimientosEntreCajas: () => import('@/components/caja/modals/movimientos-entre-cajas/Index'),
		Aperturas: () => import('@/components/caja/modals/aperturas/Index'),
		Movimientos: () => import('@/components/caja/modals/movimientos/Index'),
		ResumenCaja: () => import('@/components/caja/modals/resumen-caja/Index'),
		LiquidacionConfig: () => import('@/components/caja/modals/liquidacion-config/Index'),
		LiquidacionTimeline: () => import('@/components/caja/modals/liquidacion-timeline/Index'),
	},
	beforeDestroy() {
		// La unidad elegida en Tesorería no sobrevive a la pantalla: al volver a entrar se ven todas las cajas y el listado por defecto
		// corre como siempre (con una unidad elegida la vista le avisa a la tabla que use sus propios modelos).
		this.$store.commit('business_unit/set_unidad_tesoreria', null)
	},
	computed: {
		cajas() {
			return this.$store.state.caja.models 
		},
		/**
		 * Cajas que muestra la tabla: las que el usuario puede ver en Tesorería y, con la extensión `multiempresa`, sólo las de
		 * la unidad elegida arriba (cuentas por unidad, c3). Sin la extensión la unidad es null y la lista queda igual que antes.
		 *
		 * @returns {Array}
		 */
		models_to_show() {

			return cajas_a_mostrar({
				visibles: this.cajas_visibles,
				filtradas: this.$store.state.caja.filtered,
				esta_filtrado: !!this.$store.state.caja.is_filtered,
				unidad_id: this.unidad_tesoreria,
			})
		},
		/**
		 * Unidad elegida en Tesorería (null = todas). Sin la extensión es siempre null.
		 *
		 * @returns {Number|null}
		 */
		unidad_tesoreria() {
			return this.$store.state.business_unit.unidad_tesoreria
		},
		/**
		 * Cajas que el usuario puede ver en Tesorería (sin el filtro por unidad).
		 *
		 * @returns {Array}
		 */
		cajas_visibles() {

			if (this.is_admin) {

				return this.cajas
			}

			const cajas = []

			this.cajas.forEach(caja => {

				if (this.user_can_view_caja_in_tesoreria(caja)) {

					cajas.push(caja)
				}
			})

			return cajas 
		}
	},
	methods: {
		/**
		 * La sucursal de una caja, resuelta contra el store (la misma fuente con la que la
		 * tabla ya arma el nombre de la columna, así trae la `image_url` si el endpoint la
		 * manda). Si no está en el store se usa la relación embebida en la caja, y si no hay
		 * ninguna, null (la celda queda vacía).
		 *
		 * @param {Object} caja Modelo caja del store.
		 * @returns {Object|null}
		 */
		resolver_address(caja) {
			if (!caja || !caja.address_id) {
				return caja && caja.address ? caja.address : null
			}
			let del_store = this.$store.state.address.models.find(function (address) {
				return address.id == caja.address_id
			})
			if (del_store) {
				return del_store
			}
			return caja.address || null
		},
		/**
		 * Determina si el usuario logueado debe ver la fila de esta caja en el módulo de tesorería.
		 * La regla vive en src/utils/visibilidad_de_caja.js (espejo de la de la API): si hay `treasury_users`,
		 * solo ellos ven; si no hay, se usa `users`; si ambas listas están vacías, todos ven. Si la caja trae
		 * `ve_en_tesoreria` calculado por el servidor, se usa ese.
		 *
		 * @param {Object} caja Modelo caja del store (con `treasury_users` y `users`).
		 * @returns {boolean}
		 */
		user_can_view_caja_in_tesoreria(caja) {
			return ve_en_tesoreria(caja, this.user)
		},
	},
}
</script>
<style lang="sass">
// Estado de la caja en la fila. Tres senales suaves en vez de un bloque de color:
// (1) un tinte muy leve, (2) una barra de acento de 3px en el borde izquierdo y
// (3) la pildora de EstadoCaja.vue en la columna Estado. La paleta vive en
// src/sass/_dark_theme.sass, definida en modo claro y oscuro.
//
// El !important NO es decoracion: `.cont-table .common-table td` (en
// common-vue/components/display/table/Index.vue) pinta el fondo del td y pesa (0,2,1);
// `.caja-abierta td` pesa (0,1,1) y sin !important pierde siempre.
//
// La barra va como box-shadow inset y no como border-left: un border agrega 3px al ancho
// de la celda y corre el contenido de la primera columna respecto de las filas vecinas.
.caja-abierta
	td
		background: var(--caja-abierta-fondo) !important

	td:first-child
		box-shadow: inset 3px 0 0 0 var(--caja-abierta-acento)

	// El hover de la tabla (`.common-table tr:hover td`) es una declaracion normal, asi que
	// hoy el !important de arriba se lo come y las filas de cajas son las unicas de todo el
	// sistema que no responden al mouse. Con esta regla vuelve a responder.
	&:hover
		td
			background: var(--caja-abierta-fondo-hover) !important

.caja-cerrada
	td
		background: var(--caja-cerrada-fondo) !important

	td:first-child
		box-shadow: inset 3px 0 0 0 var(--caja-cerrada-acento)

	&:hover
		td
			background: var(--caja-cerrada-fondo-hover) !important
</style>
