export type Choice = { id: string; label: string; help: string };
const choice = (id: string, label: string, help: string): Choice => ({ id, label, help });

export const diets = [
  choice('unspecified', 'Sin alimentación específica', 'No seguir un patrón particular. Las alergias y restricciones se respetan igualmente.'),
  choice('omnivore', 'Omnívora', 'Incluye alimentos de origen animal y vegetal.'),
  choice('flexitarian', 'Flexitariana', 'Principalmente vegetal, con carne o pescado ocasional.'),
  choice('vegetarian', 'Vegetariana', 'Excluye carnes y pescados; puede incluir huevos y lácteos.'),
  choice('vegan', 'Vegana', 'Excluye los alimentos de origen animal.'),
  choice('pescatarian', 'Pescetariana', 'Incluye pescado y mariscos, pero no otras carnes.'),
  choice('mediterranean', 'Mediterránea', 'Prioriza vegetales, legumbres, pescado y aceite de oliva.'),
  choice('keto', 'Cetogénica (Keto)', 'Muy baja en carbohidratos y alta en grasas.'),
  choice('low_carb', 'Baja en carbohidratos', 'Reduce los alimentos ricos en carbohidratos.'),
  choice('paleo', 'Paleolítica', 'Prioriza alimentos poco procesados y suele excluir cereales y legumbres.'),
  choice('dash', 'DASH', 'Patrón alimentario orientado al control de la presión arterial.'),
  choice('other', 'Otra', 'Describe el patrón de alimentación que seguís.'),
];
export const restrictions = [
  choice('gluten', 'Sin gluten (Sin TACC)', 'Evitar gluten y considerar la contaminación cruzada.'),
  choice('lactose', 'Sin lactosa', 'Evitar lactosa. No equivale a alergia a las proteínas de la leche.'),
  choice('sodium', 'Bajo en sodio', 'Priorizar ingredientes y preparaciones con menos sodio.'),
  choice('added_sugar', 'Sin azúcares añadidos', 'Evitar azúcar, miel y jarabes añadidos a las preparaciones.'),
  choice('pork', 'Sin cerdo', 'Excluir carne de cerdo y sus derivados.'),
  choice('alcohol', 'Sin alcohol', 'Excluir bebidas alcohólicas como ingredientes, incluso durante la cocción.'),
  choice('caffeine', 'Sin cafeína', 'Evitar ingredientes y bebidas que contienen cafeína.'),
];
export const allergenHelp: Record<string,string> = {
  peanut:'Maní, mantequilla de maní y alimentos que lo contienen. No es lo mismo que los frutos secos de árbol.',
  tree_nuts:'Nueces, almendras, avellanas, pistachos, anacardos y otros frutos secos de árbol.',
  milk:'Leche y alimentos que contienen proteínas lácteas; no equivale a intolerancia a la lactosa.',
  egg:'Clara, yema y preparaciones que contienen huevo.',
  fish:'Pescados como atún, merluza y salmón.',
  crustaceans:'Camarones, langostinos, cangrejos y langostas.',
  molluscs:'Mejillones, ostras, calamares y pulpos.',
  wheat:'Trigo y productos que contienen sus proteínas.',
  soy:'Soja y alimentos que contienen sus proteínas.',
  sesame:'Sésamo, ajonjolí y tahini.',
  mustard:'Semillas, polvo, salsas y otros productos de mostaza.',
  celery:'Apio, sus semillas y raíz.',
};
export const equipmentGroups = [
  { title:'Cocción', items:[
    choice('stovetop','Cocina / hornallas','Cocinar en ollas y sartenes.'),
    choice('oven','Horno','Horneados, asados y gratinados.'),
    choice('microwave','Microondas','Calentar, descongelar y cocinar.'),
    choice('air_fryer','Freidora de aire','Cocinar con circulación de aire caliente.'),
    choice('grill','Parrilla','Cocción directa a la parrilla.'),
    choice('steamer','Vaporera','Cocinar mediante vapor.'),
  ]},
  { title:'Preparación', items:[
    choice('blender','Licuadora','Batidos, cremas y salsas.'),
    choice('mixer','Batidora','Batir, montar y mezclar.'),
    choice('food_processor','Procesadora','Triturar, picar y mezclar.'),
    choice('immersion_blender','Batidora de mano / minipimer','Triturar directamente dentro de un recipiente.'),
    choice('dough_mixer','Amasadora','Preparar masas.'),
  ]},
  { title:'Especializados', items:[
    choice('pressure_cooker','Olla a presión','Cocción rápida bajo presión.'),
    choice('slow_cooker','Olla de cocción lenta','Cocción prolongada a baja temperatura.'),
    choice('rice_cooker','Arrocera','Cocción automatizada del arroz.'),
    choice('multicooker','Robot de cocina','Equipo multifunción para preparar y cocinar.'),
    choice('sous_vide','Sous vide','Cocción a temperatura controlada en agua.'),
  ]},
];
export const cuisineGroups = [
  { title:'América Latina', items:[
    choice('argentina','Argentina','Parrilla, empanadas, pastas y cocina regional.'),
    choice('venezuela','Venezolana','Arepas, pabellón, hallacas y guisos.'),
    choice('colombia','Colombiana','Arepas, sopas, arroces y preparaciones regionales.'),
    choice('peru','Peruana','Ceviches, ajíes, papas y fusiones culinarias.'),
    choice('mexico','Mexicana','Maíz, frijoles, chiles y salsas.'),
    choice('brazil','Brasileña','Feijoadas, arroces, mandioca y platos regionales.'),
    choice('caribbean','Caribeña','Plátano, yuca, arroz, pescados y sabores tropicales.'),
    choice('chile','Chilena','Pescados, mariscos, empanadas y cocina regional.'),
  ]},
  { title:'Europa', items:[
    choice('spain','Española','Tapas, arroces, guisos y aceite de oliva.'),
    choice('italy','Italiana','Pastas, risottos, pizzas y cocina regional.'),
    choice('france','Francesa','Salsas, guisos, panadería y técnicas clásicas.'),
    choice('greece','Griega','Vegetales, aceite de oliva, legumbres y pescados.'),
    choice('portugal','Portuguesa','Pescados, bacalao, guisos y dulces.'),
    choice('germany','Alemana','Panes, papas, carnes y preparaciones regionales.'),
    choice('mediterranean','Mediterránea','Tradiciones culinarias de la región mediterránea.'),
  ]},
  { title:'Asia y Oriente Medio', items:[
    choice('china','China','Arroces, fideos, salteados y tradiciones regionales.'),
    choice('japan','Japonesa','Arroz, caldos, pescados y preparaciones regionales.'),
    choice('korea','Coreana','Arroz, fermentados, sopas y platos condimentados.'),
    choice('thailand','Tailandesa','Hierbas aromáticas, arroz y equilibrio de sabores.'),
    choice('india','India','Especias, legumbres, panes y arroces.'),
    choice('vietnam','Vietnamita','Hierbas frescas, fideos, arroz y caldos.'),
    choice('arab','Árabe','Legumbres, especias, panes y preparaciones de la región.'),
    choice('turkey','Turca','Mezze, guisos, panes y preparaciones regionales.'),
  ]},
  { title:'Otras cocinas', items:[
    choice('africa','Africana','Diversas tradiciones regionales del continente.'),
    choice('us','Estadounidense','Cocina regional, parrilla, sándwiches y horneados.'),
    choice('international','Internacional','Variedad de cocinas de distintas regiones.'),
    choice('author','Cocina de autor','Preparaciones creativas y combinaciones originales.'),
  ]},
];
export const goals = [
  choice('save_money','Ahorrar dinero','Priorizar preparaciones económicas y productos disponibles.'),
  choice('save_time','Cocinar más rápido','Priorizar preparaciones simples y de menor duración.'),
  choice('pantry','Aprovechar mi despensa','Usar primero ingredientes que ya tenés.'),
  choice('waste','Reducir desperdicios','Aprovechar sobrantes y productos próximos a vencer.'),
  choice('balanced','Comer más equilibrado','Buscar variedad de grupos alimentarios, sin prescribir tratamientos.'),
  choice('variety','Variar mis comidas','Proponer preparaciones distintas a las habituales.'),
  choice('learn','Aprender a cocinar','Explicar técnicas y pasos con claridad.'),
  choice('organize','Organizar mis comidas','Facilitar la planificación de menús y compras.'),
  choice('discover','Descubrir nuevas recetas','Explorar ingredientes y preparaciones nuevas.'),
  choice('family','Cocinar para mi familia','Priorizar porciones y preparaciones compartidas.'),
];
export const levels = [
  choice('unspecified','Sin preferencia','CocinaCore adaptará las explicaciones a cada receta.'),
  choice('Principiante','Principiante','Prefiero recetas sencillas con pasos bien explicados.'),
  choice('Intermedio','Intermedio','Manejo técnicas básicas y puedo seguir recetas más elaboradas.'),
  choice('Chef','Avanzado','Tengo experiencia y puedo seguir técnicas complejas; no implica un título profesional.'),
];
export const ingredients = ['Aceite de oliva','Aceitunas','Aguacate','Ajo','Arroz','Atún','Avena','Berenjena','Brócoli','Calabaza','Carne de cerdo','Carne de res','Cebolla','Cilantro','Espinaca','Fideos','Frijoles','Garbanzos','Harina','Huevo','Leche','Lentejas','Manzana','Merluza','Morrón','Papa','Pasta','Pescado','Pollo','Queso','Salmón','Tomate','Yogur','Zanahoria'];
