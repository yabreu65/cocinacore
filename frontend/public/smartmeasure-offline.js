/* Public calculator. No account data is read or stored here. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const { catalog, convert, filled, presentation } = globalThis.CCSmartMeasure;
  const { smartMeasureCatalog, getSmartMeasureFood } = catalog;
  const {
    availableUnits,
    formatMeasureNumber,
    kitchenProfiles,
    portionLabel,
    referenceMeasure,
    searchFoods,
    unitLabel,
  } = presentation;
  const option = (value, label) => new Option(label, value);
  const options = (el, entries, placeholder) => {
    el.replaceChildren(
      ...(placeholder ? [option('', placeholder)] : []),
      ...entries.map(([value, label]) => option(value, label))
    );
  };
  let food;
  let portion;
  let foods = [];
  function search() {
    foods = searchFoods(smartMeasureCatalog.foods, $('query').value);
    options(
      $('food'),
      foods.slice(0, 40).map((f) => [f.fdcId, f.nameEs]),
      foods.length ? 'Elegí un alimento' : 'Sin coincidencias'
    );
    selectFood();
    if (foods.length > 40) $('source').textContent = 'Escribí más para acotar los resultados.';
  }
  function selectFood() {
    food = getSmartMeasureFood($('food').value);
    options(
      $('portion'),
      (food?.portions || []).map((p) => [p.id, portionLabel(p)]),
      'Elegí una porción'
    );
    $('portion').disabled = !food;
    selectPortion();
  }
  function selectPortion() {
    portion = food?.portions.find((p) => p.id === $('portion').value);
    options(
      $('unit'),
      portion ? availableUnits(portion).map((u) => [u, unitLabel(u)]) : [],
      portion ? null : 'Elegí una referencia'
    );
    $('unit').disabled = !portion;
    render();
  }
  function render() {
    const result = $('result'),
      source = $('source');
    result.textContent = 'Elegí una referencia para calcular.';
    source.textContent = '';
    const forward = $('direction').value === 'forward';
    const amount = $('amount').value;
    if ($('mode').value === 'filled') {
      const id = $('spoon-food').value,
        spoon = $('spoon').value,
        fill = $('fill').value;
      const published = filled.publishedSpoonGrams(id, spoon, fill);
      const personal = $('personal').checked || published === null;
      $('other-label').hidden = id !== 'other';
      $('personal-label').hidden = !id || published === null;
      $('grams-label').hidden = !id || !personal;
      const name =
        id === 'other'
          ? $('other').value.trim()
          : filled.publishedSpoonFoods.find((f) => f.id === id)?.label;
      if (!name || (personal && !$('grams').value.trim())) return;
      const r = filled.convertFilledSpoon({
        amount,
        spoon,
        fill,
        direction: forward ? 'spoons-to-grams' : 'grams-to-spoons',
        reference: personal
          ? { kind: 'personal', gramsPerSpoon: $('grams').value }
          : { kind: 'published', foodId: id },
      });
      if (r.status !== 'ok') {
        result.textContent = 'No hay una referencia válida para esta combinación.';
        return;
      }
      result.textContent =
        '≈ ' +
        formatMeasureNumber(r.value) +
        ' ' +
        (forward ? 'g' : unitLabel(spoon, r.value === 1));
      source.textContent =
        name +
        ' · ' +
        r.gramsPerSpoon +
        ' g por cuchara · ' +
        (personal ? 'Referencia personal temporal' : filled.publishedSpoonSource(id)?.name || '');
      return;
    }
    if (!food || !portion) return;
    const unit = $('unit').value,
      measure = referenceMeasure(portion, unit);
    const r = convert.convertSmartMeasure({
      amount,
      profile: $('profile').value,
      from: forward ? measure : { unit: 'g' },
      to: forward ? { unit: 'g' } : measure,
      reference: { foodId: food.fdcId, portionId: portion.id },
    });
    if (r.status !== 'ok') {
      result.textContent = 'Revisá la cantidad o la referencia.';
      return;
    }
    result.textContent =
      '≈ ' +
      formatMeasureNumber(r.value) +
      ' ' +
      (forward ? 'g' : unitLabel(r.unit, r.value === 1));
    source.textContent =
      food.nameEs +
      ' · ' +
      portionLabel(portion) +
      ' · ' +
      r.reference.source +
      ' ' +
      r.reference.release;
  }
  function resetSpoon() {
    $('personal').checked = false;
    $('grams').value = '';
    render();
  }
  function connection() {
    $('connection').textContent = navigator.onLine ? 'Con conexión' : 'Sin conexión';
    $('prepare').disabled = !navigator.onLine;
  }
  function messageWorker(worker, type) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(new Error('Sin respuesta'));
      }, 30000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(event.data);
      };
      worker.postMessage({ type }, [channel.port2]);
    });
  }
  $('prepare').addEventListener('click', async () => {
    const notice = $('notice');
    if (!isSecureContext || !('serviceWorker' in navigator)) {
      notice.textContent = 'Se requiere HTTPS o localhost y un navegador compatible.';
      return;
    }
    $('prepare').disabled = true;
    notice.textContent = 'Preparando catálogo…';
    try {
      const registration = await navigator.serviceWorker.register('/cocinacore-sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      await navigator.serviceWorker.ready;
      const worker = registration.active;
      if (!worker) throw new Error('No hay servicio activo');
      const reply = await messageWorker(worker, 'PREPARE_OFFLINE_SMARTMEASURE');
      if (!reply.ok) throw new Error('No se pudo guardar');
      notice.textContent =
        'Las medidas inteligentes están preparadas para usar sin conexión en este dispositivo.';
    } catch {
      notice.textContent = 'No se pudo preparar. Revisá la conexión, recargá y volvé a intentar.';
    } finally {
      connection();
    }
  });
  options(
    $('profile'),
    kitchenProfiles.map((p) => [p.id, p.label])
  );
  options(
    $('spoon-food'),
    [...filled.publishedSpoonFoods.map((f) => [f.id, f.label]), ['other', 'Otro alimento']],
    'Elegí un alimento'
  );
  $('version').textContent =
    smartMeasureCatalog.source.name +
    ' · ' +
    smartMeasureCatalog.source.release +
    ' · ' +
    smartMeasureCatalog.foods.length +
    ' alimentos';
  $('query').addEventListener('input', search);
  $('food').addEventListener('change', selectFood);
  $('portion').addEventListener('change', selectPortion);
  $('mode').addEventListener('change', () => {
    $('standard').hidden = $('mode').value !== 'standard';
    $('filled').hidden = $('mode').value !== 'filled';
    render();
  });
  for (const id of ['unit', 'direction', 'profile']) $(id).addEventListener('change', render);
  $('profile').addEventListener('change', () => {
    $('profile-help').textContent =
      kitchenProfiles.find((p) => p.id === $('profile').value)?.description || '';
  });
  for (const id of ['amount', 'other', 'grams']) $(id).addEventListener('input', render);
  for (const id of ['spoon-food', 'spoon', 'fill']) $(id).addEventListener('change', resetSpoon);
  $('personal').addEventListener('change', () => {
    $('grams').value = '';
    render();
  });
  window.addEventListener('online', connection);
  window.addEventListener('offline', connection);
  $('profile-help').textContent = kitchenProfiles[0].description;
  connection();
  search();
})();
