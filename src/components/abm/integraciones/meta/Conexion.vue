<template>
	<b-card
	no-body
	class="meta-conexion__tarjeta">
		<div class="meta-conexion__cuerpo">
			<p class="meta-conexion__descripcion">
				Conectá tu cuenta de Facebook e Instagram para que el asistente de IA trabaje con tu Página,
				tu Instagram y tu cuenta publicitaria. Vos elegís qué cuentas usa y podés desconectar cuando quieras.
			</p>

			<!-- ============================== NO DISPONIBLE ============================== -->
			<b-alert
			v-if="!conexion.disponible"
			show
			variant="secondary"
			data-testid="meta-no-disponible">
				Disponible muy pronto.
			</b-alert>

			<!-- ============================== SIN CONECTAR ============================== -->
			<div v-else-if="conexion.estado == 'sin_conectar'">
				<p
				v-if="conexion.mensaje"
				class="meta-conexion__mensaje">{{ conexion.mensaje }}</p>
				<div class="meta-conexion__acciones">
					<b-button
					variant="primary"
					data-testid="meta-conectar"
					@click="$emit('conectar')">
						Conectar
					</b-button>
				</div>
			</div>

			<!-- ============================== RECONECTAR ============================== -->
			<div v-else-if="conexion.estado == 'reconectar'">
				<b-alert
				show
				variant="warning"
				data-testid="meta-reconectar">
					{{ conexion.mensaje || 'Meta pidió que vuelvas a autorizar la conexión.' }}
				</b-alert>
				<div class="meta-conexion__acciones">
					<b-button
					variant="primary"
					@click="$emit('conectar')">
						Reconectar
					</b-button>
					<b-button
					variant="outline-danger"
					@click="$emit('desconectar')">
						Desconectar
					</b-button>
				</div>
			</div>

			<!-- ============================== CONECTADA ============================== -->
			<div v-else>
				<p class="meta-conexion__cuenta">
					Cuenta conectada:
					<strong>{{ nombre_de_la_cuenta }}</strong>
				</p>
				<p
				v-if="conexion.vence_at"
				class="meta-conexion__vence">
					La conexión vence el {{ fecha_de_vencimiento }}.
				</p>
				<b-alert
				v-if="permisos_faltantes.length"
				show
				variant="warning">
					Faltan permisos para algunas funciones: {{ permisos_faltantes.join(', ') }}. Tocá Reconectar y aceptalos.
				</b-alert>
				<div class="meta-conexion__acciones">
					<b-button
					v-if="permisos_faltantes.length"
					variant="primary"
					@click="$emit('conectar')">
						Reconectar
					</b-button>
					<b-button
					variant="outline-danger"
					data-testid="meta-desconectar"
					@click="$emit('desconectar')">
						Desconectar
					</b-button>
				</div>
			</div>
		</div>
	</b-card>
</template>
<script>
/**
 * Tarjeta de estado de la conexión con Facebook e Instagram.
 *
 * Es de presentación: no hace pedidos. Recibe la `conexion` (respuesta de GET integraciones/meta)
 * y avisa con eventos: `conectar` (sirve también para Reconectar) y `desconectar`.
 */
export default {
	name: 'AbmIntegracionesMetaConexion',
	props: {
		// Estado de la conexión: {disponible, estado, mensaje, vence_at, cuenta_meta, permisos_faltantes, ...}
		conexion: {
			type: Object,
			required: true,
		},
	},
	computed: {
		/**
		 * Permisos de Meta que el dueño no aceptó (lista vacía si están todos).
		 *
		 * @returns {Array}
		 */
		permisos_faltantes() {
			return this.conexion.permisos_faltantes || []
		},

		/**
		 * Nombre de la cuenta de Meta conectada.
		 *
		 * @returns {String}
		 */
		nombre_de_la_cuenta() {
			let cuenta = this.conexion.cuenta_meta
			if (cuenta && cuenta.nombre) {
				return cuenta.nombre
			}
			return cuenta && typeof cuenta == 'string' ? cuenta : 'Facebook'
		},

		/**
		 * Fecha de vencimiento legible (dd/mm/aaaa).
		 *
		 * @returns {String}
		 */
		fecha_de_vencimiento() {
			let fecha = new Date(this.conexion.vence_at)
			if (isNaN(fecha.getTime())) {
				return this.conexion.vence_at
			}
			return fecha.toLocaleDateString('es-AR')
		},
	},
}
</script>
<style lang="sass">
.meta-conexion__tarjeta
	margin-bottom: 15px

	.meta-conexion__cuerpo
		padding: 16px

	.meta-conexion__descripcion
		color: var(--color-text-secondary)

	.meta-conexion__acciones
		display: flex
		flex-wrap: wrap
		gap: 8px
		justify-content: flex-end

		@media (max-width: 575px)
			.btn
				width: 100%
</style>
