import { renderToStaticMarkup } from 'react-dom/server';
import { describe,expect,it } from 'vitest';
import ProfilePage from './page';
import { ProfileEditor } from './editor/ProfileEditor';
import { emptyDraft } from '@/lib/profile/mobile/model';

describe('mobile profile page',()=>{
  it('has no editing controls before authenticated profile loading',()=>{
    const markup=renderToStaticMarkup(<ProfilePage/>);
    expect(markup).toContain('Cargando perfil...');
    expect(markup).not.toContain('Guardar cambios');
    expect(markup).not.toContain('Maní');
  });
  it('shows six sections, legacy-safety review and separate settings',()=>{
    const markup=renderToStaticMarkup(<ProfileEditor initial={emptyDraft} onSave={async(_s,d)=>d}/>);
    for(const label of ['Mi hogar','Alimentación y salud','Mis gustos','Mi cocina','Tiempo para cocinar','Mis objetivos'])expect(markup).toContain(label);
    expect(markup).toContain('Revisar');
    expect(markup).toContain('Configuración');
    expect(markup).not.toContain('Vista previa');
    expect(markup).not.toContain('Nombre completo');
  });
});
