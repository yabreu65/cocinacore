import http from 'node:http';

const host = '127.0.0.1';
const port = Number(process.env.E2E_PROVIDER_PORT ?? 4319);
const embedding = Array.from({ length: 1536 }, () => 1);
const requests = [];

function structuredTodayText() {
  return JSON.stringify({
    options: [
      { title: 'Tomato rice bowl', slot: 'lunch', ingredients: ['rice', 'tomato', 'olive oil'], prepMinutes: 25 },
      { title: 'Bean and corn tacos', slot: 'lunch', ingredients: ['beans', 'corn', 'tortillas'], prepMinutes: 30 },
      { title: 'Spinach pasta', slot: 'lunch', ingredients: ['pasta', 'spinach', 'garlic'], prepMinutes: 20 },
      { title: 'Peanut bowl', slot: 'lunch', ingredients: ['rice', 'peanut', 'carrot'], prepMinutes: 25 },
    ],
  });
}

function structuredMealPlanText() {
  return JSON.stringify({
    period: 'week',
    dayCount: 7,
    days: Array.from({ length: 7 }, (_, index) => ({
      dayIndex: index + 1,
      meals: [
        {
          mealType: 'breakfast',
          title: 'Avena conectada',
          description: null,
          prepMinutes: 20,
          ingredients: [{ name: 'avena', quantity: 1, unit: 'taza' }],
        },
        {
          mealType: 'lunch',
          title: 'Arroz conectado',
          description: 'Menú determinista',
          prepMinutes: 25,
          ingredients: [{ name: 'arroz', quantity: 1, unit: 'taza' }],
        },
        {
          mealType: 'dinner',
          title: 'Pollo conectado',
          description: null,
          prepMinutes: 30,
          ingredients: [{ name: 'pollo', quantity: 200, unit: 'g' }],
        },
      ],
    })),
  });
}

function structuredRecipeText(body) {
  const prompt = body.contents?.[0]?.parts?.[0]?.text ?? '';
  const servings = Number(/servings debe ser (\d+)/.exec(prompt)?.[1] ?? 4);
  if (prompt.startsWith('MENÚ DE EVENTO C05.')) {
    const recipe = (title, ingredients, steps) => ({ outcome: 'recipe', title, servings, ingredients: ingredients.map(([name,quantity,unit]) => ({name,quantity,unit,quantityNote:null})), steps });
    return JSON.stringify({ outcome: 'menu', dishes: [
      recipe('Tostadas de tomate', [['tomate','200','g'],['pan','8','unidades']], ['Tuesta el pan.', 'Corta el tomate y colócalo sobre el pan.']),
      recipe('Pollo con tomate al horno', [['pollo','1','kg'],['tomate','800','g']], ['Corta el tomate.', 'Hornea el pollo con el tomate hasta alcanzar 74 °C en el centro del pollo.']),
      recipe('Compota de manzana', [['manzana','1','kg']], ['Corta la manzana y cocina a fuego suave hasta ablandar.'])
    ]});
  }
  if (prompt.includes('COMIDA RÁPIDA:')) return JSON.stringify({
    outcome:'recipe',title:'Tostadas con tomate y huevo',servings,estimatedTotalMinutes:12,
    ingredients:[{name:'pan',quantity:'4',unit:'unidades',quantityNote:null},{name:'tomate',quantity:'200',unit:'g',quantityNote:null},{name:'huevo',quantity:'2',unit:'unidades',quantityNote:null}],
    steps:['Tuesta el pan.','Corta el tomate.','Cocina los huevos hasta que estén firmes y sirve con el pan y tomate.'],
  });
  if (prompt.includes('APROVECHAMIENTO OBLIGATORIO:') && prompt.includes('"name":"Pollo al horno"')) return JSON.stringify({
    outcome:'recipe',title:'Salteado de pollo aprovechado',servings,
    ingredients:[{name:'Pollo al horno',quantity:'1',unit:'porciones',quantityNote:null},{name:'tomate',quantity:'1',unit:'unidad',quantityNote:null}],
    steps:['Corta el tomate.','Calienta el pollo al horno con el tomate hasta alcanzar 74 °C en el centro.','Sirve caliente.'],
  });
  return JSON.stringify({
    outcome: 'recipe', title: 'Pollo conectado determinista', servings,
    ingredients: [
      { name: 'tomate', quantity: '2', unit: 'unidades', quantityNote: null },
      { name: 'arroz', quantity: '1', unit: 'taza', quantityNote: null },
      { name: 'pollo', quantity: '200', unit: 'g', quantityNote: null },
    ],
    steps: ['Cociná el {{2}} y reservá.', 'Dorá el {{3}} con el {{1}}.', 'Serví el {{3}} sobre el {{2}}.'],
  });
}

function structuredQuantityReviewText(prompt) {
  const marker = 'Pendientes: ';
  const markerIndex = prompt.indexOf(marker);
  if (markerIndex < 0 || prompt.indexOf(marker, markerIndex + marker.length) !== -1) {
    throw new Error('Invalid quantity review prompt');
  }
  const missing = JSON.parse(prompt.slice(markerIndex + marker.length));
  if (!Array.isArray(missing) || missing.length < 1 || missing.length > 630) {
    throw new Error('Invalid quantity review identities');
  }
  const seen = new Set();
  const items = missing.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        Object.keys(item).sort().join(',') !== 'dayIndex,ingredientIndex,mealType,name,quantity,unit' ||
        !Number.isInteger(item.dayIndex) || item.dayIndex < 1 || item.dayIndex > 7 ||
        !['breakfast', 'lunch', 'dinner'].includes(item.mealType) ||
        !Number.isInteger(item.ingredientIndex) || item.ingredientIndex < 0 || item.ingredientIndex > 29 ||
        typeof item.name !== 'string' || item.name.length < 1 || item.name.length > 120 ||
        !(item.quantity === null || (typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0)) ||
        !(item.unit === null || typeof item.unit === 'string')) {
      throw new Error('Invalid quantity review identity');
    }
    const key = `${item.dayIndex}:${item.mealType}:${item.ingredientIndex}`;
    if (seen.has(key)) throw new Error('Duplicate quantity review identity');
    seen.add(key);
    return { dayIndex: item.dayIndex, mealType: item.mealType, ingredientIndex: item.ingredientIndex, name: item.name, quantity: 100, unit: 'g' };
  });
  return JSON.stringify({ items });
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString('utf8');
  return body ? JSON.parse(body) : {};
}

function record(pathname, body) {
  requests.push({
    pathname,
    body,
    receivedAt: new Date().toISOString(),
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', `http://${host}:${port}`);

  if (request.method === 'GET' && url.pathname === '/__e2e/health') {
    return json(response, 200, { ok: true });
  }

  if (request.method === 'GET' && url.pathname === '/__e2e/requests') {
    return json(response, 200, {
      generationCallCount: requests.filter((entry) => entry.pathname.endsWith(':generateContent'))
        .length,
      requests,
    });
  }

  if (request.method === 'POST' && url.pathname === '/__e2e/reset') {
    requests.length = 0;
    return json(response, 200, { ok: true });
  }

  if (request.method !== 'POST') {
    return json(response, 404, { error: 'Not found' });
  }

  try {
    const body = await readJson(request);
    record(url.pathname, body);

    if (url.pathname.endsWith(':embedContent')) {
      return json(response, 200, { embedding: { values: embedding } });
    }

    if (url.pathname.endsWith(':batchEmbedContents')) {
      const count = Array.isArray(body.requests) ? body.requests.length : 0;
      return json(response, 200, {
        embeddings: Array.from({ length: count }, () => ({ values: embedding })),
      });
    }

    if (url.pathname.endsWith(':generateContent')) {
      const responseSchema = body.generationConfig?.responseSchema;
      const responseJsonSchema = body.generationConfig?.responseJsonSchema;
      const prompt = body.contents?.[0]?.parts?.[0]?.text;
      const text = typeof prompt === 'string' && prompt.startsWith('MENÚ DE EVENTO C05.') ? structuredRecipeText(body) : typeof prompt==='string' && prompt.startsWith('Eres un chef-editor. Propón UNA sustitución culinaria contextual')
        ? JSON.stringify({title:'Pasta con salsa de yogur',name:'Yogur natural',quantity:'150',unit:'g',reason:'Aporta cremosidad con un toque ácido. Incorpóralo fuera del fuego para evitar que se corte.',instructions:'Cocina la pasta. Retira del fuego y mezcla con Yogur natural. Sirve inmediatamente.'})
        : typeof prompt === 'string' && prompt.startsWith('Estima cantidades de ingredientes para revisión humana')
        ? structuredQuantityReviewText(prompt)
        : responseSchema?.properties?.options
        ? structuredTodayText()
        : responseJsonSchema?.properties?.ingredients && responseJsonSchema?.properties?.steps
          ? structuredRecipeText(body)
          : responseJsonSchema
            ? structuredMealPlanText()
            : structuredRecipeText(body);
      return json(response, 200, {
        candidates: [
          {
            content: {
              parts: [{ text }],
            },
          },
        ],
      });
    }

    return json(response, 404, { error: 'Unsupported Gemini fixture endpoint' });
  } catch (error) {
    return json(response, 400, {
      error: error instanceof Error ? error.message : 'Invalid request',
    });
  }
});

server.listen(port, host, () => {
  console.log(`E2E Gemini provider fixture listening on http://${host}:${port}`);
});
