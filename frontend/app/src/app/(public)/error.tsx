'use client';
import { Notice } from '@/components/ui';
export default function Page({reset}: {reset: () => void}) {return <main className="app-page" id="main-content"><h1>内容暂时无法加载</h1><Notice retry={reset}>内容服务暂不可用，请稍后重试。</Notice></main>;}
