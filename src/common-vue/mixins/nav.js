import moment from 'moment'
import routes from '@/router/routes'
export default {
	computed: {
        show_nav() {
            return this.authenticated && this.route_name != 'login' && this.route_name != 'passwordReset'
        },
        selected_route() {
        	let selected_route = null

        	routes.forEach(route => {
        		
        		if (this.getRouteName(route) == this.route_name){
        			selected_route = route 
        		} else if (route.childrens) {

        			let finded_child = route.childrens.find(child => {
        				return this.getRouteName(child) == this.route_name
        			})

        			if (typeof finded_child != 'undefined') {
	        			selected_route = finded_child 
        			} 
        		}
        	})

        	return selected_route
        }
	},
	methods: {
        setConfig(config_model_name) {
            this.setModel(this.$store.state[config_model_name].models[0], config_model_name)
            this.$bvModal.show(config_model_name)
        },
		showRoute(route) {
			// console.log('--------------')
			let show = true 
			if (route.not_show) {
				return false
			}
			if (route.check_is_owner) {
				// console.log('check_is_owner para la ruta '+this.getRouteName(route))
				show = this.is_owner || this.user.admin_access
			}
			if (show && route.can) {

				show = this.tiene_permiso_para_la_ruta(route)

				if (route.childrens) {
					let children_has_permision = false

					/*
						Misión permisos-navegacion-empleados (decisión de Lucas, 9/10/2026): un hijo
						cuenta para mostrar al padre solo si el HIJO MISMO se mostraría en el menú,
						o sea si pasa este mismo showRoute() (not_show, check_is_owner, can y las
						extensiones). Antes se contaba con tiene_permiso_para_la_ruta(), que mira solo
						`can`: un hijo sin `can` contaba siempre como permitido aunque fuera solo
						para el dueño (ABM → Empleados / Papelera) o tuviera la extensión apagada.
						Con eso un empleado SIN ningún permiso veía en el menú los padres Ventas y
						ABM, y al tocarlos no podía entrar a nada.

						Un padre con `can` que el usuario no tiene se sigue mostrando, con razón,
						cuando algún hijo sí se puede abrir: Ventas para un empleado con
						`devolucion.store` y sin `sale.index`, Tesorería para uno con `expense.index`
						y sin `caja.index`.

						Los hijos no tienen `childrens` propios, así que la llamada no baja más de un
						nivel. tiene_permiso_para_la_ruta() queda como está: la sigue usando
						NavVertical.vue (callSetRoute) para decidir adónde lleva el clic en el padre.
					*/
					route.childrens.forEach(children => {

						if (!children_has_permision) {
							children_has_permision = this.showRoute(children)
						}
					})

					if (!show) {
						show = children_has_permision
					}
				}

			}
			if (show && route.if_has_extencion) {
				if (typeof route.if_has_extencion == 'string') {
					// console.log('hasExtencion para la ruta '+this.getRouteName(route))
					show = this.hasExtencion(route.if_has_extencion)
				} else {
					// console.log('if_has_extencion array en '+this.getRouteName(route))
					route.if_has_extencion.forEach(extencion => {
						if (!this.hasExtencion(extencion)) {
							show = false
						}
					})
				}
			}
			/*
				Bloque ADITIVO (misión "sugerencias de compra", 15/8/2026): OR entre
				extensiones, para padres con hijos gateados por extensiones distintas
				(if_has_extencion de arriba es un AND duro y no sirve para ese caso).
				Hoy ninguna ruta usa if_has_alguna_extencion todavía, así que esto no
				cambia el comportamiento de ninguna ruta existente (PLAN §0-bis R8).
			*/
			if (show && route.if_has_alguna_extencion) {
				if (Array.isArray(route.if_has_alguna_extencion)) {
					let alguna_extencion = false
					route.if_has_alguna_extencion.forEach(extencion => {
						if (this.hasExtencion(extencion)) {
							alguna_extencion = true
						}
					})
					show = alguna_extencion
				} else {
					// Guarda de tipo (arreglo de bloqueante de merge, 15/8/2026): if_has_alguna_extencion
					// es un array de slugs a propósito (OR entre extensiones). Sin este guard, una ruta
					// mal armada (un string suelto, un objeto, lo que sea) revienta el forEach con un
					// TypeError -- y como nav.js es un mixin COMPARTIDO entre proyectos, ese error no
					// queda aislado en una ruta: tira abajo el menú entero para todos los usuarios. Se
					// prefiere no mostrar esta ruta puntual antes que romper el resto del menú.
					show = false
				}
			}
			return show
		},
		tiene_permiso_para_la_ruta(route) {

			let has_permission = true 

			if (route.can) {
				if (typeof route.can == 'object') {
					has_permission = false 
					route.can.forEach(_can => {
						if (!has_permission) {
							has_permission = this.can(_can)
						}
					})
				} else {
					// console.log('can para la ruta '+this.getRouteName(route))
					has_permission = this.can(route.can)
				}
			}

			return has_permission
		},
		routeText(route) {
			if (route.text) {
				return route.text 
			}
			return this.plural(route.model_name)
		},
		setRoute(route) {
			if (route.function) {
				this[route.function]()
			} else if (route.model_name) {

				let models = this.$store.state[route.model_name].models 

				if (!models.length && (!this.is_mobile || this.downloadOnMobile(route.model_name)) && (route.model_name != 'article' || this.download_articles)) {
					this.$store.dispatch(route.model_name+'/getModels')
					// console.log('No tiene models, llamando getModels')
				} 

				if (
					route.model_name != 'article'
					&& (
						route.call_models_always 
						|| this.route_name == route.model_name
					)
				) {
					this.$store.dispatch(route.model_name+'/getModels')
					if (this.$store.state[route.model_name].from_dates) {
						this.$store.commit(route.model_name+'/setFromDate', moment().format('YYYY-MM-DD'))
						this.$store.commit(route.model_name+'/setUntilDate', '')
					}
					// console.log('Ya estaba en la ruta, llamando getModels')
				} 
				if (this.route_name != route.model_name) {
					// console.log('No estaba en la ruta, redirigiendo')
					this.toRoute(route)
				} 
			} else {
				// console.log('Solo redirigiendo')
				this.toRoute(route)
			}
		},
		toRoute(route) {
			// console.log(route)
			let route_name = this.getRouteName(route)
			if (route_name == this.route_name && !this.debeIrAParamsDeLaRuta(route)) {
				return
			}
			if (route.params) {
				this.$router.push({name: route_name, params: route.params})
			} else {
				// console.log('llamando a '+route_name)
				this.$router.push({name: route_name})
			}
		},
		/**
		 * True si el usuario ya esta en la ruta de este item del menu pero en OTRA vista, y el item
		 * pide volver a la suya (route.volver_a_params). Sin esto toRoute() corta por tener el mismo
		 * name y, en Tienda Online, hacer clic en el padre estando en Clientes/Cupones no llevaba a
		 * Pedidos: todas las vistas comparten el name 'online' y solo cambia params.view.
		 *
		 * Es opt-in a proposito: este mixin lo comparten todos los modulos y los que tienen su propia
		 * navegacion interna (Alertas, Ventas, Reportes) no deben saltar de vista al tocar el item.
		 *
		 * @param {Object} route Item del menu (router/routes.js).
		 * @returns {Boolean}
		 */
		debeIrAParamsDeLaRuta(route) {
			if (!route.volver_a_params || !route.params) {
				return false
			}
			let params_actuales = this.$route.params
			return Object.keys(route.params).some(key => {
				return params_actuales[key] != route.params[key]
			})
		},
		isActiveRoute(route) {
			if (this.route_name == this.getRouteName(route)) {
				return 'active-item'
			}  
			return ''
		},
		getRouteName(route) {
			if (route.model_name && typeof route.name == 'undefined') {
				return route.model_name
			} 
			return route.name
		},
		logout() {
			this.$store.dispatch('auth/logout')
			.then(() => {
				window.location.reload()
				location.reload()
				// require('@/mixins/call_methods').default.forEach(model_name => {
				// 	this.$store.commit(model_name+'/setModels', [])
				// }) 
			})
		},
		toLogin() {
			this.$router.push({name: 'Login'})
		},
		/**
		 * Abre la configuración general: el mismo modal que el botón «General» de la barra
		 * (common-vue/components/nav/UserConfig.vue). No hay pantalla propia para esto.
		 *
		 * @returns {void}
		 */
		toConfiguration() {
			this.$bvModal.show('user')
		}
	}
}