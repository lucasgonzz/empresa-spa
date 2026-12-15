<template>
	<!--
		Historial de devoluciones de un cliente (misión historial-devoluciones-cliente).

		Debajo del cliente elegido en la tarjeta Venta muestra un botón con la cantidad de notas de
		crédito con artículos que ya tiene. Al apretarlo abre un modal con la tabla (nota, fecha,
		total y venta de origen); elegir una fila muestra el detalle con la misma tarjeta (y su
		botón Imprimir) que el modal de la venta, con "Volver al historial" y, si la nota tiene venta,
		"Ver venta" (abre el modal de ventas en modo lectura, sin seleccionar la venta en el formulario).

		No escribe en el store de devoluciones: abrir y cerrar consultas no cambia el borrador.
		Las respuestas tardías (otro cliente, otra fila, modal cerrado) se descartan con contadores.
	-->
	<div class="dev-historial">

		<!-- Sin cantidad (0, sin cliente o con la consulta caída) no se muestra nada. -->
		<b-button
		v-if="cantidad > 0"
		type="button"
		variant="outline-primary"
		size="sm"
		class="dev-historial__abrir"
		data-testid="btn-historial-devoluciones"
		@click="abrir">
			<i class="bi bi-clock-history"></i>
			{{ texto_cantidad }}
		</b-button>

		<!--
			El contenido sólo existe con el modal abierto. `lazy` evita montar el cuerpo antes de tiempo.
			El modal de la venta se apila encima de éste: al cerrarlo se vuelve al historial o al detalle
			tal como estaban.
		-->
		<b-modal
		:id="modal_id"
		:title="'Historial de ' + client_name"
		size="xl"
		scrollable
		lazy
		hide-footer
		modal-class="dev-historial-modal"
		@hidden="cerrado">

			<div v-if="abierto">

				<!-- Detalle de una nota. -->
				<div v-if="vista == 'detalle'">
					<div class="dev-historial__barra">
						<b-button
						type="button"
						variant="outline-secondary"
						size="sm"
						data-testid="btn-volver-historial"
						@click="volver_al_historial">
							<i class="bi bi-arrow-left"></i>
							Volver al historial
						</b-button>

						<!-- La venta sólo se ofrece si la nota la tiene. -->
						<b-button
						v-if="detalle && detalle.venta"
						type="button"
						variant="outline-primary"
						size="sm"
						data-testid="btn-ver-venta-devolucion"
						@click="abrir_venta">
							<i class="bi bi-receipt"></i>
							Ver venta N° {{ detalle.venta.num }}
						</b-button>
					</div>

					<p
					v-if="cargando_detalle"
					class="dev-historial__estado"
					role="status">
						Cargando la nota…
					</p>

					<div
					v-else-if="error_detalle"
					class="dev-historial__estado"
					role="alert">
						No se pudo cargar la nota.
						<b-button
						type="button"
						variant="link"
						size="sm"
						@click="cargar_detalle">
							Reintentar
						</b-button>
					</div>

					<!-- Tarjeta existente de la devolución: trae su botón Imprimir. -->
					<devolucion
					v-else-if="detalle"
					:devolucion="detalle"></devolucion>
				</div>

				<!-- Tabla del historial. -->
				<div v-else>
					<p
					v-if="cargando_lista"
					class="dev-historial__estado"
					role="status">
						Cargando el historial…
					</p>

					<div
					v-else-if="error_lista"
					class="dev-historial__estado"
					role="alert">
						No se pudo cargar el historial.
						<b-button
						type="button"
						variant="link"
						size="sm"
						@click="cargar_lista">
							Reintentar
						</b-button>
					</div>

					<p
					v-else-if="!lista.length"
					class="dev-historial__estado">
						No hay notas para mostrar.
					</p>

					<!-- Scroll horizontal propio: en teléfono no ensancha la página. -->
					<div
					v-else
					class="dev-historial__tabla">
						<table>
							<thead>
								<tr>
									<th>Nota</th>
									<th>Fecha</th>
									<th class="dev-historial__num">Total</th>
									<th>Venta</th>
								</tr>
							</thead>
							<tbody>
								<!-- La fila entera se puede tocar; el botón de la nota es el acceso por teclado. -->
								<tr
								v-for="devolucion in lista"
								:key="devolucion.id"
								class="dev-historial__fila"
								:data-testid="'fila-devolucion-' + devolucion.id"
								@click="ver_detalle(devolucion)">
									<td>
										<button
										type="button"
										class="dev-historial__nota"
										:aria-label="'Ver el detalle de la nota N° ' + devolucion.num_receipt"
										@click.stop="ver_detalle(devolucion)">
											N° {{ devolucion.num_receipt }}
										</button>
									</td>
									<td>{{ date(devolucion.created_at, true) }}</td>
									<td class="dev-historial__num">{{ importe(devolucion) }}</td>
									<td>{{ devolucion.venta ? 'N° ' + devolucion.venta.num : 'Sin venta' }}</td>
								</tr>
							</tbody>
						</table>
					</div>
				</div>
			</div>
		</b-modal>

		<!-- Modal de ventas existente, en lectura: sin botón Eliminar. -->
		<sale-modal
		v-if="abierto"
		:show_btn_delete="false"></sale-modal>
	</div>
</template>
<script>
export default {
	name: 'HistorialCliente',
	components: {
		Devolucion: () => import('@/components/ventas/modals/devoluciones/Devolucion'),
		SaleModal: () => import('@/components/common/SaleModal'),
	},
	props: {
		// Cliente elegido en la tarjeta Venta.
		client_id: {
			type: [Number, String],
			required: true,
		},
		// Nombre para el título del modal.
		client_name: {
			type: String,
			default: '',
		},
	},
	data() {
		return {
			// Cantidad de notas del cliente (0 mientras no responde o si falla: el botón no se muestra).
			cantidad: 0,
			// true con el modal del historial abierto.
			abierto: false,
			// 'lista' o 'detalle'.
			vista: 'lista',
			// Filas del historial (orden descendente por id, lo resuelve la API).
			lista: [],
			cargando_lista: false,
			error_lista: false,
			// Id de la nota elegida y su detalle.
			selected_id: null,
			detalle: null,
			cargando_detalle: false,
			error_detalle: false,
		}
	},
	computed: {
		/**
		 * @returns {String} Id del modal (hay una sola instancia montada a la vez: Index la monta con key por cliente).
		 */
		modal_id() {
			return 'devoluciones-historial-cliente'
		},
		/**
		 * @returns {String} Texto del botón: "1 devolución" / "3 devoluciones".
		 */
		texto_cantidad() {
			return this.cantidad + (this.cantidad == 1 ? ' devolución' : ' devoluciones')
		},
	},
	watch: {
		/**
		 * Otro cliente: se descarta todo lo del anterior (incluido lo que viaja) y se vuelve a contar.
		 */
		client_id() {
			this.invalidar_pedidos()
			this.cantidad = 0
			this.reiniciar_vistas()
			if (this.abierto) {
				this.abierto = false
				this.$bvModal.hide(this.modal_id)
			}
			this.cargar_cantidad()
		},
	},
	created() {
		// Contadores de pedido (no reactivos): sólo vale la respuesta del último pedido de cada tipo.
		this.seq_cantidad = 0
		this.seq_lista = 0
		this.seq_detalle = 0
		this.seq_venta = 0
		this.cargar_cantidad()
	},
	beforeDestroy() {
		this.invalidar_pedidos()
	},
	methods: {
		/**
		 * Invalida los pedidos en vuelo: sus respuestas se descartan al llegar.
		 *
		 * @returns {void}
		 */
		invalidar_pedidos() {
			this.seq_cantidad++
			this.seq_lista++
			this.seq_detalle++
			this.seq_venta++
		},
		/**
		 * Deja el historial en su estado inicial (lista vacía, sin nota elegida).
		 *
		 * @returns {void}
		 */
		reiniciar_vistas() {
			this.vista = 'lista'
			this.lista = []
			this.cargando_lista = false
			this.error_lista = false
			this.selected_id = null
			this.detalle = null
			this.cargando_detalle = false
			this.error_detalle = false
		},
		/**
		 * @param {Object} devolucion Fila o detalle con total y moneda_id.
		 * @returns {String} Total con el prefijo USD si es en dólares.
		 */
		importe(devolucion) {
			let texto = this.price(devolucion.total, true)
			return devolucion.moneda_id == 2 ? 'USD ' + texto : texto
		},
		/**
		 * Consulta en segundo plano la cantidad de notas del cliente. Es automática: sin indicador
		 * de carga y fuera de los errores globales (si falla, simplemente no hay botón).
		 *
		 * @returns {void}
		 */
		cargar_cantidad() {
			let self = this
			let client_id = this.client_id
			let seq = ++this.seq_cantidad
			if (!client_id) {
				this.cantidad = 0
				return
			}
			this.$api.get('devoluciones/clients/' + client_id + '?count_only=1', {
				skip_global_error_event: true,
			})
			.then(function respuesta_cantidad(res) {
				// Respuesta tardía de otro cliente (o de un pedido reemplazado): no corresponde.
				if (seq !== self.seq_cantidad || client_id != self.client_id) {
					return
				}
				self.cantidad = Number(res.data.cantidad) || 0
			})
			.catch(function error_cantidad() {
				if (seq === self.seq_cantidad && client_id == self.client_id) {
					self.cantidad = 0
				}
			})
		},
		/**
		 * Abre el modal del historial y carga la tabla.
		 *
		 * @returns {void}
		 */
		abrir() {
			this.reiniciar_vistas()
			this.abierto = true
			this.$bvModal.show(this.modal_id)
			this.cargar_lista()
		},
		/**
		 * El modal se cerró: se descarta lo que viaja y se limpia, sin tocar el borrador.
		 *
		 * @returns {void}
		 */
		cerrado() {
			this.seq_lista++
			this.seq_detalle++
			this.seq_venta++
			this.abierto = false
			this.reiniciar_vistas()
		},
		/**
		 * Pide la tabla del historial (también es el reintento ante un fallo).
		 *
		 * @returns {void}
		 */
		cargar_lista() {
			let self = this
			let client_id = this.client_id
			let seq = ++this.seq_lista
			this.cargando_lista = true
			this.error_lista = false
			this.$store.commit('auth/setMessage', 'Cargando historial de devoluciones')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('devoluciones/clients/' + client_id)
			.then(function respuesta_lista(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				if (seq !== self.seq_lista || client_id != self.client_id) {
					return
				}
				self.lista = res.data.devoluciones || []
				self.cargando_lista = false
			})
			.catch(function error_lista() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				if (seq === self.seq_lista && client_id == self.client_id) {
					self.cargando_lista = false
					self.error_lista = true
				}
			})
		},
		/**
		 * Elige una fila: pasa al detalle de la nota.
		 *
		 * @param {Object} devolucion Fila del historial.
		 * @returns {void}
		 */
		ver_detalle(devolucion) {
			this.selected_id = devolucion.id
			// El detalle (y con él el botón Ver venta) aparece cuando llega la respuesta.
			this.detalle = null
			this.vista = 'detalle'
			this.cargar_detalle()
		},
		/**
		 * Pide el detalle de la nota elegida (también es el reintento).
		 *
		 * @returns {void}
		 */
		cargar_detalle() {
			let self = this
			let client_id = this.client_id
			let return_id = this.selected_id
			let seq = ++this.seq_detalle
			this.cargando_detalle = true
			this.error_detalle = false
			this.$store.commit('auth/setMessage', 'Cargando devolución')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('devoluciones/clients/' + client_id + '/' + return_id)
			.then(function respuesta_detalle(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				if (seq !== self.seq_detalle || client_id != self.client_id) {
					return
				}
				self.detalle = res.data.devolucion
				self.cargando_detalle = false
			})
			.catch(function error_detalle() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				if (seq === self.seq_detalle && client_id == self.client_id) {
					self.cargando_detalle = false
					self.error_detalle = true
				}
			})
		},
		/**
		 * Vuelve del detalle a la tabla (ya cargada: no se pide de nuevo).
		 *
		 * @returns {void}
		 */
		volver_al_historial() {
			this.seq_detalle++
			this.seq_venta++
			this.vista = 'lista'
			this.selected_id = null
			this.detalle = null
			this.cargando_detalle = false
			this.error_detalle = false
		},
		/**
		 * Abre la venta de origen de la nota en el modal de ventas existente (setModel), apilado sobre
		 * el historial. Al cerrarlo se vuelve al detalle. Sólo abre si la respuesta sigue vigente: mismo
		 * cliente, misma nota, detalle visible y modal sin cerrar.
		 *
		 * @returns {void}
		 */
		abrir_venta() {
			let self = this
			let client_id = this.client_id
			let return_id = this.selected_id
			let seq = ++this.seq_venta
			this.$store.commit('auth/setMessage', 'Cargando venta')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('devoluciones/clients/' + client_id + '/' + return_id + '/sale')
			.then(function respuesta_venta(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				let vigente = seq === self.seq_venta
					&& client_id == self.client_id
					&& self.abierto
					&& self.vista == 'detalle'
					&& self.selected_id == return_id
				if (!vigente) {
					return
				}
				self.setModel(res.data.model, 'sale')
			})
			.catch(function error_venta() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
			})
		},
	},
}
</script>
<style lang="sass">
.dev-historial
	margin-top: 12px

.dev-historial-modal
	.dev-historial__barra
		display: flex
		flex-wrap: wrap
		justify-content: space-between
		gap: 8px
		margin-bottom: 12px

	.dev-historial__estado
		margin: 0
		color: var(--color-text-secondary)

	// Tabla con scroll horizontal propio: en teléfono no ensancha la página.
	.dev-historial__tabla
		overflow-x: auto
		color: var(--color-text-primary)

		table
			width: 100%
			min-width: 520px
			border-collapse: collapse

		th,
		td
			padding: 8px 10px
			border-bottom: 1px solid var(--color-border-secondary)
			font-size: 0.9rem
			white-space: nowrap

		th
			background: var(--bg-section)
			color: var(--color-text-secondary)
			font-weight: 600
			text-align: left

	.dev-historial__fila
		cursor: pointer

		&:hover
			background: var(--bg-section)

	.dev-historial__num
		text-align: right

	// Botón real de la fila: es lo que se alcanza con Tab y se activa con Enter o espacio.
	.dev-historial__nota
		padding: 0
		border: 0
		background: transparent
		color: var(--color-primary, #0d6efd)
		font-weight: 600
		text-decoration: underline
		cursor: pointer

		&:focus-visible
			outline: 2px solid currentColor
			outline-offset: 2px
</style>
