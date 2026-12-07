import {notFound} from 'next/navigation';
import {bookPages} from '../../../../lib/book-pages.mjs';
import BookReader from '../../../book-reader';

export const metadata = {title:'책 열람 · 두릉두씨세보'};

export default async function Page({params}) {
  const {section,page}=await params;
  const pages=await bookPages();
  const index=pages.findIndex(item=>item.section===section && item.page===page);
  if(index<0)notFound();
  return <BookReader pages={pages} index={index}/>;
}
