<template>
	<div class="price-type-card__margen-proveedor">
		<b-form-checkbox
		switch
		:checked="activo"
		:disabled="margen === null && !activo"
		@change="$emit('change', $event)">
			Usar margen de ganancia del proveedor
		</b-form-checkbox>
		<div v-if="margen === null" class="price-type-card__interruptor-ayuda">
			{{ activo ? 'Se usa el margen de la lista hasta que el proveedor tenga un margen cargado.' : 'El proveedor tiene que tener un margen cargado.' }}
		</div>
		<div v-else-if="conserva_margen_propio" class="price-type-card__interruptor-ayuda">
			El cálculo actual también aplica el margen propio del artículo. Apagá y volvé a encender para usar sólo el del proveedor.
		</div>
	</div>
</template>

<script>
export default {
	props: {
		activo: Boolean,
		margen: Number,
		conserva_margen_propio: Boolean,
	},
}
</script>
