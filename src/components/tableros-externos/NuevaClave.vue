<template>
	<section class="nueva-clave">

		<h5 class="nueva-clave__titulo">Nueva clave</h5>

		<b-form @submit.prevent="enviar">

			<b-form-group label="Nombre" label-for="tableros-externos-nombre" description="Para reconocerla después, por ejemplo «Power BI de gerencia».">
				<b-form-input
				id="tableros-externos-nombre"
				v-model="nombre"
				maxlength="60"
				autocomplete="off"></b-form-input>
			</b-form-group>

			<b-form-group label="Qué datos comparte">
				<b-form-checkbox-group
				v-model="alcances"
				stacked
				data-testid="tableros-externos-alcances">
					<b-form-checkbox
					v-for="dataset in ofrecidos"
					:key="dataset.slug"
					:value="dataset.slug">
						{{ dataset.nombre }}
						<small class="nueva-clave__descripcion">{{ dataset.descripcion }}</small>
					</b-form-checkbox>
				</b-form-checkbox-group>
			</b-form-group>

			<b-alert v-for="(texto, indice) in errores" :key="'e' + indice" show variant="warning" data-testid="tableros-externos-error-formulario">{{ texto }}</b-alert>

			<b-button type="submit" variant="primary" :disabled="guardando">Crear clave</b-button>

		</b-form>

	</section>
</template>
<script>
import { alcances_ofrecidos, validar_formulario } from '@/utils/tableros_externos'

/*
	Formulario de nueva clave: nombre y casillas de los datasets disponibles para el comercio. Valida en el front
	(la API vuelve a validar) y avisa al orquestador con { nombre, alcances }.
*/
export default {
	props: {
		/* Catálogo de datasets. */
		catalogo: { type: Array, default: () => [] },
		/* true mientras el orquestador crea la clave. */
		guardando: { type: Boolean, default: false },
	},
	data() {
		return {
			/* Nombre escrito. */
			nombre: '',
			/* Slugs elegidos. */
			alcances: [],
			/* Errores de validación del formulario. */
			errores: [],
		}
	},
	computed: {
		/**
		 * Datasets que se pueden elegir: solo los disponibles para este comercio.
		 *
		 * @returns {Array}
		 */
		ofrecidos() {
			return alcances_ofrecidos(this.catalogo)
		},
	},
	methods: {
		/**
		 * Valida y manda el formulario; si está bien lo limpia.
		 *
		 * @returns {void}
		 */
		enviar() {
			this.errores = validar_formulario({ nombre: this.nombre, alcances: this.alcances })
			if (this.errores.length) {
				return
			}
			this.$emit('crear', { nombre: this.nombre.trim(), alcances: this.alcances.slice() })
			this.nombre = ''
			this.alcances = []
		},
	},
}
</script>
<style lang="sass">
.nueva-clave
	&__titulo
		margin: 0 0 8px
	&__descripcion
		display: block
		color: var(--color-text-secondary)
</style>
