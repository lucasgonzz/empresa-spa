import { build_price_type_modal_extra_properties, usa_lista_de_precios } from '@/common-vue/helpers/article_dynamic_table_columns'

export default {
	computed: {
		addresses() {
			return this.$store.state.address.models
		},
		price_types() {
			return this.$store.state.price_type.models
		},
		props_to_show() {
			return this.$store.state.article.props_to_show
		},
		properties_to_show() {
	        return this.set_properties_to_show()
	    },
		listas_de_la_ficha() {
			if (!this.ownerUsesListasDePrecio() && !usa_lista_de_precios(this)) {
				return []
			}
			return this.$store.getters['price_type/listas'].slice().sort((a, b) => {
				return (Number(b.position) || 0) - (Number(a.position) || 0) || b.id - a.id
			})
		},
		puede_crear_lista() {
			return this.ownerUsesListasDePrecio()
				&& this.listas_de_la_ficha.length > 0
				&& this.can('price_type.store')
		},
		hidden_price_properties() {
			// La lista espejo edita estos mismos campos dentro de la tarjeta.
			const precio_final = this.listas_de_la_ficha.find(lista => Number(lista.es_precio_final) === 1)
			if (!precio_final) {
				return []
			}
			const campos = ['percentage_gain', 'price', 'final_price']
			// Con API vieja el editor general sigue siendo la única opción para el margen del proveedor.
			if (precio_final.supports_article_price_type_provider_margin === true) {
				campos.push('apply_provider_percentage_gain')
			}
			return campos
		},
		price_type_modal_extra_properties() {
			return build_price_type_modal_extra_properties(this.listas_de_la_ficha)
		},
	},
	methods: {
		set_properties_to_show() {

			let props = []

			if (this.props_to_show.length) {

				props = this.props_to_show
			} else {

				props = this.get_properties_to_show_ordenadas('article')
			}

			// En el listado NO renderizamos group_title (eso es solo para el modal/Form)
		    // Si entran acá, rompen el cálculo de índices y el orden de columnas.
		    props = props.filter(prop => prop.key)

			if (
				this.user
				&& !this.owner.online
				&& !this.hasExtencion('imagenes')
			) {
				props = props.filter(prop => prop.key != 'images')
			}

			return props
		},
		get_table_relation_prop(relation_name, model) {
			return 'table-prop-'+relation_name+'_'+model.id
		},
		get_table_price_type_prop(model) {
			return 'table-prop-price_type_'+model.id
		},
		get_table_address_prop(model) {
			return 'table-prop-address_'+model.id
		},
		get_table_paymen_discount_prop(model) {
			return 'table-prop-payment_method_discount_'+model.id
		},
		get_payment_discount(article, payment_discount) {
			let price = this.aplicar_monto_descuento(article.final_price, payment_discount.current_acount_payment_method.id)
			return this.article_simbolo_moneda(article, price)
		},
		get_price_type_price(article, price_type) {

			// Con «Vendo en dólares» prendido pero el artículo sin ninguna fila por moneda (cuenta recién
			// activada, sin sembrar), se cae al precio de la pivot, y nunca se lee price_type_monedas undefined.
			if (this.hasExtencion('ventas_en_dolares') && (article.price_type_monedas || []).length) {

				let price_type_monedas = article.price_type_monedas.filter(_price_type => {
					return _price_type.price_type_id == price_type.id
				})


				if (price_type_monedas.length > 0) {

					let pesos = price_type_monedas.find(p => p.moneda_id == 1)

					let price

					if (
						typeof pesos != 'undefined'
						&& typeof pesos.final_price != 'undefined'
						&& pesos.final_price != ''
						&& pesos.final_price !== null
						&& pesos.final_price != 0
					) {

						price = this.price(pesos.final_price)
					}


					let dolar = price_type_monedas.find(p => p.moneda_id == 2)

					if (
						typeof dolar != 'undefined'
						&& typeof dolar.final_price != 'undefined'
						&& dolar.final_price != ''
						&& dolar.final_price !== null
						&& dolar.final_price != 0
					) {

						price += ' | '+this.price(dolar.final_price)+' USD'
					}

					return price
				}

			} else {

				let article_price_type = article.price_types.find(_price_type => {
					return _price_type.id == price_type.id
				})

				if (typeof article_price_type != 'undefined') {

					return this.price(article_price_type.pivot.final_price)
				}
			}

		},
		get_address_stock(article, address) {

			let article_address = article.addresses.find(_address => {
				return _address.id == address.id
			})

			if (typeof article_address != 'undefined') {

				// Columna de texto del listado (su hermana de precios ya devuelve price()).
				return this.numero_es(article_address.pivot.amount)
			}

			if (article.article_variants.length) {

				console.log('sumando address de las variants')

				let stock_in_address = 0

				article.article_variants.forEach(variant => {

					variant.addresses.forEach(variant_address => {

						if (variant_address.id == address.id) {

							stock_in_address += Number(variant_address.pivot.amount)
						}
					})
				})

				return this.numero_es(stock_in_address)
			}
		},
	},
}
