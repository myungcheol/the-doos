'use client';
import Link from 'next/link';
import AccountStatus from './account-status';

const coverPath = '/book/cover/cover';

export default function ArchiveHeader({active,account,returnTo,page}) {
  const menus = [
    ['book','책 열람',page ? '/book/genealogy/'+page : coverPath],
    ['search','이름 검색','/search'],
    ['statistics','통계','/statistics'],
    ['review','자료 검수','/review/'+(page || '001')],
  ];
  return <header className="archive-header">
    <Link className="archive-brand" href={coverPath} aria-label="두릉두씨세보 표지">
      <span className="archive-seal" aria-hidden="true">杜</span>두릉두씨세보
    </Link>
    <nav className="archive-navigation" aria-label="주 메뉴">
      {menus.map(([key,label,href])=><Link key={key} href={key===active ? returnTo : href} aria-current={key===active?'page':undefined}>{label}</Link>)}
    </nav>
    <AccountStatus account={account} returnTo={returnTo}/>
  </header>;
}
