'use client';
import Link from 'next/link';
import {personPath} from './book-person';

export default function BookPagePeople({people,page,selected}) {
  return <section className="book-page-people" aria-label="이 쪽의 인물 목록">
    <h2>이 쪽의 인물 목록</h2>
    <div className="book-page-table">
      <table>
        <thead><tr><th>이름</th><th>독음</th><th>생년월일</th><th>世</th><th>검수</th></tr></thead>
        <tbody>{people.map(p=><tr key={p.id} aria-selected={p.person_id===selected}>
          <td><Link href={personPath(page,p.person_id,p.id)} scroll={false}>{p.name_hanja || '이름 미상'}</Link> <small>#{p.person_id}</small></td>
          <td>{p.confirmed_readings?.length ? p.confirmed_readings.join(' · ') : p.candidate_readings?.length ? <><span>{p.candidate_readings.join(' · ')}</span> <small>후보</small></> : '미확정'}</td>
          <td>{p.births?.length ? p.births.map((b,i)=><div key={i}>
            {[b.gregorian_year ? '서기 '+b.gregorian_year+'년' : b.year,
              b.calendar==='lunar' && '음력',b.month,b.day].filter(Boolean).join(' ') || '날짜 미상'}
            {b.status!=='confirmed' && <small> · 미검수</small>}
          </div>) : '기록 없음'}</td>
          <td>미확인</td>
          <td>{p.review_status==='confirmed'?'확정':'미검수'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
