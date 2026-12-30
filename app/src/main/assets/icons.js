'use strict';
const paths={
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2c-1.3 1-2 1.2-2 2.8m0 3v.15',
 wave:'M2 10v4m4-8v12m4-15v18m4-13v8m4-11v14m4-9v4',
 folder:'M3 8V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v1M2 10h20l-2 9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z',
 back:'m14 5-7 7 7 7M7 12h14',undo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 6 6v2',redo:'m16 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v2',
 export:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',more:'M12 4v1m0 6v1m0 6v1',
 move:'m12 2-3 3m3-3 3 3M2 12l3-3m-3 3 3 3m17-3-3-3m3 3-3 3m-7 7-3-3m3 3 3-3M12 2v20M2 12h20',
 add:'M12 4v16M4 12h16',erase:'M3 14 14 3l7 7-10 10H7l-4-4zm5-5 7 7m-4 4h10',
 record:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 grid:'M4 3v18M12 3v18m8-18v18M2 7h20M2 17h20',
 in:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6m-3-3v6',
 out:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6',
 prev:'M5 5v14m14-14L9 12l10 7z',next:'M19 5v14M5 5l10 7-10 7z',
 rew:'M11 6 3 12l8 6V6Zm10 0-8 6 8 6V6Z',fwd:'M13 6l8 6-8 6V6ZM3 6l8 6-8 6V6Z',
 loop:'M4 11V8a3 3 0 0 1 3-3h12l-3-3m3 3-3 3m4 5v3a3 3 0 0 1-3 3H5l3 3m-3-3 3-3',
 play:'M7 4 20 12 7 20Z',pause:'M6 5h3v14H6zm9 0h3v14h-3z',
 sliders:'M3 6h6m4 0h8M9 4v4h4V4zM3 17h11m4 0h3m-7-2v4h4v-4z',
 close:'M6 6l12 12M6 18 18 6',edit:'m4 15 12-12 5 5L9 20l-6 1zm9-9 5 5',
 delete:'M3 6h18m-13 0V3h8v3m-11 0 2 15h10l2-15M10 10v7m4-7v7',
 link:'M9 15l6-6m-4-2 2-2a4.3 4.3 0 0 1 6 6l-2 2m-4 4-2 2a4.3 4.3 0 0 1-6-6l2-2',
 right:'m9 5 7 7-7 7',music:'M9 17V5l12-2v12M9 9l12-2M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0m12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 check:'m4 12 5 5L20 6',clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2'
};
function icon(id){return '<svg viewBox="0 0 24 24" fill="'+(['play','pause'].includes(id)?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(id==='more'?3:1.9)+'" aria-hidden="true"><path d="'+paths[id]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)));
