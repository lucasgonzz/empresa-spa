<template>
	<!--
		El estado de una sección de uso mientras NO hay detalle para mostrar (misión
		config-asistente-consumo-plan): cargando, un error con «Reintentar», o el API viejo sin la ruta.
		Es sólo texto: sin toast ni loader global, el modal tiene su propio criterio (igual que la conexión MCP).
	-->
	<div class="config-uso__estado" :data-testid="'config-asistente-uso-' + estado">
		<p v-if="estado === 'no_disponible'">Tu sistema todavía no tiene esta función.</p>
		<p v-else-if="estado === 'error'">
			{{ mensaje || 'No pudimos cargar el uso de tu plan.' }}
			<button type="button" class="config-uso__link" @click="$emit('reintentar')">Reintentar</button>
		</p>
		<p v-else>Cargando el uso…</p>
	</div>
</template>
<script>
export default {
	props: {
		// 'cargando' | 'error' | 'no_disponible'.
		estado: { type: String, default: 'cargando' },
		// Texto del error (el mensaje del API si lo mandó).
		mensaje: { type: String, default: null },
	},
}
</script>
