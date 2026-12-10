<template>
	<b-card
	no-body
	class="meta-seleccion">
		<div class="meta-seleccion__cuerpo">
			<h6 class="meta-seleccion__subtitulo">Qué cuentas usa el sistema</h6>

			<div class="meta-seleccion__campo">
				<label for="meta-pagina">Página de Facebook</label>
				<select
				id="meta-pagina"
				class="custom-select"
				data-testid="meta-pagina"
				v-model="pagina_elegida">
					<option :value="null">Ninguna</option>
					<option
					v-for="pagina in paginas"
					:key="pagina.id"
					:value="pagina.id">{{ texto_de_pagina(pagina) }}</option>
				</select>
			</div>

			<div class="meta-seleccion__campo">
				<label for="meta-cuenta-publicitaria">Cuenta publicitaria</label>
				<select
				id="meta-cuenta-publicitaria"
				class="custom-select"
				data-testid="meta-cuenta-publicitaria"
				v-model="cuenta_elegida">
					<option :value="null">Ninguna</option>
					<option
					v-for="cuenta in cuentas_publicitarias"
					:key="cuenta.id"
					:value="cuenta.id">{{ cuenta.nombre }} ({{ cuenta.moneda }})</option>
				</select>
			</div>

			<div class="meta-seleccion__acciones">
				<b-button
				variant="primary"
				data-testid="meta-guardar"
				@click="$emit('guardar')">
					Guardar
				</b-button>
			</div>
		</div>
	</b-card>
</template>
<script>
/**
 * Selects de Página (con Instagram vinculado y seguidores) y de cuenta publicitaria.
 *
 * Es de presentación: no hace pedidos. Los ids elegidos viajan con `.sync`
 * (`meta_pagina_id` y `meta_cuenta_publicitaria_id`) y `guardar` lo atiende el orquestador.
 */
export default {
	name: 'AbmIntegracionesMetaSeleccion',
	props: {
		// Páginas disponibles: [{id, nombre, seguidores, instagram: {id, usuario}|null}]
		paginas: {
			type: Array,
			default: () => [],
		},
		// Cuentas publicitarias disponibles: [{id, nombre, moneda, estado}]
		cuentas_publicitarias: {
			type: Array,
			default: () => [],
		},
		// Id de la Página elegida (null = ninguna)
		meta_pagina_id: {
			type: String,
			default: null,
		},
		// Id de la cuenta publicitaria elegida (null = ninguna)
		meta_cuenta_publicitaria_id: {
			type: String,
			default: null,
		},
	},
	computed: {
		// Página elegida: lee el prop y avisa el cambio al orquestador
		pagina_elegida: {
			get() {
				return this.meta_pagina_id
			},
			set(valor) {
				this.$emit('update:meta_pagina_id', valor)
			},
		},
		// Cuenta publicitaria elegida: lee el prop y avisa el cambio al orquestador
		cuenta_elegida: {
			get() {
				return this.meta_cuenta_publicitaria_id
			},
			set(valor) {
				this.$emit('update:meta_cuenta_publicitaria_id', valor)
			},
		},
	},
	methods: {
		/**
		 * Texto de una opción de Página: nombre, Instagram vinculado y seguidores.
		 *
		 * @param {Object} pagina {nombre, seguidores, instagram}
		 * @returns {String}
		 */
		texto_de_pagina(pagina) {
			let texto = pagina.nombre
			if (pagina.instagram && pagina.instagram.usuario) {
				texto += ' · Instagram @' + pagina.instagram.usuario
			}
			if (pagina.seguidores) {
				texto += ' · ' + pagina.seguidores + ' seguidores'
			}
			return texto
		},
	},
}
</script>
<style lang="sass">
.meta-seleccion
	margin-bottom: 15px

	.meta-seleccion__cuerpo
		padding: 16px

	.meta-seleccion__campo
		margin-bottom: 12px

		.custom-select
			width: 100%
			text-overflow: ellipsis

	.meta-seleccion__acciones
		display: flex
		justify-content: flex-end

		@media (max-width: 575px)
			.btn
				width: 100%
</style>
