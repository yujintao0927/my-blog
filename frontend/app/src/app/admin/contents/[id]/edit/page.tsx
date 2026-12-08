'use client';
import {useParams} from 'next/navigation';
import {EditorRoute} from '@/features/editor/content-editor';
export default function EditPage() {const {id} = useParams<{id: string}>(); return <EditorRoute id={id} />;}
