'use client';
import Link from 'next/link';
import ArchiveHeader from '../archive-header';
import {useReviewAccount} from '../account-status';

export default function Statistics({rows}) {
  const account=useReviewAccount();
  return <><ArchiveHeader active="statistics" account={account} returnTo="/statistics"/>
    <main className="archive-statistics"><h1>소장 스캔 통계</h1>
      <table><thead><tr><th scope="col">구분</th><th scope="col">스캔 수</th><th scope="col">누락된 쪽</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.section}><th scope="row">{row.label}</th><td>{row.count.toLocaleString('ko-KR')}장</td>
          <td>{row.missing.length ? row.missing.map(page=><Link key={page} href={`/book/${row.section}/${page}`}>{page}</Link>) : '없음'}</td></tr>)}</tbody>
      </table></main></>;
}
