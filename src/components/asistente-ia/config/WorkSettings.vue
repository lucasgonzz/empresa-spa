<template>
	<!--
		Sección «Cómo trabaja» del modal de configuración del asistente (S3, misión
		foto-sucursal-y-asistente-configurable; movida desde ConfiguracionAgente.vue por la misión
		config-asistente-consumo-plan, 14/12/2026): la confianza que se le tiene al asistente y el modo de
		pensamiento. Se guarda con PUT api/user/asistente-config.

		Misión asistente-capacidades-y-hilos (22/9/2026): la confianza tiene TRES modos. `directo` ejecuta 16
		tipos de carga en el acto —incluidas una venta y un pago—. La baja, la actualización masiva y la
		unificación de bancos de cheques siguen pidiendo confirmación en los tres modos; la tarjeta nombra las
		dos primeras, que son las que el dueño reconoce. El default sigue siendo `resuelto`: nadie cambia de
		comportamiento porque esta opción exista.
	-->
	<div class="work-settings">
		<!--
			Pregunta 1: confianza / autonomía.

			🔴 Son TRES tarjetas y están escritas a mano, una por una (a diferencia de la pregunta 2, que sale de
			un computed): cada modo tiene una redacción propia y la de `directo` es una advertencia, no un
			subtítulo. Los tres valores son los del enum de `users.agente_confianza` en el back —`cauteloso`,
			`resuelto`, `directo`— y tienen que seguirlo: si allá se agrega o se renombra uno, el bloque se toca
			acá a mano. Un valor guardado que no tenga su tarjeta no rompe nada, pero deja la sección MUDA
			(ninguna opción marcada como activa), que es justo lo que pasaba con `directo` antes de esa misión.
		-->
		<div class="work-settings__pregunta">
			<h6 class="work-settings__titulo-pregunta">¿Cuánta confianza le tenés?</h6>
			<div class="work-settings__opciones">
				<button
				type="button"
				class="work-settings__opcion"
				:class="{ 'work-settings__opcion--activa': confianza == 'cauteloso' }"
				@click="confianza = 'cauteloso'">
					<span class="work-settings__opcion-icono">
						<i class="bi bi-shield-check" aria-hidden="true"></i>
					</span>
					<span class="work-settings__opcion-titulo">Cauteloso</span>
					<span class="work-settings__opcion-desc">Me pregunta todo</span>
				</button>

				<button
				type="button"
				class="work-settings__opcion"
				:class="{ 'work-settings__opcion--activa': confianza == 'resuelto' }"
				@click="confianza = 'resuelto'">
					<span class="work-settings__opcion-icono">
						<i class="bi bi-rocket-takeoff" aria-hidden="true"></i>
					</span>
					<span class="work-settings__opcion-titulo">Resuelto</span>
					<span class="work-settings__opcion-desc">
						Resuelve solo lo simple: lo directo y sin riesgo, como ponerle la foto a
						una sucursal, lo hace al toque y te avisa. Lo que toca plata, siempre te
						pregunta.
					</span>
				</button>

				<button
				type="button"
				class="work-settings__opcion"
				:class="{ 'work-settings__opcion--activa': confianza == 'directo' }"
				@click="confianza = 'directo'">
					<span class="work-settings__opcion-icono">
						<i class="bi bi-key" aria-hidden="true"></i>
					</span>
					<span class="work-settings__opcion-titulo">Directo</span>
					<span class="work-settings__opcion-desc">
						Hace las cargas en el acto y sin preguntarte: un gasto, un pago, una
						compra, una oferta, hasta una venta. Igual te sigue pidiendo
						confirmación para borrar algo y para la actualización masiva de
						artículos. Es el que más confianza pide.
					</span>
				</button>
			</div>
		</div>

		<!-- Pregunta 2: modo de pensamiento -->
		<div class="work-settings__pregunta">
			<h6 class="work-settings__titulo-pregunta">¿Cómo querés que piense?</h6>
			<div class="work-settings__opciones">
				<button
				v-for="opcion in opciones_de_pensamiento"
				:key="opcion.valor"
				type="button"
				class="work-settings__opcion"
				:class="{ 'work-settings__opcion--activa': pensamiento == opcion.valor }"
				@click="pensamiento = opcion.valor">
					<span class="work-settings__opcion-icono">
						<i
						:class="opcion.icono"
						aria-hidden="true"></i>
					</span>
					<span class="work-settings__opcion-titulo">{{ opcion.titulo }}</span>
					<span class="work-settings__opcion-desc">
						{{ opcion.desc }}
					</span>
				</button>
			</div>
		</div>

		<div v-if="config_store && config_store.alta_bebidas_disponible" class="work-settings__pregunta">
			<b-form-checkbox v-model="alta_bebidas" :disabled="cargando_config || guardando" data-testid="config-alta-bebidas">
				Alta completa de bebidas
			</b-form-checkbox>
			<p class="text-muted mt-2">
				Reúne proveedor, bodega, cepa para vinos, presentación, cajas e imagen antes de confirmar.
				Podés apagarla para volver al alta habitual.
			</p>
		</div>
		<div class="work-settings__pie">
			<b-button
			variant="outline-secondary"
			:disabled="guardando"
			@click="cerrar">
				Cancelar
			</b-button>
			<btn-loader
			:loader="guardando"
			:block="false"
			icon_class="bi bi-check-lg"
			text="Guardar"
			@clicked="guardar"></btn-loader>
		</div>
	</div>
</template>
<script>
export default {
	components: {
		BtnLoader: () => import('@/common-vue/components/BtnLoader'),
	},
	data() {
		return {
			// Selección local, arranca en los defaults del sistema (plan: resuelto / agil) y se
			// sincroniza con lo que traiga el store al montarse la sección.
			confianza: 'resuelto',
			alta_bebidas: false,
			// true mientras llega la configuración fresca (no se puede tocar el alta de bebidas).
			cargando_config: false,
			pensamiento: 'agil',
			// true mientras viaja el guardado.
			guardando: false,
		}
	},
	computed: {
		/**
		 * La configuración del asistente que hay en el store (o null si todavía no se pidió).
		 *
		 * @returns {Object|null}
		 */
		config_store() {
			return this.$store.state.ai_chat.asistente_config
		},
		/**
		 * Las tarjetas de la pregunta «¿Cómo querés que piense?».
		 *
		 * @returns {Array} [{ valor, titulo, icono, desc }]
		 */
		opciones_de_pensamiento() {
			return [
				{
					valor: 'agil',
					titulo: 'Ágil',
					icono: 'bi bi-lightning-charge-fill',
					desc: 'Respuestas rápidas y económicas para las consultas de todos los días.',
				},
				{
					valor: 'profundo',
					titulo: 'Profundo',
					icono: 'bi bi-lightbulb',
					desc: 'Razona más a fondo antes de contestar. Tarda más y cuesta más.',
				},
			]
		},
	},
	/**
	 * Al armarse la sección (el modal es lazy: pasa en cada apertura): muestra ya lo que hubiera en el store y
	 * pide la config fresca; cuando llega, vuelve a sincronizar (por si cambió desde otra pestaña).
	 */
	mounted() {
		let self = this
		// La respuesta fresca no debe pisar una elección hecha sobre la configuración anterior.
		this.cargando_config = true
		this.sincronizar_desde_store()
		this.$store.dispatch('ai_chat/fetchAsistenteConfig')
			.then(function () {
				self.sincronizar_desde_store()
			})
			.finally(function () {
				self.cargando_config = false
			})
	},
	methods: {
		/**
		 * Vuelca al estado local lo que haya en el store (si hay algo).
		 */
		sincronizar_desde_store() {
			let cfg = this.config_store
			if (!cfg) {
				return
			}
			if (cfg.confianza) {
				this.confianza = cfg.confianza
			}
			this.pensamiento = cfg.pensamiento == 'profundo' ? 'profundo' : 'agil'
			this.alta_bebidas = !!cfg.alta_bebidas
		},
		/**
		 * Cierra el modal de configuración (Cancelar y después de guardar).
		 */
		cerrar() {
			this.$bvModal.hide('configuracion-agente')
		},
		/**
		 * Guarda la confianza y el modo de pensamiento (y el alta de bebidas si esa función está
		 * disponible), avisa con un toast, refresca el consumo del panel y cierra el modal.
		 */
		guardar() {
			let self = this
			this.guardando = true
			this.$store.dispatch('ai_chat/guardarAsistenteConfig', {
				confianza: this.confianza,
				pensamiento: this.pensamiento,
				...(this.config_store && this.config_store.alta_bebidas_disponible ? { alta_bebidas: this.alta_bebidas } : {}),
			})
				.then(function () {
					self.guardando = false
					self.$toast.success('Listo, tu asistente quedó configurado')
					self.$store.dispatch('ai_chat/fetchMiConsumo')
					self.cerrar()
				})
				.catch(function (err) {
					self.guardando = false
					console.log(err)
					let mensaje = err && err.response && err.response.data && err.response.data.message
						? err.response.data.message
						: 'No pudimos guardar la configuración. Probá de nuevo.'
					self.$toast.error(mensaje)
				})
		},
	},
}
</script>
<style lang="sass">
.work-settings
	&__pregunta
		margin-bottom: 20px

		&:last-child
			margin-bottom: 0

	&__titulo-pregunta
		font-size: .98rem
		font-weight: 700
		color: var(--color-text-primary)
		margin: 0 0 10px 0

	// Las tarjetas van lado a lado en escritorio; se apilan solas cuando no entran (móvil, o la
	// descripción larga de "Resuelto"), sin media queries.
	&__opciones
		display: grid
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr))
		gap: 10px

	// Cada opción es una tarjeta elegible: borde neutro en reposo, y realce con el color de
	// acción cuando está elegida. Sin sombra (el sistema le pone sombra a todo <button>, acá
	// se saca para que se lea como tarjeta y no como botón).
	&__opcion
		display: flex
		flex-direction: column
		align-items: flex-start
		gap: 4px
		text-align: left
		padding: 14px
		border-radius: 12px
		border: 1.5px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		box-shadow: none
		transition: border-color .15s ease, background .15s ease

		&:hover
			border-color: var(--color-primary)

		&--activa
			border-color: var(--color-primary)
			// El tinte azul del tema (--bg-nav-hover): un celeste suave en claro y el azul de acción en baja
			// opacidad en oscuro, así se lee como realce en los dos temas.
			background: var(--bg-nav-hover)

	&__opcion-icono
		font-size: 1.3rem
		line-height: 1
		color: var(--color-primary)
		margin-bottom: 2px

	&__opcion-titulo
		font-weight: 700
		font-size: .95rem

	&__opcion-desc
		font-size: .8rem
		color: var(--color-text-secondary)
		line-height: 1.35

	&__pie
		display: flex
		justify-content: flex-end
		gap: 10px
		margin-top: 22px

@media (prefers-reduced-motion: reduce)
	.work-settings__opcion
		transition: none
</style>
