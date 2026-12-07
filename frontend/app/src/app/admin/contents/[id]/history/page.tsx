'use client';
import {useParams} from 'next/navigation';
import {HistoryPage} from '@/features/editor/history';
export default function Page() {const {id} = useParams<{id: string}>(); return <HistoryPage id={id} />;}
