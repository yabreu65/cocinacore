# CC02 — Medidas inteligentes y porciones

Base local `42ff226`, con CC01 aprobado.

Objetivo: conservar la proporción correcta cuando una receta importada trae la unidad pegada a la cantidad. Mostrar ayuda de medición solo cuando se conocen las porciones.

Alcance: lectura de gramos y volumen explícitos, escala de recetas y presentación de ayuda. Sin cambios en datos guardados, perfiles de medida o infraestructura.

Aceptación: 30ml para 2 porciones pasa a 60 ml para 4 y muestra 4 cucharadas de 15 ml. 250g pasa a 500 g. Las unidades incompatibles y cantidades ambiguas conservan su estado original. Con porciones inválidas no se ofrece una estimación para la cantidad seleccionada.
