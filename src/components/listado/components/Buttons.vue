<template>
<div 
class="buttons-listado">
	<!-- Online -->
	<!-- <btn-loader
	v-if="has_online"
	@clicked="setArticleOnline(model)"
	:variant="isArticleOnline(model)"
	size="sm"
	icon="not"
	:block="false"
	:loader="loading_online"></btn-loader> -->

	<b-button-group size="sm">
		<!-- Variantes -->
		<b-button 
		v-if="show_variants" 
		:variant="getVariant()"
		id="btn-variantes"
		@click.stop="showVariants()"
		title="Variantes">
			<b-badge
			class="m-r-5"
			variant="danger"
			v-if="model.article_variants.length">
				{{ cantidad_variantes }}
			</b-badge>
			<i class="bi bi-layers"></i>
		</b-button>

		<!-- Recetas -->
		<b-button 
		v-if="hasExtencion('produccion')"
		variant="success"
		@click.stop="showArticleInRecipes()"
		title="Recetas">
			<i class="bi bi-journal-text"></i>
		</b-button>

	</b-button-group>


	<b-button-group class="m-l-10" size="sm">
		<!-- Movimientos de depositos -->
		<b-button 
		variant="outline-secondary"
		dusk="btn-movimiento-depositos"
		v-if="show_btn_mover_stock"
		@click.stop="show_address_movement"
		class="btn-movimiento-depositos"
		title="Movimientos entre depósitos">
			<i class="bi bi-arrow-left-right"></i>
		</b-button>

		<!-- Movimientos de stock -->
		<!--
			El data-testid lleva el id del articulo porque este bloque de botones se repite en CADA
			fila del listado: sin el id, un [data-testid="btn-stock-movements"] devuelve tantos
			elementos como articulos haya en pantalla. Mismo criterio que el resto de la tabla
			(<model>-<key>-<id>), y en paralelo al `dusk` que ya estaba.
		-->
		<b-button 
		variant="secondary"
		dusk="btn-stock-movements"
		:data-testid="'btn-stock-movements-'+model.id"
		@click.stop="stockMovements()"
		class="btn-stock-movement"
		title="Movimientos de stock">
			<i class="bi bi-arrow-down-up"></i>
		</b-button>

		<!-- Ubicaciones: por sucursal, desde la segunda (misión sucursal-siempre, D1) -->
		<b-button 
		variant="outline-secondary"
		v-if="muestra_sucursales && model.addresses.length"
		@click.stop="show_ubications()"
		title="Ubicaciones">
			<i class="bi bi-geo-alt"></i>
		</b-button>


		<!-- Acopios -->
		<b-button 
		v-if="hasExtencion('acopios')" 
		variant="outline-secondary"
		@click.stop="show_acopios()"
		title="Acopios">
			<b-badge
			class="m-r-5"
			variant="danger"
			v-if="model.sales_with_deliveries_in_acopio.length > 0">
				{{ model.sales_with_deliveries_in_acopio.length }}
			</b-badge>
			<i class="bi bi-archive"></i>
		</b-button>
	</b-button-group>

	<b-button-group class="m-l-10" size="sm">

		<!-- Proveedores -->
		<b-button 
		variant="outline-success"
		dusk="btn-movimiento-depositos"
		v-if="model.providers.length"
		@click.stop="show_providers"
		class="btn-movimiento-depositos"
		title="Proveedores">
			<i class="bi bi-people"></i>
		</b-button>

		<!-- Cambios de precios -->
		<b-button 
		variant="outline-success"
		@click.stop="priceChanges()"
		title="Cambios de precio">
			<i class="bi bi-currency-dollar"></i>
		</b-button>

		<!-- Ventas -->
		<b-button 
		variant="success"
		@click.stop="showSales()"
		title="Ventas">
			<i class="bi bi-cart3"></i>
		</b-button>

	</b-button-group>

	<b-button-group class="m-l-10" size="sm">

		<!-- MercadoLibre -->
		<b-button 
		v-if="hasExtencion('usa_mercado_libre')"
		variant="primary"
		@click.stop="show_meli"
		title="Mercado Libre">
			<b-badge
			class="m-r-5"
			variant="success"
			v-if="model.me_li_id">
				.
			</b-badge>
			<i class="bi bi-shop"></i>
		</b-button>

		<!-- TiendaNube -->
		<b-button 
		v-if="hasExtencion('usa_tienda_nube')"
		variant="primary"
		@click.stop="show_tienda_nube"
		title="Tienda Nube">
			<i class="bi bi-cloud"></i>
		</b-button>
	</b-button-group>
</div>
</template>
<script>
export default {
	components: {
		BtnLoader: () => import('@/common-vue/components/BtnLoader'),
	},
	props: {
		model: Object,
	},
	data() { 
		return {
			loading_featured: 0,
			loading_online: 0,
		}
	},
	computed: {
		cantidad_variantes() {
			return this.model.article_variants.filter(variante => !variante.oculta).length
		},
		order_production_statuses() {
			return this.$store.state.order_production_status.models 
		},
		show_variants() {
			if (this.hasExtencion('article_variants')) {
				
				if (this.model.article_variants.length
					|| (
						this.model.stock === null
						|| this.model.stock == 0
						)
					) {
					return true
				}
			}
			return false
		},
        show_btn_mover_stock() {
            // Mover stock entre depósitos necesita al menos dos (misión sucursal-siempre, D1): con
            // una sola sucursal todo artículo migrado tiene su fila y el botón aparecería sin sentido.
            if (!this.muestra_sucursales) {
                return false
            }
            if (this.model.addresses && this.model.addresses.length) {
                return true 
            }
            if (this.model.article_variants && this.model.article_variants.length) {
                let show = false
                this.model.article_variants.forEach(article_variant => {
                    if (article_variant.addresses.length) {
                        show = true 
                    }
                })
                return show
            }
            return false
        },
	},
	methods: {
		show_ubications() {
			this.setModel(this.model, 'article', [], false)
			this.$bvModal.show('article-ubications')
		},
		show_meli() {
			this.setModel(this.model, 'article', [], false)

			if (this.model.meli_category_id) {

				this.$router.push({name: this.model_name, params: {view: 'del-articulo'}})
				this.$bvModal.show('mercado-libre')
			
			} else {

				this.$bvModal.show('mercado-libre-category-predictor')

			}

		},
		show_tienda_nube() {
			let link = this.owner.tienda_nube_url+'/productos/'+this.model.handle
			window.open(link)
		},
		show_address_movement() {
			this.setModel(this.model, 'article', [], false)
			this.$bvModal.show('address-movement')
		},
		show_providers() {
			this.setModel(this.model, 'article', [], false)
			this.$bvModal.show('article-providers')
		},
		getVariant() {
			if (this.model.article_properties.length) {
				return 'primary'
			}
			return 'outline-primary'
		},
		showArticleInRecipes() {
			this.$store.dispatch('article_used_in_recipes/getModels', this.model)
			this.$bvModal.show('article-used-in-recipes')
		},
		show_acopios() {

			this.setModel(this.model, 'article', [], false)
			this.$bvModal.show('article-acopios')


		},
		showVariants() {
			this.$store.commit('auth/setMessage', 'Cargando')
			this.$store.commit('auth/setLoading', true)

			this.setModel(this.model, 'article', [], false)
			this.$store.commit('article_property/setModels', this.model.article_properties)
			this.$store.commit('article_variant/setModels', this.model.article_variants)
			
			this.$store.commit('article/edit_variants_stock/set_variants_to_update', [])
			
			setTimeout(() => {

				this.$bvModal.show('article-variants')
				this.$store.commit('auth/setLoading', false)
			}, 500)

		},
		showCharts() {
			this.setModel(this.model, 'article', [], false)
			this.$bvModal.show('article-charts')
		},
		showSales() {
			console.log('¿asd')
			this.setModel(this.model, 'article', [], false)
			this.$bvModal.show('article-sales')
		},
		setFeatured() {
			this.loading_featured = true
			this.$api.get(`/article/set-featured/${this.model.id}`)
			.then(res => {
				this.$toast.success('Articulo actualizado')
				this.loading_featured = false 
				this.$store.commit('article/add', res.data.model)
			})
			.catch(err => {
				this.$toast.error('Error al agregar articulo en destacados')
				this.loading_featured = false
				console.log(err)
			})
		},
		isFeatured() {
			if (this.model.featured) {
				return 'success'
			}
			return 'outline-success'
		},
		setArticleOnline() {
			this.loading_online = true
			this.$api.get(`/article/set-online/${this.model.id}`)
			.then(res => {
				this.$toast.success('Articulo actualizado')
				this.loading_online = 0
				this.$store.commit('article/add', res.data.model)
			})
			.catch(err => {
				this.$toast.error('Error al actualizar articulo')
				this.loading_online = 0
				console.log(err)
			})
		},
		isArticleOnline() {
			if (this.model.online == 1) {
				return 'outline-danger'
			}
			return 'danger'
		},
		stockMovements() {
			this.$store.commit('article/setModel', {model: this.model, properties: []})
			this.$bvModal.show('stock-movement-modal-info')
			// Cada apertura arranca sin filtros avanzados y con el panel cerrado.
			this.$store.commit('article/stock_movement/limpiar_busqueda_avanzada')
			this.$store.commit('article/stock_movement/set_busqueda_avanzada_visible', false)
			this.$store.dispatch('article/stock_movement/getModels', this.model)
		},
		priceChanges() {
			this.$store.commit('article/setModel', {model: this.model, properties: []})
			this.$bvModal.show('price-changes')
		},
	}
}
</script>
<style lang="sass">
.buttons-listado
	margin-left: 15px
</style>