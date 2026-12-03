<template>
	<div class="price-type-card__interruptor">
		<b-form-checkbox
		switch
		:checked="manual"
		:disabled="disabled"
		@change="$emit('change', $event)">
			Setear precio final
		</b-form-checkbox>
		<div class="price-type-card__interruptor-ayuda">
			{{ ayuda || (manual ? 'Cargá el precio a mano.' : 'El sistema calcula el precio a partir del margen.') }}
		</div>
	</div>
</template>

<script>
export default {
	props: {
		manual: Boolean,
		disabled: Boolean,
		ayuda: String,
	},
}
</script>
