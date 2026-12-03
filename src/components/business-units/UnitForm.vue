<template>
	<b-modal
	id="unidad-de-negocio-form"
	:title="unidad ? 'Editar unidad de negocio' : 'Nueva unidad de negocio'"
	ok-title="Guardar"
	cancel-title="Cancelar"
	:ok-disabled="enviando"
	@show="al_abrir"
	@ok="guardar">

		<b-alert v-if="error" show variant="danger" data-testid="unidad-error">{{ error }}</b-alert>

		<b-form-group label="Nombre">
			<b-form-input v-model="form.name" maxlength="120" data-testid="unidad-nombre"></b-form-input>
		</b-form-group>

		<b-form-group label="Color">
			<b-form-input type="color" v-model="form.color" data-testid="unidad-color"></b-form-input>
		</b-form-group>

		<b-form-group label="Sucursales">
			<b-form-checkbox-group v-model="form.address_ids" :options="opciones_de_sucursales" stacked></b-form-checkbox-group>
		</b-form-group>

		<b-form-group label="Cajas">
			<b-form-checkbox-group v-model="form.caja_ids" :options="opciones_de_cajas" stacked></b-form-checkbox-group>
		</b-form-group>

		<b-form-group label="Puntos de venta">
			<b-form-checkbox-group v-model="form.afip_information_ids" :options="opciones_de_puntos_de_venta" stacked></b-form-checkbox-group>
		</b-form-group>

		<small class="text-muted">Si pasás una sucursal a otra unidad, sus ventas pasadas se ven en la unidad nueva.</small>

	</b-modal>
</template>
<script>
import { validar_unidad, armar_payload_unidad } from '@/utils/unidades_de_negocio'
import { mensaje_de_error } from '@/store/business_unit'

/*
	Formulario modal de una unidad: nombre, color y tres listas de casillas (sucursales, cajas y puntos de venta) con la
	unidad actual de cada uno entre paréntesis. Valida con los mismos textos que la API.
*/
export default {
	props: {
		// Unidad a editar (null = alta).
		unidad: {
			type: Object,
			default: null,
		},
		// Todas las unidades (para validar el nombre repetido y rotular la unidad actual de cada recurso).
		unidades: {
			type: Array,
			default: () => [],
		},
	},
	data() {
		return {
			form: { name: '', color: '#0a84ff', address_ids: [], caja_ids: [], afip_information_ids: [] },
			enviando: false,
			error: '',
		}
	},
	computed: {
		/**
		 * @returns {Array} Opciones de sucursales con su unidad actual.
		 */
		opciones_de_sucursales() {
			return this.opciones(this.$store.state.address.models, function(address) {
				return address.street
			})
		},
		/**
		 * @returns {Array} Opciones de cajas con su unidad actual.
		 */
		opciones_de_cajas() {
			return this.opciones(this.$store.state.caja.models, function(caja) {
				return caja.name
			})
		},
		/**
		 * @returns {Array} Opciones de puntos de venta con su unidad actual.
		 */
		opciones_de_puntos_de_venta() {
			return this.opciones(this.$store.state.afip_information.models, function(punto) {
				return 'PV ' + (punto.punto_venta || punto.id) + (punto.description ? ' · ' + punto.description : '')
			})
		},
	},
	methods: {
		/**
		 * Arma las opciones de una lista de casillas: nombre y, entre paréntesis, la unidad a la que pertenece hoy.
		 *
		 * @param {Array} modelos Registros del store.
		 * @param {Function} nombre Devuelve el texto de un registro.
		 * @returns {Array}
		 */
		opciones(modelos, nombre) {
			let self = this
			let opciones = []
			modelos.forEach(function(modelo) {
				let texto = nombre(modelo)
				let actual = self.unidades.filter(function(unidad) {
					return unidad.id == modelo.business_unit_id
				})[0]
				if (actual) {
					texto += ' (' + actual.name + ')'
				}
				opciones.push({ value: modelo.id, text: texto })
			})
			return opciones
		},
		/**
		 * Al abrir: llena el formulario con la unidad (o en blanco).
		 *
		 * @returns {void}
		 */
		al_abrir() {
			this.error = ''
			this.form = {
				name: this.unidad ? this.unidad.name : '',
				color: this.unidad && this.unidad.color ? this.unidad.color : '#0a84ff',
				address_ids: this.unidad ? this.unidad.address_ids.slice() : [],
				caja_ids: this.unidad ? this.unidad.caja_ids.slice() : [],
				afip_information_ids: this.unidad ? this.unidad.afip_information_ids.slice() : [],
			}
		},
		/**
		 * Guarda la unidad. No cierra el modal si hay un error (propio o de la API).
		 *
		 * @param {Object} evento Evento de b-modal.
		 * @returns {void}
		 */
		guardar(evento) {
			let self = this
			evento.preventDefault()
			let falla = validar_unidad({ id: this.unidad ? this.unidad.id : undefined, name: this.form.name }, this.unidades)
			if (falla) {
				this.error = falla
				return
			}
			let cuerpo = armar_payload_unidad(this.form)
			if (this.unidad) {
				cuerpo.id = this.unidad.id
			}
			this.enviando = true
			this.$store.dispatch('business_unit/guardar', cuerpo)
			.then(function() {
				self.enviando = false
				self.$bvModal.hide('unidad-de-negocio-form')
				self.$emit('guardada')
			})
			.catch(function(err) {
				self.enviando = false
				self.error = mensaje_de_error(err, 'No se pudo guardar la unidad')
			})
		},
	},
}
</script>
