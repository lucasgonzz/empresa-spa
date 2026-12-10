<template>
    <div>
        <vue-editor
            ref="editor"
            v-model="local_value"
            @text-change="on_text_change"
            :editor-toolbar="custom_toolbar"
            :editor-options="editor_options"
        />
    </div>
</template>

<script>
import { VueEditor } from "vue2-editor"

export default {
    name: "TextEditor",
    components: { VueEditor },
    props: {
        value: {
            type: String,
            default: ""
        },
        toolbar_options: {
            type: Array,
            default: () => null
        },
        /**
         * Aditivo y opcional. En false (default) se comporta como siempre: cualquier cambio del contenido
         * emite `input`. En true sólo emite `input` cuando la persona cambió el texto (teclado, pegado,
         * barra de herramientas): el contenido que llega por `value` y la normalización de Quill al
         * cargarlo no emiten, así el modelo no se toca por abrir el editor.
         */
        solo_cambio_de_usuario: {
            type: Boolean,
            default: false
        }
    },
    data() {
        return {
            local_value: this.value,
            default_toolbar: [
                ["bold", "italic", "underline"],
                [{ 'header': [1, 2, 3, false] }],
                [{ 'align': [] }],
                [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                [{ 'size': ['small', false, 'large', 'huge'] }],
                [{ 'color': [] }, { 'background': [] }],
                ['link', 'image'],
                ['clean']
            ],
            editor_options: {
                placeholder: "Escribí tu contenido..."
            }
        }
    },
    computed: {
        custom_toolbar() {
            return this.toolbar_options || this.default_toolbar
        }
    },
    methods: {
        on_text_change(delta, old_delta, source) {
            if (!this.solo_cambio_de_usuario) {
                return
            }
            const quill = this.$refs.editor && this.$refs.editor.quill
            // source 'user' solo no alcanza: Quill también lo usa al reescribir el HTML recién cargado.
            // Un cambio real de la persona ocurre con el foco en el editor.
            if (source !== "user" || !quill || !quill.hasFocus()) {
                return
            }
            const html = quill.root.innerHTML
            this.$emit("input", html === "<p><br></p>" ? "" : html)
        }
    },
    watch: {
        value(val) {
            this.local_value = val
        },
        local_value(val) {
            if (!this.solo_cambio_de_usuario) {
                this.$emit("input", val)
            }
        }
    }
}
</script>

<style scoped>
/* Podés ajustar el alto del editor si querés */
.ql-editor {
    min-height: 200px;
}
</style>
