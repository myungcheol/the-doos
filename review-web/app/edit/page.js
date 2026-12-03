import {headers} from 'next/headers';
import {redirect} from 'next/navigation';
import {authReady, getAuth} from '../../lib/auth';
import Editor from '../person-editor';

export default async function Page({searchParams}) {
  const {id} = await searchParams;
  const returnTo = typeof id==='string' && /^\d{1,19}$/.test(id) ? '/edit?id='+id : '/edit';
  const session = authReady() && await getAuth().api.getSession({headers:await headers()});
  if (!session) redirect('/login?returnTo='+encodeURIComponent(returnTo));
  if (session.user.role!=='admin') redirect('/review/001');
  return <Editor/>;
}
