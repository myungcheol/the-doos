import {readdir} from 'node:fs/promises';
import path from 'node:path';

export const sections = ['frontmatter','genealogy'];

export async function bookPages() {
  const root = path.resolve(process.cwd(),'../scan');
  const groups = await Promise.all(sections.map(async section => {
    const files = await readdir(path.join(root,section));
    const numbers = files.filter(file => /^\d{3}\.jpg$/.test(file)).map(file => Number(file.slice(0,3)));
    const available = new Set(numbers);
    const last = Math.max(...numbers);
    return Array.from({length:last},(_,index)=>({section,page:String(index+1).padStart(3,'0'),available:available.has(index+1)}));
  }));
  return [{section:'cover',page:'cover',available:true},...groups.flat()];
}

export function bookImagePath(section,page) {
  const root=path.resolve(process.cwd(),'../scan');
  if(section==='cover' && page==='cover') return path.join(root,'앞표지.jpg');
  if(sections.includes(section) && /^\d{3}$/.test(page)) return path.join(root,section,`${page}.jpg`);
  return null;
}
