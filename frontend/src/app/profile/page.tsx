'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { safeFetch } from '@/lib/api';
import InstallCocinaCore from '@/app/components/InstallCocinaCore';
import { ProfileEditor } from './editor/ProfileEditor';
import { mobileSectionUpdate } from '@/lib/profile/mobile/sections';
import type { MobileProfileSnapshot } from '@/lib/db/repositories/mobileProfileRepository';
import type { ProfileDraft, SectionId } from '@/lib/profile/mobile/model';

type Account={fullName:string|null;email:string};
type ProfileData=MobileProfileSnapshot & {account:Account};

function AccountSettings({account,refresh}:{account:Account;refresh:()=>Promise<void>}){
  const [name,setName]=useState(account.fullName??'');
  const [savedName,setSavedName]=useState(account.fullName??'');
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  async function save(event:FormEvent){
    event.preventDefault();if(saving)return;
    setSaving(true);setMessage('');
    try{
      const result=await safeFetch('/api/profile',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({fullName:name.trim()})});
      if(!result.ok)throw new Error(result.error);
      setSavedName(name.trim());await refresh();setMessage('Nombre guardado.');
    }catch{setMessage('No se pudo guardar o recargar la cuenta.');}finally{setSaving(false);}
  }
  return <>
    <section className="ccp-group">
      <h2>Mi cuenta</h2>
      <form onSubmit={e=>void save(e)} className="ccp-labels">
        <label htmlFor="ccp-fullname">Nombre completo</label>
        <input id="ccp-fullname" value={name} maxLength={120} onChange={e=>setName(e.target.value)} disabled={saving}/>
        <label htmlFor="ccp-email">Correo electrónico</label>
        <input id="ccp-email" value={account.email} readOnly/>
        <button className="ccp-save" disabled={saving||name.trim()===savedName} type="submit">Guardar nombre</button>
        {message&&<p role="status">{message}</p>}
      </form>
    </section>
    <section className="ccp-group">
      <h2>Seguridad y suscripción</h2>
      <Link href="/mfa" className="ccp-settings-row">Seguridad (MFA)</Link>
      <Link href="/billing" className="ccp-settings-row">Mi suscripción</Link>
    </section>
    <InstallCocinaCore/>
  </>;
}
export default function ProfilePage(){
  const [data,setData]=useState<ProfileData|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [editorKey,setEditorKey]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    void safeFetch<ProfileData>('/api/profile/mobile',{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(result=>{
      if(controller.signal.aborted)return;
      if(!result.ok)throw new Error(result.error);
      setData(result.data);
    }).catch((err:unknown)=>{if(!controller.signal.aborted)setError(err instanceof Error?err.message:'No se pudo cargar el perfil.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[]);
  async function save(section:SectionId,draft:ProfileDraft){
    if(!data)throw new Error('Perfil no disponible.');
    const result=await safeFetch<MobileProfileSnapshot>('/api/profile/mobile',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:data.revision,update:mobileSectionUpdate(section,draft)})});
    if(!result.ok)throw new Error(result.error);
    setData(previous=>previous?{...previous,...result.data}:previous);
    return result.data.draft;
  }
  async function refreshAccount(){
    const result=await safeFetch<ProfileData>('/api/profile/mobile',{credentials:'same-origin',cache:'no-store'});
    if(!result.ok)throw new Error(result.error);
    setData(result.data);
    setEditorKey(k=>k+1);
  }
  if(loading)return <main className="ccp-editor" aria-busy="true"><p>Cargando perfil...</p></main>;
  if(!data)return <main className="ccp-editor"><h1>Mi perfil culinario</h1><p role="alert">{error||'No se pudo cargar el perfil.'}</p><button className="ccp-save" onClick={()=>window.location.reload()}>Reintentar</button></main>;
  return <ProfileEditor key={editorKey} initial={data.draft} configured={data.configured} onSave={save} settings={<AccountSettings account={data.account} refresh={refreshAccount}/>}/>;
}
