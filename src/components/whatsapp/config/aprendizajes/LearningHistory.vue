<template>
	<section class="learning-block">
		<h3>
			Historial
		</h3>
		<p
		v-if="!events.length"
		class="learning-block__empty">
			Todavía no pasó nada.
		</p>
		<ul class="learning-history">
			<li
			v-for="event in events"
			:key="event.id">
				<strong>{{ quien(event) }}</strong>
				{{ accion(event) }}
				<em v-if="event.rule">«{{ event.rule.text }}»</em>
				<small class="text-muted d-block">
					{{ cuando(event) }}
				</small>
			</li>
		</ul>
	</section>
</template>
<script>
import moment from 'moment'

// Cómo se lee cada acción del historial.
const ACCIONES = {
	propuesta: 'propuso la regla',
	agrupada: 'sumó otra corrección a la regla',
	aceptada: 'aceptó la regla',
	editada: 'editó la regla',
	rechazada: 'rechazó la regla',
	desactivada: 'desactivó la regla',
	reactivada: 'reactivó la regla',
}

/**
 * Historial de las reglas del agente: quién hizo qué y cuándo, lo más reciente primero.
 */
export default {
	props: {
		// Eventos: { id, action, actor: { name }, rule: { text }, created_at }.
		events: {
			type: Array,
			default: () => [],
		},
	},
	methods: {
		/**
		 * Quién hizo la acción.
		 *
		 * @param {Object} event Evento del historial.
		 * @returns {string}
		 */
		quien(event) {
			return event.actor && event.actor.name ? event.actor.name : 'El sistema'
		},
		/**
		 * La acción en castellano.
		 *
		 * @param {Object} event Evento del historial.
		 * @returns {string}
		 */
		accion(event) {
			return ACCIONES[event.action] || event.action
		},
		/**
		 * Fecha y hora en formato corto.
		 *
		 * @param {Object} event Evento del historial.
		 * @returns {string}
		 */
		cuando(event) {
			return event.created_at ? moment(event.created_at).format('DD/MM/YYYY HH:mm') : ''
		},
	},
}
</script>
