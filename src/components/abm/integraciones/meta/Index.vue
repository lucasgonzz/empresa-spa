<template>
	<div class="meta-conexion">
		<h4 class="meta-conexion__titulo">Facebook e Instagram</h4>

		<!-- Sólo el dueño del negocio conecta o desconecta cuentas externas -->
		<b-alert
		v-if="!is_owner"
		show
		variant="info">
			Sólo el dueño del negocio puede conectar Facebook e Instagram.
		</b-alert>

		<template v-else>
			<!-- Primera consulta en curso -->
			<p
			v-if="!meta_conexion"
			class="meta-conexion__cargando">
				Consultando la conexión...
			</p>

			<template v-else>
				<conexion
				:conexion="meta_conexion"
				@conectar="conectar_meta"
				@desconectar="desconectar_meta"></conexion>

				<!-- La selección sólo tiene sentido con la cuenta conectada -->
				<seleccion
				v-if="meta_conexion.estado == 'conectada'"
				:paginas="meta_paginas"
				:cuentas_publicitarias="meta_cuentas_publicitarias"
				:meta_pagina_id.sync="meta_pagina_id"
				:meta_cuenta_publicitaria_id.sync="meta_cuenta_publicitaria_id"
				@guardar="guardar_seleccion_meta"></seleccion>
			</template>
		</template>
	</div>
</template>
<script>
import meta_conexion from '@/mixins/meta_conexion'

/**
 * Solapa "Facebook e Instagram" del ABM de Integraciones (misión meta-conexion-clientes).
 *
 * Orquestador: sólo arma el layout y registra los sub-componentes. La lógica (pedidos, indicador
 * de carga, pestaña de Meta) vive en el mixin `meta_conexion`; `Conexion` muestra el estado y
 * `Seleccion` deja elegir la Página y la cuenta publicitaria.
 */
export default {
	name: 'AbmIntegracionesMeta',
	components: {
		Conexion: () => import('@/components/abm/integraciones/meta/Conexion'),
		Seleccion: () => import('@/components/abm/integraciones/meta/Seleccion'),
	},
	mixins: [meta_conexion],
	created() {
		// Estado inicial: lo guardado, para saber si mostrar Conectar o la selección.
		if (this.is_owner) {
			this.cargar_conexion_meta()
		}
	},
	watch: {
		// Cuando la conexión pasa a "conectada" se traen las Páginas y cuentas para los selects.
		'meta_conexion.estado'(estado) {
			if (estado == 'conectada') {
				this.cargar_activos_meta()
			}
		},
	},
}
</script>
<style lang="sass">
.meta-conexion
	width: 100%
	max-width: 780px

	.meta-conexion__titulo
		margin: 12px 0

	.meta-conexion__cargando
		color: var(--color-text-secondary)
</style>
