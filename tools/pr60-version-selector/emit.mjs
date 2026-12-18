import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const site=process.argv[2];
assert(site&&process.env.PR_NUMBER==='60','PR 60 only');
const files=readdirSync(site);
const numbers=files.filter(v=>/^[1-9][0-9]*\.html$/.test(v)).sort((a,b)=>b.length-a.length||b.localeCompare(a));
const older=files.filter(v=>/^compare-[a-z0-9-]+\.html$/.test(v)).sort();
assert(numbers.includes('1217.html')&&numbers.includes('1242.html')&&numbers.includes('1258.html'));
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const notes={
 '1242.html':'骨断面の表示異常・速度低下の報告',
 '1251.html':'頭部の骨と軟部組織を切ると描画が崩れるとの報告',
 '1254.html':'停止済み（操作不能の報告）',
 '1255.html':'模擬画面（VRL本体ではありません）',
};
const tile=f=>'<li><a href="./'+esc(f)+'"><strong>'+esc(f.replace(/\.html$/,''))+'</strong>'+(notes[f]?'<small>'+esc(notes[f])+'</small>':'')+'</a></li>';
const menu='<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VRL 比較版を選ぶ</title><style>html{color-scheme:dark}body{margin:0;background:#15202b;color:#f6f9fc;font:18px system-ui}main{max-width:70rem;margin:auto;padding:1.25rem}h1{font-size:1.7rem;margin:.55rem 0}h2{font-size:1.12rem;margin-top:1.6rem}p{color:#cad8e5;line-height:1.5;margin:.5rem 0}ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr));gap:.6rem;list-style:none;margin:.65rem 0;padding:0}a{color:#ddf0ff}li a{display:flex;box-sizing:border-box;min-height: FiftyPx;height:100%;flex-direction:column;justify-content:center;gap:.2rem;padding:.65rem .8rem;border:1px solid #546f85;border-radius:.55rem;background:#213244;text-decoration:none;overflow-wrap:anywhere}li a:hover,a:focus-visible{outline:3px solid #8ed3ff;outline-offset:2px}small{color:#cbdce9;font-size:.8em}.top{display:inline-flex;padding:.55rem 0}</style></head><body><main><a class="top" href="./index.html">‹ #60 プレビューに戻る</a><h1>VRL 比較版を選ぶ</h1><p>番号を選ぶと同じタブで開きます。版番号の新しい順に並べています。</p><h2>番号付きの比較版</h2><ul>'+numbers.map(tile).join('')+'</ul><h2>個別名の比較版</h2><ul>'+older.map(tile).join('')+'</ul></main></body></html>';
const idx=readFileSync(join(site,'index.html'),'utf8');
assert(!idx.includes('href="./versions.html"'));
const latest=/<a style="color:#cce8ff" href="\.\/1258\.html">[^<]*<\/a>/;
assert(latest.test(idx));
const entry='<a href="./versions.html" style="display:inline-block;min-height:44px;line-height:44px;margin-right:12px;padding:0 12px;border-radius:6px;background:#2b587b;color:#fff;font-weight:700">版を選ぶ</a>';
writeFileSync(join(site,'versions.html'),menu.replace(' FiftyPx','50px'),{flag:'wx'});
writeFileSync(join(site,'index.html'),idx.replace(latest,match=>entry+match));
console.log('VRL version selector: '+numbers.length+' numbered, '+older.length+' named; no version pages changed');
