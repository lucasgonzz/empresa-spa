<template>

	<!--
		Panel del botón de WhatsApp (misión whatsapp-numeros-del-cliente): el número al que se manda el
		comprobante (editable) y la lista de números que ya se usaron con este cliente. Es presentacional:
		no llama a la API ni abre WhatsApp, sólo emite `send` (Enter o ícono, con el texto escrito), `pick`
		(clic en un número de la lista) y `close` (Esc). Lo posiciona y lo abre WhatsappBtn.

		@click.stop y @mousedown.stop: la fila de Ventas abre el modal de la venta al hacer clic y la de la
		cuenta corriente se selecciona; un clic acá no tiene que disparar eso.
	-->
	<div
	class="wnp"
	role="dialog"
	aria-label="Enviar por WhatsApp"
	@click.stop
	@mousedown.stop
	@keydown.esc.stop.prevent="$emit('close')">

		<label
		class="wnp__label"
		:for="input_id">
			Enviar a este número
		</label>

		<div class="wnp__fila">

			<input
			ref="input"
			:id="input_id"
			class="form-control form-control-sm wnp__input"
			type="tel"
			inputmode="tel"
			autocomplete="off"
			maxlength="40"
			placeholder="Ej: 351 555-1234"
			v-model="typed"
			@keydown.enter.prevent="send">

			<button
			type="button"
			class="btn btn-success btn-sm wnp__enviar"
			title="Enviar por WhatsApp"
			aria-label="Enviar por WhatsApp"
			:disabled="is_sending"
			@click="send">
				<i class="bi bi-whatsapp"></i>
			</button>

		</div>

		<div
		v-if="numbers_list.length"
		class="wnp__titulo">
			Números usados
		</div>

		<ul
		v-if="numbers_list.length"
		class="wnp__lista">
			<li
			v-for="number in numbers_list"
			:key="number.phone">
				<button
				type="button"
				class="wnp__item"
				@click="$emit('pick', number)">
					<i class="bi bi-clock-history"></i>
					<span>+{{ number.phone }}</span>
				</button>
			</li>
		</ul>

		<div
		v-else
		class="wnp__estado">
			{{ is_loading ? 'Cargando…' : 'Todavía no usaste otros números con este cliente.' }}
		</div>

	</div>

</template>

<script>

let next_input_number = 0

export default {

	props: {

		/**
		 * Números extra del cliente ({id, phone}), el de uso más reciente primero. La lista completa: el
		 * panel hace scroll por dentro, no la recorta.
		 */
		numbers_list: {
			type: Array,
			default: () => [],
		},

		/**
		 * Texto con el que arranca el input (teléfono del cliente o el último número que falló).
		 * NO llamarla `phone`: choca con el método `phone()` del mixin global dates.js (ver WhatsappBtn).
		 */
		initial_phone: {
			type: String,
			default: '',
		},

		/** Se está pidiendo la lista de números. */
		is_loading: {
			type: Boolean,
			default: false,
		},

		/** Se está guardando un número: el botón de enviar queda deshabilitado. */
		is_sending: {
			type: Boolean,
			default: false,
		},

	},

	data() {

		next_input_number++

		return {

			/* Lo que el usuario tiene escrito en el input. */
			typed: this.initial_phone,

			/* Id único del input, para enlazar la etiqueta (puede haber un panel por fila). */
			input_id: 'wnp-input-' + next_input_number,

		}

	},

	watch: {

		/* El botón se reutilizó con otro cliente (o cambió el texto a conservar): el input se reinicia. */
		initial_phone(value) {

			this.typed = value

		},

	},

	methods: {

		/**
		 * Pide enviar al número escrito (Enter o ícono). Emite el texto tal cual: lo valida y normaliza la API.
		 */
		send() {

			if (this.is_sending) {

				return

			}

			this.$emit('send', this.typed)

		},

		/**
		 * Lleva el foco al input (lo llama WhatsappBtn si el cliente no tiene teléfono o falló el guardado).
		 */
		focus_input() {

			if (this.$refs.input) {

				this.$refs.input.focus()

			}

		},

	},

}

</script>

<style scoped lang="sass">
.wnp
	box-sizing: border-box
	display: flex
	flex-direction: column
	gap: 6px
	width: min(280px, calc(100vw - 16px))
	max-height: calc(100vh - 16px)
	padding: 10px
	background-color: var(--bg-card)
	color: var(--color-text-primary)
	border: 1px solid var(--color-border)
	border-radius: 8px
	box-shadow: 0 6px 20px rgba(0, 0, 0, .18)
	white-space: normal
	text-align: left

.wnp__label,
.wnp__titulo
	margin: 0
	font-size: 12px
	font-weight: 600
	color: var(--color-text-primary)

.wnp__fila
	display: flex
	gap: 6px

.wnp__input
	flex: 1 1 auto
	min-width: 0

.wnp__enviar
	flex: 0 0 auto
	box-shadow: none

// La lista completa se queda dentro del panel: si es larga hace scroll (nunca se recorta a unos pocos).
.wnp__lista
	margin: 0
	padding: 0
	list-style: none
	overflow-y: auto
	min-height: 0
	max-height: 220px

.wnp__item
	display: flex
	align-items: center
	gap: 8px
	width: 100%
	padding: 8px
	border: 0
	border-radius: 6px
	background: transparent
	color: var(--color-text-primary)
	text-align: left
	box-shadow: none
	cursor: pointer

	&:hover,
	&:focus
		background: var(--bg-hover)
		box-shadow: none

.wnp__estado
	font-size: 12px
	color: var(--color-text-secondary)
</style>
