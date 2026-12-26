<template>
	<div>
        <update-features></update-features>
		
		<robotito-soporte
		:key="usuario_robotito || (local_welcome_id ? 'bienvenida-' + local_welcome_id : 'sin-sesion')"
		:usuario_id="usuario_robotito"
		:local_welcome_id="local_welcome_id">
			<template #default="tour">
				<nav-vertical>
					<template #nav_top>
						<acceso-recap></acceso-recap>
						<acceso-agentes></acceso-agentes>
					</template>
					<template #nav_tour>
						<aviso-robotito
						v-if="tour.pendiente"
						:key="tour.pendiente.uuid"
						:guia="tour.pendiente"
						:ocupado="tour.ocupado"
						@visible="tour.visible(tour.pendiente.uuid)"
						@iniciar="tour.iniciar(tour.pendiente)"
						@descartar="tour.descartar(tour.pendiente)"></aviso-robotito>
					</template>
					<template #nav_top_mobile>
						<acceso-recap movil></acceso-recap>
						<aviso-robotito
						v-if="tour.pendiente"
						:key="tour.pendiente.uuid"
						:guia="tour.pendiente"
						:ocupado="tour.ocupado"
						movil
						@visible="tour.visible(tour.pendiente.uuid)"
						@iniciar="tour.iniciar(tour.pendiente)"
						@descartar="tour.descartar(tour.pendiente)"></aviso-robotito>
						<acceso-agentes movil></acceso-agentes>
					</template>
					<template #nav_bottom>
						<welcome-video v-if="welcome_available"></welcome-video>
					</template>
				</nav-vertical>
			</template>
		</robotito-soporte>
		
		<tasks></tasks>	

	</div>
</template>
<script>
import { recorrido_del_dueno, show_welcome_video, contracted_welcome } from '@/components/prueba/primer-recorrido'
import RobotitoSoporte from '@/components/robotito-soporte/Anfitrion'

export default {
	components: {
		RobotitoSoporte,
		WelcomeVideo: () => import('@/components/prueba/WelcomeVideo'),
		AvisoRobotito: () => import('@/components/robotito-soporte/Aviso'),
		AccesoRecap: () => import('@/components/recap/AccesoRecap'),
		AccesoAgentes: () => import('@/components/asistente-ia/Acceso'),
		NavComponent: () => import('@/common-vue/components/nav/Index'),
		NavVertical: () => import('@/common-vue/components/nav-vertical/Index'),
		BtnVersionEstable: () => import('@/components/nav/BtnVersionEstable'),
		TasksButton: () => import('@/components/nav/tasks/TasksButton'),
		Tasks: () => import('@/components/nav/tasks/modal/Index'),
		AlertInfos: () => import('@/components/nav/alert-infos/Index'),
		UpdateFeatures: () => import('@/components/common/UpdateFeatures'),
	},
	computed: {
		/** La misma ranura aparece arriba del nombre en el menú de escritorio y en el móvil. */
		welcome_available() {
			const auth = this.$store.state.auth
			return auth.authenticated && !auth.version_bloqueada && !auth.sesion_sin_conexion && show_welcome_video(recorrido_del_dueno(auth.user))
		},
		/** La bienvenida local sigue montada durante los cinco pasos, aun después de guardar el primero. */
		local_welcome_id() {
			const auth = this.$store.state.auth
			const user = auth.user
			return auth.authenticated && !auth.version_bloqueada && !auth.sesion_sin_conexion
				&& contracted_welcome(user) && user.robotito_soporte_habilitado === false && recorrido_del_dueno(user)
				? user.id : null
		},
		usuario_robotito() {
			const auth = this.$store.state.auth
			const usuario = auth.user
			return auth.authenticated && usuario && !auth.version_bloqueada && !auth.sesion_sin_conexion
				&& !usuario.es_sesion_soporte
				&& (usuario.robotito_soporte_habilitado === true
					|| (usuario.robotito_soporte_habilitado === undefined && !usuario.es_sesion_demo && !this.$store.state.demo.es_demo))
				? usuario.id : null
		},
	},
	methods: {
		versionAnterior() {
			window.open('https://empresa.comerciocity.com')
		}
	}
}
</script>
