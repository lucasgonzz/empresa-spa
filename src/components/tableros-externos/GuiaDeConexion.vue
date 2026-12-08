<template>
	<section class="guia-de-conexion">

		<h5 class="guia-de-conexion__titulo">Cómo conectarlo</h5>

		<b-form-group label="Conjunto de datos del ejemplo" label-for="tableros-externos-dataset-guia">
			<b-form-select
			id="tableros-externos-dataset-guia"
			v-model="dataset"
			:options="opciones"></b-form-select>
		</b-form-group>

		<b-tabs content-class="mt-3">

			<b-tab title="Power BI" active>
				<ol>
					<li>En Power BI Desktop: Obtener datos, Consulta en blanco, Editor avanzado.</li>
					<li>Pegá esta consulta y reemplazá <code>&lt;TU_CLAVE&gt;</code> por tu clave.</li>
					<li>Elegí «Cuenta anónima» cuando te pida credenciales: la clave ya va en el encabezado.</li>
				</ol>
				<pre class="guia-de-conexion__codigo" data-testid="tableros-externos-consulta-power-bi">{{ consulta_power_bi_del_dataset }}</pre>
				<p>Más simple, con CSV: Obtener datos, Web, Avanzado, URL <code>{{ url_del_csv }}</code> y el encabezado <code>Authorization</code> con el valor <code>Bearer &lt;TU_CLAVE&gt;</code>. El <code>region=ar</code> de la URL hace que los decimales lleguen con coma y las columnas separadas por punto y coma, como espera Power BI con la configuración regional de Argentina.</p>
			</b-tab>

			<b-tab title="Excel">
				<ol>
					<li>Datos, Obtener datos, Desde la web, Avanzado (o Básica).</li>
					<li>URL: <code>{{ url_del_csv }}</code></li>
					<li>Cuando pida credenciales elegí «Básica»: usuario cualquiera (por ejemplo <code>x</code>) y como contraseña tu clave.</li>
				</ol>
				<p>La URL lleva <code>region=ar</code>: los decimales llegan con coma y las columnas separadas por punto y coma, como espera Excel con la configuración regional de Argentina.</p>
			</b-tab>

			<b-tab title="Looker Studio">
				<ol>
					<li>En una hoja de Google Sheets pegá esta fórmula en la celda A1 y reemplazá <code>&lt;TU_CLAVE&gt;</code> por tu clave.</li>
					<li>En Looker Studio conectá esa hoja como fuente de datos.</li>
				</ol>
				<pre class="guia-de-conexion__codigo" data-testid="tableros-externos-formula">{{ formula_del_dataset }}</pre>
				<p>Si tu hoja está en inglés (o con otra región), la fórmula te va a dar un error o los números se van a leer mal: en Google Sheets elegí Archivo, Configuración, Configuración regional: Argentina. Si necesitás dejarla en inglés, cambiá en la fórmula las comas por punto y coma o al revés según te lo pida la hoja, y usá la URL sin <code>&amp;region=ar</code>.</p>
				<b-alert show variant="warning">
					Atención: con este método la clave queda escrita en la hoja. Creá una clave solo para esto, con únicamente los datos que necesitás, y revocala si compartís la hoja.
				</b-alert>
			</b-tab>

		</b-tabs>

		<p class="guia-de-conexion__nota" data-testid="tableros-externos-tope">
			Un CSV trae como máximo 50.000 filas. Si el conjunto de datos tiene más, la API responde con un aviso en lugar de cortarlo: acotá con <code>desde</code> y <code>hasta</code> (por ejemplo un mes por vez) o usá la conexión paginada de Power BI de la pestaña de arriba.
		</p>

		<p class="guia-de-conexion__nota">
			Los datos se pueden pedir con filtros de fecha (<code>desde</code> y <code>hasta</code>, formato AAAA-MM-DD). Para actualizar, volvé a traer todo el conjunto de datos: las páginas se recorren por cursor y no ven los cambios hechos a filas viejas.
		</p>

	</section>
</template>
<script>
import { alcances_ofrecidos, consulta_power_bi, formula_importdata_ar, url_csv_ar, MARCADOR_DE_CLAVE } from '@/utils/tableros_externos'

/*
	Guía de conexión para Power BI, Excel y Looker Studio. Arma los ejemplos con la lógica pura de
	utils/tableros_externos.js y la URL base que da la API. Los ejemplos usan el marcador <TU_CLAVE>: la clave
	real nunca se escribe acá.
*/
export default {
	props: {
		/* Catálogo de datasets. */
		catalogo: { type: Array, default: () => [] },
		/* URL base de la API de datos. */
		base_url: { type: String, default: '' },
	},
	data() {
		return {
			/* Dataset elegido para los ejemplos. */
			dataset: 'ventas',
		}
	},
	computed: {
		/**
		 * Opciones del selector: los datasets disponibles.
		 *
		 * @returns {Array}
		 */
		opciones() {
			let opciones = []
			alcances_ofrecidos(this.catalogo).forEach(function(item) {
				opciones.push({ value: item.slug, text: item.nombre })
			})
			return opciones
		},
		/**
		 * URL del CSV del dataset elegido.
		 *
		 * @returns {String}
		 */
		url_del_csv() {
			return url_csv_ar(this.base_url, this.dataset)
		},
		/**
		 * Consulta M de Power BI del dataset elegido.
		 *
		 * @returns {String}
		 */
		consulta_power_bi_del_dataset() {
			return consulta_power_bi(this.base_url, this.dataset)
		},
		/**
		 * Fórmula de Google Sheets del dataset elegido (con el marcador en lugar de la clave).
		 *
		 * @returns {String}
		 */
		formula_del_dataset() {
			return formula_importdata_ar(this.base_url, this.dataset, MARCADOR_DE_CLAVE)
		},
	},
}
</script>
<style lang="sass">
.guia-de-conexion
	&__titulo
		margin: 0 0 8px
	&__codigo
		overflow-x: auto
		padding: 10px
		border-radius: 6px
		background: var(--color-surface-muted, #f1f3f5)
	&__nota
		color: var(--color-text-secondary)
</style>
