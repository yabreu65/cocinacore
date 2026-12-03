'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronRight, Clock3, CookingPot, Heart, Minus, Plus, Settings, ShieldCheck, Target, Users, X, Smartphone, UserRound, CreditCard } from 'lucide-react';
import { PROFILE_ALLERGEN_OPTIONS } from '@/lib/profile/culinary-profile-contract';
import { diets, restrictions, allergenHelp, equipmentGroups, cuisineGroups, goals, levels, ingredients, type Choice } from '@/lib/profile/mobile/catalog';
import { addLabel, changeCount, householdTotal, mergeSection, normalizedLabel, sectionChanged, validateSection, type HouseholdCounts, type ProfileDraft, type SectionId } from '@/lib/profile/mobile/model';
import { ProfileHelp } from './ProfileHelp';
import './profile-editor.css';

const sections = [
  { id:'household', title:'Mi hogar', subtitle:'Comensales y grupos de edad', Icon:Users },
  { id:'safety', title:'Alimentación y salud', subtitle:'Alimentación, restricciones y alergias', Icon:ShieldCheck },
  { id:'tastes', title:'Mis gustos', subtitle:'Ingredientes y cocinas favoritas', Icon:Heart },
  { id:'kitchen', title:'Mi cocina', subtitle:'Equipos y experiencia culinaria', Icon:CookingPot },
  { id:'time', title:'Tiempo para cocinar', subtitle:'Disponibilidad habitual', Icon:Clock3 },
  { id:'goals', title:'Mis objetivos', subtitle:'Qué quiero conseguir', Icon:Target },
] as const;
const allergenChoices = PROFILE_ALLERGEN_OPTIONS.map(a=>({id:a.id,label:a.label,help:allergenHelp[a.id]}));
const ageGroups: {key:keyof HouseholdCounts;label:string;description:string}[] = [
  {key:'adult',label:'Adultos',description:'18 a 64 años'},
  {key:'older',label:'Adultos mayores',description:'65 años o más'},
  {key:'teen',label:'Adolescentes',description:'12 a 17 años'},
  {key:'child',label:'Niños',description:'Menores de 12 años'},
];
const timeChoices = [15,30,45,60,120];
const timeLabel = (n:number|null) => n===null?'Sin tiempo fijo':n===60?'1 hora':n===120?'2 horas':String(n)+' minutos';
function labelFor(choices:Choice[],id:string){ return choices.find(c=>c.id===id)?.label ?? id; }
function summary(section:SectionId,d:ProfileDraft){
  switch(section){
    case 'household': return householdTotal(d.household)?householdTotal(d.household)+' comensales':'Sin configurar';
    case 'safety': {
      const n=d.restrictions.length+d.otherRestrictions.length;
      const a=d.allergies.length+d.otherAllergies.length;
      return [d.diet==='other'?d.otherDiet:d.diet!=='unspecified'?labelFor(diets,d.diet):'',n?n+' restricciones':'',a?a+' alergias':''].filter(Boolean).join(' · ') || 'Sin indicar';
    }
    case 'tastes': return d.likes.length+d.dislikes.length+d.cuisines.length+d.otherCuisines.length? (d.likes.length+d.dislikes.length)+' ingredientes · '+(d.cuisines.length+d.otherCuisines.length)+' cocinas':'Sin indicar';
    case 'kitchen': return [d.level!=='unspecified'?labelFor(levels,d.level):'',d.equipment.length+d.otherEquipment.length?(d.equipment.length+d.otherEquipment.length)+' equipos':''].filter(Boolean).join(' · ')||'Sin indicar';
    case 'time': return timeLabel(d.timeMinutes);
    case 'goals': return d.goals.length?d.goals.length+' objetivos':'Sin indicar';
  }
}
function Options({options,selected,onChange,single=false}:{options:Choice[];selected:string[];onChange:(value:string[])=>void;single?:boolean}){
  return <div className="ccp-options">
    {options.map(o=><div key={o.id} className={'ccp-choice'+(selected.includes(o.id)?' is-selected':'')}>
      <button type="button" className="ccp-option" aria-pressed={selected.includes(o.id)}
        onClick={()=>onChange(single?[o.id]:selected.includes(o.id)?selected.filter(v=>v!==o.id):[...selected,o.id])}>
        <span className={'ccp-check'+(single?' is-radio':'')} aria-hidden="true">{selected.includes(o.id)&&<Check size={15}/>}</span>
        <span>{o.label}</span>
      </button>
      <ProfileHelp label={o.label} text={o.help}/>
    </div>)}
  </div>;
}
function Group({title,description,children,foldable=false,status}:{title:string;description?:string;children:ReactNode;foldable?:boolean;status?:string}){
  if(foldable)return <details className="ccp-group ccp-fold"><summary><span>{title}<small>{status}</small></span></summary><div className="ccp-fold-content">{description&&<p className="ccp-muted">{description}</p>}{children}</div></details>;
  return <section className="ccp-group"><h2>{title}</h2>{description&&<p className="ccp-muted">{description}</p>}{children}</section>;
}
function Labels({label,values,onChange,suggestions=[],excluded=[]}:{label:string;values:string[];onChange:(v:string[])=>void;suggestions?:string[];excluded?:string[]}){
  const id=useId();
  const [text,setText]=useState('');
  const [error,setError]=useState('');
  function add(value:string){
    if(excluded.some(v=>normalizedLabel(v)===normalizedLabel(value))){setError('Este ingrediente ya está en la lista opuesta.');return;}
    const next=addLabel(values,value);
    if(next===values){setError(values.length>=20?'Hasta 20 opciones por lista.':'Ingresá un valor nuevo de hasta 80 caracteres.');return;}
    onChange(next);setText('');setError('');
  }
  const matches=text.trim()?suggestions.filter(s=>normalizedLabel(s).includes(normalizedLabel(text))&&!values.some(v=>normalizedLabel(v)===normalizedLabel(s))).slice(0,5):[];
  return <div className="ccp-labels">
    <label htmlFor={id}>{label}</label>
    {values.length>0&&<div className="ccp-chips">{values.map(v=><span key={v} className="ccp-chip">{v}<button type="button" aria-label={'Quitar '+v} onClick={()=>onChange(values.filter(x=>x!==v))}><X size={17}/></button></span>)}</div>}
    <div className="ccp-input-row"><input id={id} value={text} maxLength={80} placeholder="Escribí para añadir" onChange={e=>{setText(e.target.value);setError('');}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(text.trim())add(text);}}}/>
    <button type="button" className="ccp-square" aria-label={'Añadir a '+label} disabled={!text.trim()} onClick={()=>add(text)}><Plus size={21}/></button></div>
    {matches.length>0&&<div className="ccp-suggestions" aria-label="Sugerencias">{matches.map(v=><button type="button" key={v} onClick={()=>add(v)}>{v}</button>)}</div>}
    {error&&<p className="ccp-error" role="alert">{error}</p>}
    {text.trim()&&<p className="ccp-muted">Pulsá + para incorporar el texto a la lista.</p>}
  </div>;
}
export function ProfileEditor({initial,onSave,preview=false,configured=[],settings}:{initial:ProfileDraft;onSave:(section:SectionId,draft:ProfileDraft)=>Promise<ProfileDraft>;preview?:boolean;configured?:SectionId[];settings?:ReactNode}){
  const [saved,setSaved]=useState(initial);
  const [draft,setDraft]=useState(initial);
  const [active,setActive]=useState<SectionId|'settings'|null>(null);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [confirmLeave,setConfirmLeave]=useState(false);
  const [nextSection,setNextSection]=useState<SectionId|'settings'|null>(null);
  const [customTime,setCustomTime]=useState(initial.timeMinutes!==null&&!timeChoices.includes(initial.timeMinutes));
  const [timeText,setTimeText]=useState(initial.timeMinutes===null?'':String(initial.timeMinutes));
  const titleRef=useRef<HTMLHeadingElement>(null);
  const navRef=useRef<HTMLElement>(null);
  const dialogRef=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  },[active]);
  useEffect(()=>{
    const dialog=dialogRef.current;
    if(!dialog)return;
    if(confirmLeave&&!dialog.open)dialog.showModal();
    if(!confirmLeave&&dialog.open)dialog.close();
  },[confirmLeave]);
  const isSection=active!==null&&active!=='settings';
  const dirty=isSection&&sectionChanged(active,saved,draft);
  const needsSafetyConfirmation=active==='safety'&&!configured.includes('safety')&&!preview;
  useEffect(()=>{
    if(!dirty)return;
    const handler=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',handler);
    return ()=>window.removeEventListener('beforeunload',handler);
  },[dirty]);
  function update<K extends keyof ProfileDraft>(key:K,value:ProfileDraft[K]){setDraft(old=>({...old,[key]:value}));setError('');setNotice('');}
  function go(section:SectionId|'settings'|null){
    setActive(section);setDraft(saved);setError('');setNotice('');setConfirmLeave(false);
    setCustomTime(saved.timeMinutes!==null&&!timeChoices.includes(saved.timeMinutes));setTimeText(saved.timeMinutes===null?'':String(saved.timeMinutes));
    window.scrollTo({top:0,behavior:'instant'});requestAnimationFrame(()=>titleRef.current?.focus());
  }
  function navigate(section:SectionId|'settings'|null){
    if(saving||section===active)return;
    if(dirty){setNextSection(section);setConfirmLeave(true);return;}
    go(section);
  }
  async function save(){
    if(!isSection||saving)return;
    const problem=validateSection(active,draft);
    if(problem){setError(problem);return;}
    setSaving(true);setError('');
    try{
      const persisted=await onSave(active,mergeSection(active,saved,draft));
      setSaved(persisted);setDraft(persisted);setNotice(preview?'Cambios guardados en esta demostración.':'Cambios guardados.');
    }catch(error){setError(error instanceof Error?error.message:'No se pudieron guardar los cambios. Volvé a intentarlo.');}
    finally{setSaving(false);}
  }
  const current=sections.find(s=>s.id===active);
  return <main className="ccp-editor">
    <header className="ccp-header">
      <div className="ccp-topline">
        {active!==null?<button type="button" className="ccp-back" onClick={()=>navigate(null)} disabled={saving}><ArrowLeft size={20}/> Perfil</button>:<span className="ccp-kicker">TU CONTEXTO CULINARIO</span>}
        <button type="button" className="ccp-settings" aria-label="Configuración" onClick={()=>navigate('settings')} disabled={saving}><Settings size={22}/></button>
      </div>
      <h1 ref={titleRef} tabIndex={-1}>{current?.title??(active==='settings'?'Configuración':'Mi perfil culinario')}</h1>
      <p>{current?.subtitle??(active==='settings'?'Tu cuenta y la aplicación.':'Configurá tu hogar. CocinaCore adapta las sugerencias a vos.')}</p>
    </header>
    {preview&&<p className="ccp-demo" role="note">Vista previa · Datos de ejemplo. No modifica tu cuenta ni la base de datos. Los cambios se reinician al recargar.</p>}
    <div className="ccp-layout">
      <nav ref={navRef} className={'ccp-section-nav'+(active!==null?' ccp-detail-nav':'')} aria-label="Secciones del perfil">
        {sections.map(({id,title,subtitle,Icon})=><button key={id} type="button" className={'ccp-nav-item'+(active===id?' is-active':'')} aria-current={active===id?'page':undefined} onClick={()=>navigate(id)} disabled={saving}>
          <span className="ccp-nav-icon"><Icon size={22} aria-hidden="true"/></span><span className="ccp-nav-copy"><strong>{title}</strong><span>{subtitle}</span><small>{id==='safety'&&!configured.includes('safety')&&!preview?'Revisar · '+summary(id,saved):summary(id,saved)}</small></span><ChevronRight size={19} aria-hidden="true"/>
        </button>)}
      </nav>
      {active===null&&<div className="ccp-overview-note"><ShieldCheck size={21}/><p>Las alergias y restricciones se aplicarán al hogar. Podés volver a configurar tu perfil cuando quieras.</p></div>}
      {active==='settings'&&<div className="ccp-content">{settings??<Group title="Configuración de cuenta" description="Separada de tus preferencias culinarias.">
          {[{Icon:UserRound,title:'Mi cuenta',desc:'Nombre y correo electrónico'},{Icon:ShieldCheck,title:'Seguridad',desc:'Contraseña y MFA'},{Icon:Smartphone,title:'Instalar CocinaCore',desc:'Acceso desde tu teléfono'},{Icon:CreditCard,title:'Mi suscripción',desc:'Plan contratado'}].map(({Icon,title,desc})=><div key={title} className="ccp-settings-row"><Icon size={22}/><span><strong>{title}</strong><small>{desc}</small></span></div>)}
          <p className="ccp-muted">Accesos ilustrativos. No se gestionan credenciales ni se instala la aplicación desde esta vista previa.</p>
        </Group>}
      </div>}
      {isSection&&<div className="ccp-content">
        <fieldset disabled={saving} className="ccp-fieldset">
        {active==='household'&&<Group title="¿Quiénes comen habitualmente en casa?" description="Incluí a todas las personas para las que cocinás. No necesitamos sus nombres.">
          {ageGroups.map(({key,label,description})=><div className="ccp-count" key={key}>
            <div><strong>{label}</strong><small>{description}</small></div>
            <button type="button" className="ccp-square" aria-label={'Quitar '+label} disabled={draft.household[key]===0} onClick={()=>update('household',changeCount(draft.household,key,-1))}><Minus size={19}/></button>
            <output aria-label={label}>{draft.household[key]}</output>
            <button type="button" className="ccp-square" aria-label={'Añadir '+label} disabled={householdTotal(draft.household)>=12} onClick={()=>update('household',changeCount(draft.household,key,1))}><Plus size={19}/></button>
          </div>)}
          <div className="ccp-total"><strong>Total de comensales</strong><output>{householdTotal(draft.household)}</output></div>
          <p className="ccp-muted">Hasta 12 comensales. Cero significa sin configurar. Podés ajustar las porciones al solicitar una receta.</p>
        </Group>}
        {active==='safety'&&<>
          {needsSafetyConfirmation&&<p className="ccp-warning">Revisá y confirmá las restricciones y alergias de tu hogar, incluso si no tenés ninguna. Las anteriores se conservan hasta que guardes esta sección.</p>}
          <Group title="Tipo de alimentación" foldable status={draft.diet==='other'?draft.otherDiet||'Sin indicar':labelFor(diets,draft.diet)} description="Elegí el patrón habitual principal. Las restricciones y alergias se indican por separado.">
            <Options options={diets} selected={[draft.diet]} single onChange={v=>update('diet',v[0])}/>
            {draft.diet==='other'&&<label className="ccp-labels">Otra alimentación<input maxLength={80} value={draft.otherDiet} onChange={e=>update('otherDiet',e.target.value)}/></label>}
          </Group>
          <Group title="Restricciones alimentarias" foldable status={draft.restrictions.length+draft.otherRestrictions.length?String(draft.restrictions.length+draft.otherRestrictions.length)+' indicadas':'Sin indicar'} description="Condiciones que deben respetarse en las preparaciones de tu hogar.">
            <Options options={restrictions} selected={draft.restrictions} onChange={v=>update('restrictions',v)}/>
            <Labels label="Otras restricciones" values={draft.otherRestrictions} onChange={v=>update('otherRestrictions',v)}/>
          </Group>
          <Group title="Alergias alimentarias" foldable status={draft.allergies.length+draft.otherAllergies.length?String(draft.allergies.length+draft.otherAllergies.length)+' indicadas':'Sin indicar'} description="Incluí las alergias de cualquier integrante del hogar.">
            <Options options={allergenChoices} selected={draft.allergies} onChange={v=>update('allergies',v)}/>
            <Labels label="Otras alergias" values={draft.otherAllergies} onChange={v=>update('otherAllergies',v)}/>
          </Group>
          <p className="ccp-warning"><ShieldCheck size={21}/> Las recomendaciones no certifican ausencia de alérgenos. Verificá ingredientes, etiquetas y contaminación cruzada.</p>
        </>}
        {active==='tastes'&&<>
          <Group title="Ingredientes que te gustan" description="Se priorizarán cuando sean compatibles con tus restricciones."><Labels label="Ingredientes favoritos" values={draft.likes} onChange={v=>update('likes',v)} suggestions={ingredients} excluded={draft.dislikes}/></Group>
          <Group title="Ingredientes que no te gustan" description="Se intentarán evitar o sustituir."><Labels label="Ingredientes no deseados" values={draft.dislikes} onChange={v=>update('dislikes',v)} suggestions={ingredients} excluded={draft.likes}/></Group>
          <Group title="Cocinas favoritas" description="Elegí las cocinas que disfrutás, sin limitar la variedad.">
            {cuisineGroups.map(g=><details key={g.title} className="ccp-expand"><summary>{g.title}<small>{g.items.filter(o=>draft.cuisines.includes(o.id)).map(o=>o.label).join(', ')}</small></summary><Options options={g.items} selected={draft.cuisines} onChange={v=>update('cuisines',v)}/></details>)}
            <Labels label="Otras cocinas" values={draft.otherCuisines} onChange={v=>update('otherCuisines',v)}/>
          </Group>
        </>}
        {active==='kitchen'&&<>
          <Group title="Tu experiencia cocinando" description="Adaptaremos el detalle de las explicaciones a tu experiencia."><Options options={levels} selected={[draft.level]} single onChange={v=>update('level',v[0])}/></Group>
          <Group title="Equipos disponibles" description="Elegí los equipos que tenés. Si no elegís ninguno, no supondremos qué equipamiento hay.">
            {equipmentGroups.map(g=><details className="ccp-expand" key={g.title}><summary>{g.title}<small>{g.items.filter(o=>draft.equipment.includes(o.id)).map(o=>o.label).join(', ')}</small></summary><Options options={g.items} selected={draft.equipment} onChange={v=>update('equipment',v)}/></details>)}
            <Labels label="Otros equipos" values={draft.otherEquipment} onChange={v=>update('otherEquipment',v)}/>
          </Group>
        </>}
        {active==='time'&&<Group title="¿Cuánto tiempo dedicás a cocinar?" description="Una referencia habitual, no un límite permanente.">
          <div className="ccp-options">
            {[...timeChoices,null].map(n=><button key={String(n)} type="button" className={'ccp-time-option'+(!customTime&&draft.timeMinutes===n?' is-selected':'')} aria-pressed={!customTime&&draft.timeMinutes===n} onClick={()=>{setCustomTime(false);setTimeText(n===null?'':String(n));update('timeMinutes',n);}}>{timeLabel(n)}</button>)}
            <button type="button" className={'ccp-time-option'+(customTime?' is-selected':'')} aria-pressed={customTime} onClick={()=>{setCustomTime(true);setTimeText(draft.timeMinutes===null?'':String(draft.timeMinutes));update('timeMinutes',draft.timeMinutes??0);}}>Personalizado</button>
          </div>
          {customTime&&<label className="ccp-labels">Minutos (5–240)<input type="number" min={5} max={240} inputMode="numeric" value={timeText} onChange={e=>{setTimeText(e.target.value);update('timeMinutes',e.target.value===''?0:Number(e.target.value));}}/></label>}
          <p className="ccp-muted">Podrás cambiar el tiempo al solicitar una receta.</p>
        </Group>}
        {active==='goals'&&<Group title="¿Qué querés conseguir con CocinaCore?" description="Elegí los objetivos que te interesen."><Options options={goals} selected={draft.goals} onChange={v=>update('goals',v)}/></Group>}
        </fieldset>
        {error&&<p className="ccp-error" role="alert">{error}</p>}
        {notice&&<p className="ccp-notice" role="status">{notice}</p>}
        <div className="ccp-savebar">
          <span>{dirty?'Cambios sin guardar':needsSafetyConfirmation?'Confirmación pendiente':'Sin cambios pendientes'}</span>
          <button type="button" className="ccp-save" disabled={saving||(!dirty&&!needsSafetyConfirmation)} onClick={()=>void save()}>{saving?'Guardando…':'Guardar cambios'}</button>
        </div>
      </div>}
    </div>
    <dialog ref={dialogRef} className="ccp-dialog" aria-labelledby="ccp-discard-title" onCancel={e=>{e.preventDefault();setConfirmLeave(false);}}>
      <h2 id="ccp-discard-title">Cambios sin guardar</h2><p>Si salís de esta sección, se perderán los cambios pendientes.</p>
      <button type="button" className="ccp-save" autoFocus onClick={()=>setConfirmLeave(false)}>Seguir editando</button>
      <button type="button" className="ccp-discard" onClick={()=>go(nextSection)}>Descartar cambios</button>
    </dialog>
  </main>;
}
