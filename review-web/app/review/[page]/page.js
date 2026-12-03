import {notFound} from 'next/navigation';
import ScanReview from '../../scan-review';

export default async function Page({params, searchParams}) {
  const {page} = await params;
  const {import: importId, candidate, tab} = await searchParams;
  if (!/^[0-9]{3}$/.test(page) ||
      (importId !== undefined && (typeof importId !== 'string' || !/^[1-9][0-9]{0,18}$/.test(importId))) ||
      (candidate !== undefined && (typeof candidate !== 'string' || !/^[1-9][0-9]{0,5}$/.test(candidate)))) notFound();
  return <ScanReview page={page} importId={importId} referenceCandidate={Number(candidate) || null} initialTab={typeof tab==='string' ? tab : null}/>;
}
