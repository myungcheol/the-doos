import {readFile} from 'node:fs/promises';
import {bookImagePath} from '../../../../../lib/book-pages.mjs';

export async function GET(_request,{params}) {
  const {section,page}=await params;
  const file=bookImagePath(section,page);
  if(!file)return new Response('Not found',{status:404});
  try {
    return new Response(await readFile(file),{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=3600'}});
  } catch(error) {
    if(error.code==='ENOENT')return new Response('Not found',{status:404});
    throw error;
  }
}
