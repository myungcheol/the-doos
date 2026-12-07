import {bookPages} from '../../lib/book-pages.mjs';
import Statistics from './statistics';

export const dynamic = 'force-dynamic';
export const metadata = {title:'소장 스캔 통계 · 두릉두씨세보'};

export default async function Page() {
  const pages=await bookPages();
  const rows=[['cover','표지'],['frontmatter','앞부분'],['genealogy','본문']].map(([section,label])=>{
    const group=pages.filter(page=>page.section===section);
    return {section,label,count:group.filter(page=>page.available).length,missing:group.filter(page=>!page.available).map(page=>page.page)};
  });
  return <Statistics rows={rows}/>;
}
