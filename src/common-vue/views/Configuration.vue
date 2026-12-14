<template>
	<div>
		<template v-if="is_admin">
			<nav-component></nav-component>

			<!--
				La configuración general NO vive en esta pantalla: se abre sólo con el botón «General»
				de la barra (modal de common-vue/components/nav/UserConfig.vue, que sí tiene Guardar).
			-->
			<custom></custom>	
			<password></password>	
		</template>
	</div>
</template>
<script>
/* Únicas vistas que tienen pantalla propia en /configuracion; cualquier otra manda al inicio. */
const VISTAS_CON_PANTALLA = ['contraseña', 'avanzado']

export default {
	components: {
		NavComponent: () => import('@/common-vue/components/configuration/Nav'),
		Custom: () => import('@/common-vue/components/configuration/custom/Index'),
		Password: () => import('@/common-vue/components/configuration/password/Index'),
	},
	data() {
		return {
			/* Evita disparar redirect() dos veces (created + watch) y el push cancelado que eso genera */
			redirigido: false,
		}
	},
	created() {
		this.verificarAcceso()
	},
	watch: {
		/*
			Solo el dueño o un empleado con acceso de administrador entra a la configuracion.
			Si el usuario carga despues de montar la vista (auth/me todavia no resolvio),
			estos watch vuelven a evaluar el acceso apenas llega.
		*/
		user() {
			this.verificarAcceso()
		},
		is_admin() {
			this.verificarAcceso()
		},
		/* Cambiar de vista sin salir de /configuracion reutiliza este componente: se vuelve a evaluar. */
		view() {
			this.redirigido = false
			this.verificarAcceso()
		},
	},
	methods: {
		/**
		 * Manda a la pantalla de inicio a quien no puede estar acá: el que no es dueño ni admin, y
		 * cualquiera que entre a /configuracion sin una vista con pantalla propia (en particular
		 * /configuracion/general, que no se tiene que ver). Reemplaza la entrada del historial para que
		 * «Atrás» no vuelva a caer en la redirección.
		 *
		 * @returns {void}
		 */
		verificarAcceso() {
			/* Sin usuario cargado todavia no se puede decidir: se espera al watch */
			if (!this.authenticated || !this.user) {
				return
			}
			if (this.redirigido) {
				return
			}
			if (!this.is_admin) {
				this.redirigido = true
				this.redirect()
				return
			}
			if (VISTAS_CON_PANTALLA.indexOf(this.view) === -1) {
				this.redirigido = true
				this.redirect(true)
			}
		},
	},
}
</script>